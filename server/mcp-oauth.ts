import {
    createHash,
    randomBytes,
    timingSafeEqual,
} from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
    Router,
    json,
    urlencoded,
    type Request,
    type RequestHandler,
    type Response,
} from 'express';
import { resolveClientIp, verifyAdminCredentials } from './admin-auth';

export const MCP_SCOPES = [
    'posts:read',
    'posts:write',
    'posts:publish',
    'media:write',
] as const;

export type McpScope = (typeof MCP_SCOPES)[number];

export interface McpAuthContext {
    tokenId: string;
    clientId: string;
    clientName: string;
    scopes: Set<McpScope>;
}

const DEFAULT_SCOPE = MCP_SCOPES.join(' ');
const CODE_TTL_MS = 5 * 60 * 1000;
const ACCESS_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CSRF_COOKIE = 'banegasn_oauth_csrf';

const SCOPE_LABELS: Record<McpScope, string> = {
    'posts:read': 'Read published posts and drafts',
    'posts:write': 'Create and edit blog post drafts',
    'posts:publish': 'Publish or unpublish blog posts',
    'media:write': 'Upload cover and article images',
};

function sha256Hex(value: string): string {
    return createHash('sha256').update(value).digest('hex');
}

function sha256Base64Url(value: string): string {
    return createHash('sha256').update(value).digest('base64url');
}

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function readCookie(req: Request, name: string): string {
    return (
        req.headers.cookie
            ?.split(';')
            .map((entry) => entry.trim())
            .find((entry) => entry.startsWith(`${name}=`))
            ?.slice(name.length + 1) ?? ''
    );
}

function safeEqual(a: string, b: string): boolean {
    const ab = Buffer.from(a, 'utf8');
    const bb = Buffer.from(b, 'utf8');
    if (ab.length !== bb.length) return false;
    return timingSafeEqual(ab, bb);
}

export function resolveIssuer(req: Request): string {
    const configured = process.env['PUBLIC_SITE_URL']?.trim();
    if (configured) return configured.replace(/\/+$/, '');
    const host = req.get('host') || 'localhost:4000';
    const hostname = req.hostname || host.split(':')[0];
    const isLocal =
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname === '::1';
    const proto = isLocal ? req.protocol || 'http' : 'https';
    return `${proto}://${host}`;
}

export function isAllowedRedirectUri(raw: string): boolean {
    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        return false;
    }
    if (url.hash) return false;
    if (url.protocol === 'https:') return true;
    if (
        url.protocol === 'http:' &&
        (url.hostname === 'localhost' ||
            url.hostname === '127.0.0.1' ||
            url.hostname === '[::1]')
    ) {
        return true;
    }
    return false;
}

function parseScopes(raw: unknown): McpScope[] | null {
    if (raw === undefined || raw === null || String(raw).trim() === '') {
        return [...MCP_SCOPES];
    }
    const parts = String(raw)
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (parts.length === 0) return [...MCP_SCOPES];
    const valid: McpScope[] = [];
    for (const part of parts) {
        if (!(MCP_SCOPES as readonly string[]).includes(part)) return null;
        if (!valid.includes(part as McpScope)) valid.push(part as McpScope);
    }
    return valid;
}

function setNoStore(res: Response): void {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Vary', 'Authorization, Cookie');
}

function setCors(res: Response): void {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader(
        'Access-Control-Allow-Headers',
        'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
    );
    res.setHeader('Access-Control-Expose-Headers', 'WWW-Authenticate, Mcp-Session-Id');
}

export class McpOAuthStore {
    private readonly db: DatabaseSync;
    private readonly regAttempts = new Map<string, { count: number; until: number }>();

