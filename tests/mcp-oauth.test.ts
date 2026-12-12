import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import express from 'express';
import { passwordHash } from '../server/admin-auth';
import { createMcpOAuthRouter, McpOAuthStore } from '../server/mcp-oauth';
import { createMcpRouter } from '../server/mcp-server';
import { createPostsRouter } from '../server/posts';
import { PostsRepository } from '../server/posts-repository';

const TINY_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jEhoAAAAASUVORK5CYII=',
    'base64',
);

test('MCP OAuth 2.1 + PKCE flow and Streamable HTTP tools work end-to-end', async () => {
    process.env['ADMIN_USERNAME'] = 'mcp-admin';
    process.env['ADMIN_PASSWORD_HASH'] = passwordHash('mcp-super-secret');
    delete process.env['PUBLIC_SITE_URL'];

    const dir = mkdtempSync(join(tmpdir(), 'mcp-oauth-'));
    const dbPath = join(dir, 'blog.sqlite');
    const posts = new PostsRepository(dbPath);
    const oauth = new McpOAuthStore(dbPath);
    const app = express();
    app.use(createMcpOAuthRouter(oauth));
    app.use('/mcp', createMcpRouter(posts, oauth));
    app.use('/api/posts', createPostsRouter(posts));

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}`;

    try {
        // 1. Unauthenticated /mcp returns 401 with RFC 9728 WWW-Authenticate header and no-store
        const unauth = await fetch(`${base}/mcp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
        });
        assert.equal(unauth.status, 401);
        assert.match(unauth.headers.get('cache-control') || '', /no-store/);
        assert.match(
            unauth.headers.get('www-authenticate') || '',
            /resource_metadata="http:\/\/127\.0\.0\.1:\d+\/\.well-known\/oauth-protected-resource"/,
        );

        // 2. Discovery metadata
        const prm = (await fetch(`${base}/.well-known/oauth-protected-resource`).then((r) =>
            r.json(),
        )) as { resource: string; authorization_servers: string[] };
        assert.equal(prm.resource, `${base}/mcp`);
        assert.deepEqual(prm.authorization_servers, [base]);

        const asMeta = (await fetch(`${base}/.well-known/oauth-authorization-server`).then((r) =>
            r.json(),
        )) as {
            authorization_endpoint: string;
            token_endpoint: string;
            registration_endpoint: string;
        };
        assert.equal(asMeta.authorization_endpoint, `${base}/oauth/authorize`);
        assert.equal(asMeta.token_endpoint, `${base}/oauth/token`);

        // 3. Dynamic Client Registration (rejects bad URI, accepts localhost loopback)
        const badReg = await fetch(asMeta.registration_endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                client_name: 'Bad',
                redirect_uris: ['javascript:alert(1)'],
            }),
        });
        assert.equal(badReg.status, 400);

        const redirectUri = 'http://127.0.0.1:49152/callback';
        const regRes = await fetch(asMeta.registration_endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                client_name: 'Test Agent',
                redirect_uris: [redirectUri],
            }),
        });
        assert.equal(regRes.status, 201);
        const reg = (await regRes.json()) as { client_id: string };
        assert.match(reg.client_id, /^mcp_/);

        // 4. Browser OAuth 2.1 + PKCE authorize flow
        const codeVerifier = randomBytes(32).toString('base64url');
        const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
        const state = 'xyz-state-123';
        const authQuery = new URLSearchParams({
            response_type: 'code',
            client_id: reg.client_id,
            redirect_uri: redirectUri,
            code_challenge: codeChallenge,
            code_challenge_method: 'S256',
            state,
            scope: 'posts:read posts:write posts:publish media:write',
        });

        const getAuth = await fetch(`${asMeta.authorization_endpoint}?${authQuery}`);
        assert.equal(getAuth.status, 200);
        assert.match(getAuth.headers.get('cache-control') || '', /no-store/);
        const csrfCookie = getAuth.headers.get('set-cookie')!.split(';')[0];
        const html = await getAuth.text();
        const csrfMatch = html.match(/name="csrf" value="([^"]+)"/);
        assert.ok(csrfMatch?.[1]);

        const form = new URLSearchParams({
            csrf: csrfMatch[1],
            response_type: 'code',
            client_id: reg.client_id,
            redirect_uri: redirectUri,
            code_challenge: codeChallenge,
            code_challenge_method: 'S256',
            state,
            scope: 'posts:read posts:write posts:publish media:write',
            username: 'mcp-admin',
            password: 'mcp-super-secret',
            decision: 'approve',
        });
        const postAuth = await fetch(asMeta.authorization_endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                Cookie: csrfCookie,
            },
            body: form,
            redirect: 'manual',
        });
        assert.equal(postAuth.status, 302);
        const location = new URL(postAuth.headers.get('location')!);
        assert.equal(location.searchParams.get('state'), state);
        const code = location.searchParams.get('code')!;
        assert.ok(code.length > 20);

        // 5. Token exchange with PKCE verification
        const tokenRes = await fetch(asMeta.token_endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                grant_type: 'authorization_code',
                code,
                client_id: reg.client_id,
                redirect_uri: redirectUri,
                code_verifier: codeVerifier,
            }),
        });
        assert.equal(tokenRes.status, 200);
        const tokens = (await tokenRes.json()) as {
            access_token: string;
            refresh_token: string;
            token_type: string;
        };
        assert.equal(tokens.token_type, 'Bearer');

        // Replaying the same authorization code must fail
        const replay = await fetch(asMeta.token_endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                grant_type: 'authorization_code',
                code,
                client_id: reg.client_id,
                redirect_uri: redirectUri,
                code_verifier: codeVerifier,
            }),
        });
        assert.equal(replay.status, 400);

        // 6. MCP JSON-RPC helper
        let rpcId = 1;
        const mcpCall = async (method: string, params?: object, token = tokens.access_token) => {
            const res = await fetch(`${base}/mcp`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ jsonrpc: '2.0', id: rpcId++, method, params }),
            });
            assert.equal(res.status, 200);
            assert.match(res.headers.get('cache-control') || '', /no-store/);
            return (await res.json()) as { result: Record<string, unknown> };
        };

        const init = await mcpCall('initialize', { protocolVersion: '2025-06-18' });
        assert.equal((init.result['serverInfo'] as { name: string }).name, 'banegasn-blog-mcp');

        const toolsList = await mcpCall('tools/list');
        const toolNames = (toolsList.result['tools'] as { name: string }[]).map((t) => t.name);
        assert.deepEqual(toolNames, [
            'list_posts',
            'get_post',
            'save_post',
            'publish_post',
            'upload_media',
        ]);

        // 7. Upload media + save draft + verify not public yet + publish + verify public
        const mediaCall = await mcpCall('tools/call', {
            name: 'upload_media',
            arguments: { filename: 'cover.png', dataBase64: TINY_PNG.toString('base64') },
        });
        const mediaOut = JSON.parse(
            ((mediaCall.result['content'] as { text: string }[])[0]).text,
        ) as { url: string };
        assert.match(mediaOut.url, /^\/api\/media\//);

        const saveCall = await mcpCall('tools/call', {
            name: 'save_post',
            arguments: {
                id: 'mcp-created-post',
                title: 'Created via MCP',
                summary: 'A post created through the authenticated MCP server.',
                content: '# Created via MCP\n\nHello from MCP!',
                tags: ['MCP', 'Blog'],
                language: 'en',
                imageUrl: mediaOut.url,
            },
        });
        const savedOut = JSON.parse(
            ((saveCall.result['content'] as { text: string }[])[0]).text,
        ) as { saved: { published: boolean; revision: number } };
        assert.equal(savedOut.saved.published, false);
        assert.equal(savedOut.saved.revision, 1);

        // Draft must NOT be publicly visible yet
        assert.equal((await fetch(`${base}/api/posts/mcp-created-post`)).status, 404);

        // Publish explicitly
        const pubCall = await mcpCall('tools/call', {
            name: 'publish_post',
            arguments: { id: 'mcp-created-post', revision: 1, published: true },
        });
        assert.equal(pubCall.result['isError'], undefined);

        // Now publicly visible with Cloudflare-friendly cache headers
        const publicRes = await fetch(`${base}/api/posts/mcp-created-post`);
        assert.equal(publicRes.status, 200);
        assert.match(publicRes.headers.get('cache-control') || '', /s-maxage=300/);
        assert.ok(publicRes.headers.get('etag'));

        // 8. Refresh token rotation + revocation
        const refreshRes = await fetch(asMeta.token_endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                grant_type: 'refresh_token',
                refresh_token: tokens.refresh_token,
                client_id: reg.client_id,
            }),
        });
        assert.equal(refreshRes.status, 200);
        const refreshed = (await refreshRes.json()) as { access_token: string };
        assert.notEqual(refreshed.access_token, tokens.access_token);

        await fetch(`${base}/oauth/revoke`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token: refreshed.access_token }),
        });
        const afterRevoke = await fetch(`${base}/mcp`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${refreshed.access_token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ jsonrpc: '2.0', id: 99, method: 'ping' }),
        });
        assert.equal(afterRevoke.status, 401);
    } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
        oauth.close();
        posts.close();
        rmSync(dir, { recursive: true, force: true });
        delete process.env['ADMIN_USERNAME'];
        delete process.env['ADMIN_PASSWORD_HASH'];
    }
});
