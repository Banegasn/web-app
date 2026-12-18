import { renderSitemap } from './server/sitemap';
import { CommonEngine } from '@angular/ssr/node';
import bootstrap from './server/runtime-bootstrap';
import { useRuntimePosts } from './server/posts-source';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { adminRequestIsAuthorized, createAuthRouter } from './server/admin-auth';
import { createAdminRouter, createMediaRouter } from './server/admin';
import { createMcpOAuthRouter, McpOAuthStore } from './server/mcp-oauth';
import { createMcpRouter } from './server/mcp-server';
import express from 'express';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostsRepository } from './server/posts-repository';
import { createPostsRouter } from './server/posts';
import { commentsDatabasePath, createCommentsRouter } from './server/comments';

// The Express app is exported so that it can be used by serverless Functions.
export function app(): express.Express {
    const server = express();
    const serverDistFolder = dirname(fileURLToPath(import.meta.url));
    const browserDistFolder = resolve(serverDistFolder, '../browser');
    const indexHtml = join(serverDistFolder, 'index.server.html');

    server.set('view engine', 'html');
    server.set('views', browserDistFolder);
    server.set('trust proxy', 1);

    // Allow Angular's fixed hydration scripts and the configured analytics endpoints.
    server.use((_req, res, next) => {
        res.setHeader(
            'Content-Security-Policy',
            [
                "default-src 'self'",
                "script-src 'self' https: 'unsafe-inline'",
                "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
                "img-src 'self' data: https:",
                "font-src 'self' https://fonts.gstatic.com",
                "connect-src 'self' https:",
                "worker-src 'self' blob:",
                "frame-ancestors 'self' https://trk.tivq.link",
                "base-uri 'self'",
                "form-action 'self'",
            ].join('; '),
        );
        next();
    });

    const dbPath = commentsDatabasePath();
    const posts = new PostsRepository(dbPath);
    posts.promoteAllToManaged();
    const mcpOAuth = new McpOAuthStore(dbPath);
    server.use(createMcpOAuthRouter(mcpOAuth));
    server.use('/mcp', createMcpRouter(posts, mcpOAuth));
    server.use('/api/auth', createAuthRouter());
    server.use('/api/admin', createAdminRouter(posts, mcpOAuth));
    server.use('/api/media', createMediaRouter(posts));
    server.use('/api/posts', createPostsRouter(posts));

    server.use(
        '/api/comments',
        express.json({ limit: '8kb', type: 'application/json' }),
        createCommentsRouter(undefined, (id) => posts.exists(id)),
    );

    useRuntimePosts(posts);
    const engine = new CommonEngine({ allowedHosts: ['banegasn.dev'] });
    const shell = readFileSync(indexHtml, 'utf8');
    const buildVersion =
        process.env['RAILWAY_DEPLOYMENT_ID']?.slice(0, 8) ||
        createHash('sha1').update(shell).digest('hex').slice(0, 8);
    const rendered = new Map<string, Promise<string>>();
    let renderedVersion = posts.contentVersion;
    server.get('/sitemap.xml', (_req, res) => {
        res.type('application/xml').setHeader(
            'Cache-Control',
            'public, max-age=300, s-maxage=600, stale-while-revalidate=3600',
        );
        res.send(renderSitemap(posts.allMetadata()));
    });
    server.get(['/', '/blog', '/blog/:id'], (req, res, next) => {
        if (req.params['id'] && !posts.exists(req.params['id'])) {
            res.status(404).setHeader('Cache-Control', 'no-store');
            res.send(shell);
            return;
        }
        const isAdmin = adminRequestIsAuthorized(req);
        if (isAdmin) {
            res.setHeader('Cache-Control', 'no-store, private');
        } else {
            const etag = `W/"html-b${buildVersion}-v${posts.contentVersion}-${req.path}"`;
            res.setHeader(
                'Cache-Control',
                'public, max-age=0, s-maxage=60, must-revalidate',
            );
            res.setHeader('Vary', 'Accept-Encoding');
            res.setHeader('ETag', etag);
            if (req.headers['if-none-match'] === etag) {
                res.status(304).end();
                return;
            }
        }
        if (renderedVersion !== posts.contentVersion) {
            rendered.clear();
            renderedVersion = posts.contentVersion;
        }
        let page = rendered.get(req.path);
        if (!page) {
            if (rendered.size >= 12)
                rendered.delete(rendered.keys().next().value!);
            page = engine.render({
                bootstrap,
                document: shell,
                url: `https://banegasn.dev${req.path}`,
                publicPath: browserDistFolder,
                inlineCriticalCss: false,
            });
            rendered.set(req.path, page);
            const pending = page;
            page.catch(() => {
                if (rendered.get(req.path) === pending)
                    rendered.delete(req.path);
            });
        }
        page.then((html) => res.send(html)).catch(next);
    });

    server.use('/admin', (_req, res, next) => {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        res.setHeader('Cache-Control', 'no-store');
        next();
    });
    server.use('/api', (_req, res) => {
        res.status(404).json({ error: 'Ruta no encontrada.' });
    });

    // Serve static files from /browser
    server.get(
        '**',
        express.static(browserDistFolder, {
            maxAge: '1y',
            index: 'index.html',
            setHeaders: (res, filePath) => {
                if (filePath.endsWith('.html')) {
                    // Keep HTML fresh across deploys while allowing short edge caching.
                    res.setHeader(
                        'Cache-Control',
                        'public, max-age=0, s-maxage=60, must-revalidate',
                    );
                }
                if (
                    filePath.endsWith('robots.txt') ||
                    filePath.endsWith('sitemap.xml') ||
                    filePath.endsWith('.webmanifest')
                ) {
                    res.setHeader(
                        'Cache-Control',
                        'public, max-age=3600, s-maxage=3600',
                    );
                }
            },
        }),
    );

    // Keep retired public Markdown URLs from returning the application shell.
    server.get('/posts/*', (_req, res) => {
        res.status(404).type('text/plain').send('Post not found');
    });

    // Never serve the SPA HTML shell for missing static assets (e.g. stale hashed chunks).
    server.get(
        /\.(?:js|mjs|css|map|json|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|eot|txt|xml)$/i,
        (_req, res) => {
            res.status(404).setHeader('Cache-Control', 'no-store').type('text/plain').send('Not found');
        },
    );

    // Other routes use the client shell; public blog routes render the live database above.
    server.get('**', (_req, res) => {
        // Do not let a CDN cache a client-side fallback under an arbitrary URL.
        res.setHeader('Cache-Control', 'no-store');
        res.sendFile(indexHtml);
    });

    return server;
}

function run(): void {
    const port = Number(process.env['PORT'] || 4000);
    const server = app();
    const listener = server.listen(port, () => {
        const address = listener.address();
        const actualPort = address && typeof address !== 'string' ? address.port : port;
        console.log(`Node Express server listening on http://localhost:${actualPort}`);
    });
}

run();