    constructor(dbPath: string) {
        mkdirSync(dirname(dbPath), { recursive: true });
        this.db = new DatabaseSync(dbPath);
        this.db.exec(`
            PRAGMA busy_timeout = 5000;
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS oauth_clients (
                client_id TEXT PRIMARY KEY,
                client_name TEXT NOT NULL,
                redirect_uris TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS oauth_codes (
                code_hash TEXT PRIMARY KEY,
                client_id TEXT NOT NULL,
                redirect_uri TEXT NOT NULL,
                scope TEXT NOT NULL,
                code_challenge TEXT NOT NULL,
                resource TEXT,
                expires_at INTEGER NOT NULL,
                used INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS oauth_tokens (
                token_id TEXT PRIMARY KEY,
                token_hash TEXT UNIQUE NOT NULL,
                refresh_hash TEXT UNIQUE,
                client_id TEXT NOT NULL,
                client_name TEXT NOT NULL,
                scope TEXT NOT NULL,
                resource TEXT,
                expires_at INTEGER NOT NULL,
                refresh_expires_at INTEGER NOT NULL,
                created_at INTEGER NOT NULL,
                last_used_at INTEGER,
                revoked INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS oauth_codes_exp_idx ON oauth_codes(expires_at);
            CREATE INDEX IF NOT EXISTS oauth_tokens_exp_idx ON oauth_tokens(expires_at);
        `);
    }

    checkRegistrationRateLimit(ip: string): boolean {
        const now = Date.now();
        for (const [k, v] of this.regAttempts) {
            if (v.until <= now) this.regAttempts.delete(k);
        }
        const entry = this.regAttempts.get(ip) ?? {
            count: 0,
            until: now + 15 * 60 * 1000,
        };
        if (entry.count >= 20) return false;
        entry.count++;
        this.regAttempts.set(ip, entry);
        return true;
    }

    registerClient(clientName: string, redirectUris: string[]): {
        client_id: string;
        client_name: string;
        redirect_uris: string[];
        grant_types: string[];
        response_types: string[];
        token_endpoint_auth_method: string;
    } {
        const clientId = `mcp_${randomBytes(16).toString('hex')}`;
        const now = Date.now();
        this.db
            .prepare(
                'INSERT INTO oauth_clients (client_id, client_name, redirect_uris, created_at) VALUES (?, ?, ?, ?)',
            )
            .run(clientId, clientName, JSON.stringify(redirectUris), now);
        // Keep table bounded to prevent unbounded growth from public dynamic registration.
        this.db.exec(`
            DELETE FROM oauth_clients
            WHERE client_id NOT IN (
                SELECT client_id FROM oauth_clients ORDER BY created_at DESC LIMIT 500
            )
        `);
        return {
            client_id: clientId,
            client_name: clientName,
            redirect_uris: redirectUris,
            grant_types: ['authorization_code', 'refresh_token'],
            response_types: ['code'],
            token_endpoint_auth_method: 'none',
        };
    }

    getClient(clientId: string): { clientId: string; clientName: string; redirectUris: string[] } | undefined {
        const row = this.db
            .prepare('SELECT client_id, client_name, redirect_uris FROM oauth_clients WHERE client_id = ?')
            .get(clientId) as
            | { client_id: string; client_name: string; redirect_uris: string }
            | undefined;
        if (!row) return undefined;
        return {
            clientId: row.client_id,
            clientName: row.client_name,
            redirectUris: JSON.parse(row.redirect_uris) as string[],
        };
    }

    createAuthCode(input: {
        clientId: string;
        redirectUri: string;
        scope: string;
        codeChallenge: string;
        resource?: string;
    }): string {
        const now = Date.now();
        this.db.prepare('DELETE FROM oauth_codes WHERE expires_at <= ? OR used = 1').run(now);
        const code = randomBytes(32).toString('base64url');
        this.db
            .prepare(
                `INSERT INTO oauth_codes (code_hash, client_id, redirect_uri, scope, code_challenge, resource, expires_at, used)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
            )
            .run(
                sha256Hex(code),
                input.clientId,
                input.redirectUri,
                input.scope,
                input.codeChallenge,
                input.resource ?? null,
                now + CODE_TTL_MS,
            );
        return code;
    }

    exchangeAuthCode(input: {
        code: string;
        clientId: string;
        redirectUri: string;
        codeVerifier: string;
    }): { accessToken: string; refreshToken: string; scope: string; expiresIn: number } | null {
        const codeHash = sha256Hex(input.code);
        const now = Date.now();
        const row = this.db
            .prepare(
                'SELECT client_id, redirect_uri, scope, code_challenge, resource, expires_at, used FROM oauth_codes WHERE code_hash = ?',
            )
            .get(codeHash) as
            | {
                  client_id: string;
                  redirect_uri: string;
                  scope: string;
                  code_challenge: string;
                  resource: string | null;
                  expires_at: number;
                  used: number;
              }
            | undefined;
        if (!row || row.used || row.expires_at <= now) return null;
        // Mark used immediately to prevent replay even on failed verification.
        this.db.prepare('UPDATE oauth_codes SET used = 1 WHERE code_hash = ?').run(codeHash);

        if (row.client_id !== input.clientId || row.redirect_uri !== input.redirectUri) {
            return null;
        }
        const expectedChallenge = sha256Base64Url(input.codeVerifier);
        if (!safeEqual(expectedChallenge, row.code_challenge)) {
            return null;
        }
        const client = this.getClient(row.client_id);
        return this.issueTokens({
            clientId: row.client_id,
            clientName: client?.clientName ?? row.client_id,
            scope: row.scope,
            resource: row.resource ?? undefined,
        });
    }

    refreshTokens(input: {
        refreshToken: string;
        clientId?: string;
    }): { accessToken: string; refreshToken: string; scope: string; expiresIn: number } | null {
        const refreshHash = sha256Hex(input.refreshToken);
        const now = Date.now();
        const row = this.db
            .prepare(
                `SELECT token_id, client_id, client_name, scope, resource, refresh_expires_at, revoked
                 FROM oauth_tokens WHERE refresh_hash = ?`,
            )
            .get(refreshHash) as
            | {
                  token_id: string;
                  client_id: string;
                  client_name: string;
                  scope: string;
                  resource: string | null;
                  refresh_expires_at: number;
                  revoked: number;
              }
            | undefined;
        if (!row || row.revoked || row.refresh_expires_at <= now) return null;
        if (input.clientId && row.client_id !== input.clientId) return null;

        this.db.prepare('UPDATE oauth_tokens SET revoked = 1 WHERE token_id = ?').run(row.token_id);
        return this.issueTokens({
            clientId: row.client_id,
            clientName: row.client_name,
            scope: row.scope,
            resource: row.resource ?? undefined,
        });
    }

    verifyAccessToken(token: string): McpAuthContext | null {
        const tokenHash = sha256Hex(token);
        const now = Date.now();
        const row = this.db
            .prepare(
                `SELECT token_id, client_id, client_name, scope, expires_at, revoked
                 FROM oauth_tokens WHERE token_hash = ?`,
            )
            .get(tokenHash) as
            | {
                  token_id: string;
                  client_id: string;
                  client_name: string;
                  scope: string;
                  expires_at: number;
                  revoked: number;
              }
            | undefined;
        if (!row || row.revoked || row.expires_at <= now) return null;
        this.db
            .prepare('UPDATE oauth_tokens SET last_used_at = ? WHERE token_id = ?')
            .run(now, row.token_id);
        const scopes = new Set<McpScope>(
            row.scope
                .split(/\s+/)
                .filter((s): s is McpScope => (MCP_SCOPES as readonly string[]).includes(s)),
        );
        return {
            tokenId: row.token_id,
            clientId: row.client_id,
            clientName: row.client_name,
            scopes,
        };
    }

    revokeToken(token: string): void {
        const hash = sha256Hex(token);
        this.db
            .prepare('UPDATE oauth_tokens SET revoked = 1 WHERE token_hash = ? OR refresh_hash = ?')
            .run(hash, hash);
    }

    revokeAll(): void {
        this.db.exec('UPDATE oauth_tokens SET revoked = 1');
    }

    listActiveTokens(): object[] {
        const now = Date.now();
        return this.db
            .prepare(
                `SELECT token_id, client_id, client_name, scope, created_at, last_used_at, expires_at
                 FROM oauth_tokens WHERE revoked = 0 AND refresh_expires_at > ? ORDER BY created_at DESC LIMIT 50`,
            )
            .all(now);
    }

    revokeById(tokenId: string): boolean {
        const result = this.db
            .prepare('UPDATE oauth_tokens SET revoked = 1 WHERE token_id = ?')
            .run(tokenId);
        return Number(result.changes) > 0;
    }

    private issueTokens(input: {
        clientId: string;
        clientName: string;
        scope: string;
        resource?: string;
    }): { accessToken: string; refreshToken: string; scope: string; expiresIn: number } {
        const now = Date.now();
        const tokenId = `tok_${randomBytes(12).toString('hex')}`;
        const accessToken = `bmcp_${randomBytes(32).toString('base64url')}`;
        const refreshToken = `bmcp_r_${randomBytes(32).toString('base64url')}`;
        this.db
            .prepare(
                `INSERT INTO oauth_tokens (token_id, token_hash, refresh_hash, client_id, client_name, scope, resource, expires_at, refresh_expires_at, created_at, revoked)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
            )
            .run(
                tokenId,
                sha256Hex(accessToken),
                sha256Hex(refreshToken),
                input.clientId,
                input.clientName,
                input.scope,
                input.resource ?? null,
                now + ACCESS_TOKEN_TTL_MS,
                now + REFRESH_TOKEN_TTL_MS,
                now,
            );
        return {
            accessToken,
            refreshToken,
            scope: input.scope,
            expiresIn: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
        };
    }

    close(): void {
        this.db.close();
    }
}

function renderAuthorizeHtml(params: {
    clientName: string;
    redirectHost: string;
    scopes: McpScope[];
    csrfToken: string;
    hiddenFields: Record<string, string>;
    error?: string;
}): string {
    const hidden = Object.entries(params.hiddenFields)
        .map(
            ([k, v]) =>
                `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(v)}">`,
        )
        .join('\n');
    const scopeItems = params.scopes
        .map((s) => `<li><strong>${escapeHtml(s)}</strong> — ${escapeHtml(SCOPE_LABELS[s])}</li>`)
        .join('');
    const errorHtml = params.error
        ? `<div class="error" role="alert">${escapeHtml(params.error)}</div>`
        : '';

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Authorize MCP Access | banegasn.dev</title>
<style>
  :root { color-scheme: light; }
  body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:#f8fafc; color:#0f172a; min-height:100vh; display:grid; place-items:center; padding:24px; }
  .card { width:100%; max-width:440px; background:#fff; border:1px solid #e2e8f0; border-radius:20px; padding:28px; box-shadow:0 20px 50px rgba(15,23,42,.08); }
  .badge { display:inline-block; font-size:11px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:#1d4ed8; background:#eff6ff; padding:4px 10px; border-radius:999px; }
  h1 { font-size:22px; margin:14px 0 6px; letter-spacing:-.02em; }
  p { margin:0 0 16px; color:#475569; font-size:14px; line-height:1.5; }
  .scopes { background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px 16px; margin:0 0 18px; }
  .scopes ul { margin:6px 0 0; padding-left:18px; font-size:13px; color:#334155; }
  .scopes li { margin:4px 0; }
  label { display:block; font-size:12px; font-weight:700; color:#334155; margin:12px 0 6px; }
  input[type=text], input[type=password] { width:100%; box-sizing:border-box; padding:10px 12px; border:1px solid #cbd5e1; border-radius:10px; font-size:14px; }
  .error { background:#fef2f2; color:#b91c1c; border:1px solid #fecaca; padding:10px 12px; border-radius:10px; font-size:13px; margin-bottom:14px; }
  .actions { display:flex; gap:10px; margin-top:20px; }
  button { flex:1; padding:11px 14px; border-radius:10px; border:none; font-weight:700; font-size:14px; cursor:pointer; }
  .approve { background:#0f172a; color:#fff; }
  .approve:hover { background:#1e293b; }
  .deny { background:#f1f5f9; color:#334155; }
  .deny:hover { background:#e2e8f0; }
  .meta { margin-top:14px; font-size:12px; color:#64748b; text-align:center; }
</style>
</head>
<body>
  <main class="card">
    <span class="badge">MCP OAuth 2.1</span>
    <h1>Authorize ${escapeHtml(params.clientName)}</h1>
    <p>Sign in with your banegasn.dev admin credentials to grant this MCP client access to manage blog posts.</p>
    <div class="scopes">
      <strong style="font-size:12px;color:#0f172a;">Requested permissions:</strong>
      <ul>${scopeItems}</ul>
    </div>
    ${errorHtml}
    <form method="POST" action="/oauth/authorize">
      <input type="hidden" name="csrf" value="${escapeHtml(params.csrfToken)}">
      ${hidden}
      <label for="username">Admin username</label>
      <input id="username" name="username" type="text" autocomplete="username" required>
      <label for="password">Admin password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required>
      <div class="actions">
        <button class="deny" type="submit" name="decision" value="deny" formnovalidate>Deny</button>
        <button class="approve" type="submit" name="decision" value="approve">Approve</button>
      </div>
    </form>
    <p class="meta">Redirecting to <strong>${escapeHtml(params.redirectHost)}</strong></p>
  </main>
</body>
</html>`;
}

export function createMcpAuthMiddleware(store: McpOAuthStore): RequestHandler {
    return (req, res, next) => {
        setNoStore(res);
        setCors(res);
        if (req.method === 'OPTIONS') {
            res.sendStatus(204);
            return;
        }
        const header = req.header('authorization') || '';
        const match = header.match(/^Bearer\s+(.+)$/i);
        const token = match?.[1]?.trim();
        const context = token ? store.verifyAccessToken(token) : null;
        if (!context) {
            const issuer = resolveIssuer(req);
            res.setHeader(
                'WWW-Authenticate',
                `Bearer realm="banegasn-mcp", resource_metadata="${issuer}/.well-known/oauth-protected-resource"`,
            );
            res.status(401).json({
                error: 'unauthorized',
                error_description: 'Valid Bearer token required. Discover OAuth metadata via WWW-Authenticate.',
            });
            return;
        }
        res.locals['mcpAuth'] = context;
        next();
    };
}

export function createMcpOAuthRouter(store: McpOAuthStore): Router {
    const router = Router();

    // RFC 9728 Protected Resource Metadata
    for (const path of [
        '/.well-known/oauth-protected-resource',
        '/.well-known/oauth-protected-resource/mcp',
    ]) {
        router.get(path, (req, res) => {
            setCors(res);
            res.setHeader('Cache-Control', 'public, max-age=300');
            const issuer = resolveIssuer(req);
            res.json({
                resource: `${issuer}/mcp`,
                authorization_servers: [issuer],
                scopes_supported: MCP_SCOPES,
                bearer_methods_supported: ['header'],
            });
        });
    }

    // RFC 8414 Authorization Server Metadata
    router.get('/.well-known/oauth-authorization-server', (req, res) => {
        setCors(res);
        res.setHeader('Cache-Control', 'public, max-age=300');
        const issuer = resolveIssuer(req);
        res.json({
            issuer,
            authorization_endpoint: `${issuer}/oauth/authorize`,
            token_endpoint: `${issuer}/oauth/token`,
            registration_endpoint: `${issuer}/oauth/register`,
            revocation_endpoint: `${issuer}/oauth/revoke`,
            response_types_supported: ['code'],
            grant_types_supported: ['authorization_code', 'refresh_token'],
            code_challenge_methods_supported: ['S256'],
            token_endpoint_auth_methods_supported: ['none'],
            scopes_supported: MCP_SCOPES,
        });
    });

    router.options('/oauth/*', (_req, res) => {
        setCors(res);
        res.sendStatus(204);
    });

    // RFC 7591 Dynamic Client Registration
    router.post('/oauth/register', json({ limit: '16kb' }), (req, res) => {
        setCors(res);
        setNoStore(res);
        if (!store.checkRegistrationRateLimit(resolveClientIp(req))) {
            res.status(429).json({
                error: 'too_many_requests',
                error_description: 'Too many client registrations. Try again later.',
            });
            return;
        }
        const body = req.body ?? {};
        const rawUris = body.redirect_uris;
        if (
            !Array.isArray(rawUris) ||
            rawUris.length === 0 ||
            rawUris.length > 10 ||
            rawUris.some((u: unknown) => typeof u !== 'string' || !isAllowedRedirectUri(u))
        ) {
            res.status(400).json({
                error: 'invalid_redirect_uri',
                error_description: 'redirect_uris must be a non-empty list of https or localhost http URIs.',
            });
            return;
        }
        const clientName =
            typeof body.client_name === 'string' && body.client_name.trim()
                ? body.client_name.trim().slice(0, 120)
                : 'MCP Client';
        const registered = store.registerClient(clientName, rawUris);
        res.status(201).json(registered);
    });

    // Validate common authorize params
    function validateAuthorizeParams(src: Record<string, unknown>) {
        const responseType = String(src['response_type'] ?? '');
        const clientId = String(src['client_id'] ?? '');
        const redirectUri = String(src['redirect_uri'] ?? '');
        const codeChallenge = String(src['code_challenge'] ?? '');
        const codeChallengeMethod = String(src['code_challenge_method'] ?? '');
        const state = typeof src['state'] === 'string' ? src['state'] : '';
        const resource = typeof src['resource'] === 'string' ? src['resource'] : '';
        const scopes = parseScopes(src['scope']);

        if (responseType !== 'code') return { error: 'Unsupported response_type (expected code).' };
        const client = store.getClient(clientId);
        if (!client) return { error: 'Unknown client_id.' };
        if (!client.redirectUris.includes(redirectUri)) {
            return { error: 'redirect_uri does not match registered client.' };
        }
        if (
            codeChallengeMethod !== 'S256' ||
            !/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)
        ) {
            return { error: 'PKCE S256 code_challenge is required.' };
        }
        if (!scopes) return { error: 'Invalid scope requested.' };
        return {
            client,
            redirectUri,
            codeChallenge,
            state,
            resource,
            scopes,
            hiddenFields: {
                response_type: responseType,
                client_id: clientId,
                redirect_uri: redirectUri,
                code_challenge: codeChallenge,
                code_challenge_method: codeChallengeMethod,
                state,
                resource,
                scope: scopes.join(' ') || DEFAULT_SCOPE,
            },
        };
    }

    function setAuthorizeHeaders(res: Response): void {
        setNoStore(res);
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader(
            'Content-Security-Policy',
            "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
        );
    }

    // OAuth 2.1 Authorization Endpoint (GET renders login + consent)
    router.get('/oauth/authorize', (req, res) => {
        setAuthorizeHeaders(res);
        const parsed = validateAuthorizeParams(req.query as Record<string, unknown>);
        if ('error' in parsed) {
            res.status(400).type('text/plain').send(parsed.error);
            return;
        }
        const csrfToken = randomBytes(24).toString('hex');
        res.cookie(CSRF_COOKIE, csrfToken, {
            httpOnly: true,
            secure: req.secure,
            sameSite: 'lax',
            path: '/oauth',
            maxAge: 10 * 60 * 1000,
        });
        const redirectHost = new URL(parsed.redirectUri).host;
        res.type('html').send(
            renderAuthorizeHtml({
                clientName: parsed.client.clientName,
                redirectHost,
                scopes: parsed.scopes,
                csrfToken,
                hiddenFields: parsed.hiddenFields,
            }),
        );
    });

    // OAuth 2.1 Authorization Endpoint (POST verifies admin credentials & issues code)
    router.post(
        '/oauth/authorize',
        urlencoded({ extended: false, limit: '8kb' }),
        (req, res) => {
            setAuthorizeHeaders(res);
            const body = (req.body ?? {}) as Record<string, unknown>;
            const parsed = validateAuthorizeParams(body);
            if ('error' in parsed) {
                res.status(400).type('text/plain').send(parsed.error);
                return;
            }
            const cookieCsrf = readCookie(req, CSRF_COOKIE);
            const formCsrf = typeof body['csrf'] === 'string' ? body['csrf'] : '';
            if (!cookieCsrf || !formCsrf || !safeEqual(cookieCsrf, formCsrf)) {
                res.status(403).type('text/plain').send('Invalid CSRF token. Please retry.');
                return;
            }
            const redirectUrl = new URL(parsed.redirectUri);
            if (body['decision'] === 'deny') {
                redirectUrl.searchParams.set('error', 'access_denied');
                if (parsed.state) redirectUrl.searchParams.set('state', parsed.state);
                res.clearCookie(CSRF_COOKIE, { path: '/oauth' });
                res.redirect(302, redirectUrl.toString());
                return;
            }

            const check = verifyAdminCredentials(
                body['username'],
                body['password'],
                `oauth:${resolveClientIp(req)}`,
            );
            if (!check.ok) {
                const redirectHost = redirectUrl.host;
                res.status(check.status).type('html').send(
                    renderAuthorizeHtml({
                        clientName: parsed.client.clientName,
                        redirectHost,
                        scopes: parsed.scopes,
                        csrfToken: cookieCsrf,
                        hiddenFields: parsed.hiddenFields,
                        error: check.error,
                    }),
                );
                return;
            }

            const code = store.createAuthCode({
                clientId: parsed.client.clientId,
                redirectUri: parsed.redirectUri,
                scope: parsed.scopes.join(' '),
                codeChallenge: parsed.codeChallenge,
                resource: parsed.resource || undefined,
            });
            res.clearCookie(CSRF_COOKIE, { path: '/oauth' });
            redirectUrl.searchParams.set('code', code);
            if (parsed.state) redirectUrl.searchParams.set('state', parsed.state);
            res.redirect(302, redirectUrl.toString());
        },
    );

    // OAuth 2.1 Token Endpoint
    router.post(
        '/oauth/token',
        urlencoded({ extended: false, limit: '8kb' }),
        json({ limit: '8kb' }),
        (req, res) => {
            setCors(res);
            setNoStore(res);
            const body = (req.body ?? {}) as Record<string, unknown>;
            const grantType = String(body['grant_type'] ?? '');

            if (grantType === 'authorization_code') {
                const code = String(body['code'] ?? '');
                const clientId = String(body['client_id'] ?? '');
                const redirectUri = String(body['redirect_uri'] ?? '');
                const codeVerifier = String(body['code_verifier'] ?? '');
                if (!code || !clientId || !redirectUri || !codeVerifier) {
                    res.status(400).json({
                        error: 'invalid_request',
                        error_description: 'Missing required authorization_code parameters.',
                    });
                    return;
                }
                const issued = store.exchangeAuthCode({
                    code,
                    clientId,
                    redirectUri,
                    codeVerifier,
                });
                if (!issued) {
                    res.status(400).json({
                        error: 'invalid_grant',
                        error_description: 'Invalid, expired, or already used authorization code.',
                    });
                    return;
                }
                res.json({
                    access_token: issued.accessToken,
                    refresh_token: issued.refreshToken,
                    token_type: 'Bearer',
                    expires_in: issued.expiresIn,
                    scope: issued.scope,
                });
                return;
            }

            if (grantType === 'refresh_token') {
                const refreshToken = String(body['refresh_token'] ?? '');
                const clientId =
                    typeof body['client_id'] === 'string' ? body['client_id'] : undefined;
                if (!refreshToken) {
                    res.status(400).json({
                        error: 'invalid_request',
                        error_description: 'refresh_token is required.',
                    });
                    return;
                }
                const issued = store.refreshTokens({ refreshToken, clientId });
                if (!issued) {
                    res.status(400).json({
                        error: 'invalid_grant',
                        error_description: 'Invalid or expired refresh token.',
                    });
                    return;
                }
                res.json({
                    access_token: issued.accessToken,
                    refresh_token: issued.refreshToken,
                    token_type: 'Bearer',
                    expires_in: issued.expiresIn,
                    scope: issued.scope,
                });
                return;
            }

            res.status(400).json({
                error: 'unsupported_grant_type',
                error_description: 'Supported grant types: authorization_code, refresh_token.',
            });
        },
    );

    // RFC 7009 Token Revocation
    router.post(
        '/oauth/revoke',
        urlencoded({ extended: false, limit: '4kb' }),
        json({ limit: '4kb' }),
        (req, res) => {
            setCors(res);
            setNoStore(res);
            const token = typeof req.body?.token === 'string' ? req.body.token : '';
            if (token) store.revokeToken(token);
            res.sendStatus(200);
        },
    );

    return router;
}
