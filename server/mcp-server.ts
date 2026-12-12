import { randomUUID } from 'node:crypto';
import { Router, json } from 'express';
import type { Post } from '../src/app/models/post.model';
import { imageType } from './media-type';
import {
    createMcpAuthMiddleware,
    resolveIssuer,
    type McpAuthContext,
    type McpOAuthStore,
    type McpScope,
} from './mcp-oauth';
import type { PostsRepository } from './posts-repository';

interface JsonRpcRequest {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
}

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const TOOLS = [
    {
        name: 'list_posts',
        description:
            'List all blog posts (both published articles and drafts) with their id (slug), title, language, translationGroup, published status, revision, createdAt, tags, and imageUrl.',
        inputSchema: {
            type: 'object',
            properties: {
                publishedOnly: {
                    type: 'boolean',
                    description: 'If true, only return published posts.',
                },
                language: {
                    type: 'string',
                    enum: ['es', 'en'],
                    description: 'Optional language filter.',
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: 'get_post',
        description:
            'Fetch a single blog post (draft or published) by slug id, including full Markdown content, metadata, published status, and current revision.',
        inputSchema: {
            type: 'object',
            required: ['id'],
            properties: {
                id: {
                    type: 'string',
                    description: 'Post slug (lowercase letters, digits, hyphens).',
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: 'save_post',
        description:
            'Create a new blog post or update an existing one. Defaults to saving as a draft (published: false). Use revision: -1 for a brand new post, or pass the current revision from get_post when updating.',
        inputSchema: {
            type: 'object',
            required: ['id', 'title', 'summary', 'content'],
            properties: {
                id: {
                    type: 'string',
                    description: 'URL slug (e.g. "my-new-post" or "my-new-post-en").',
                },
                title: { type: 'string', description: 'Post title (max 300 chars).' },
                summary: { type: 'string', description: 'Short summary/meta description.' },
                content: { type: 'string', description: 'Full Markdown body of the post.' },
                seoTitle: { type: 'string', description: 'Optional SEO title.' },
                author: { type: 'string', description: 'Author name (default: Nicolás Banegas).' },
                tags: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'List of tags.',
                },
                keywords: { type: 'string', description: 'Comma-separated SEO keywords.' },
                language: {
                    type: 'string',
                    enum: ['es', 'en'],
                    description: 'Post language ("es" or "en").',
                },
                translationGroup: {
                    type: 'string',
                    description: 'Shared identifier linking ES and EN translations.',
                },
                imageUrl: {
                    type: 'string',
                    description: 'Cover image URL (e.g. "/api/media/<id>" from upload_media or https:// URL).',
                },
                createdAt: {
                    type: 'string',
                    description: 'ISO 8601 date string (defaults to now).',
                },
                published: {
                    type: 'boolean',
                    description: 'Defaults to false (draft). Setting true requires posts:publish scope.',
                },
                revision: {
                    type: 'integer',
                    description: 'Optimistic lock revision: -1 for a new post, or current revision for updates.',
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: 'publish_post',
        description:
            'Explicitly publish (or unpublish with published: false) an existing blog post by slug id and current revision.',
        inputSchema: {
            type: 'object',
            required: ['id', 'revision'],
            properties: {
                id: { type: 'string', description: 'Post slug id.' },
                revision: {
                    type: 'integer',
                    description: 'Current revision number from get_post or save_post.',
                },
                published: {
                    type: 'boolean',
                    description: 'True to publish (default), false to unpublish back to draft.',
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: 'upload_media',
        description:
            'Upload a PNG, JPEG, WebP, or GIF image (base64-encoded, up to 8 MB) into the blog media store. Returns the permanent /api/media/<id> URL to use in imageUrl or Markdown.',
        inputSchema: {
            type: 'object',
            required: ['filename', 'dataBase64'],
            properties: {
                filename: {
                    type: 'string',
                    description: 'Original filename (e.g. "cover.png").',
                },
                dataBase64: {
                    type: 'string',
                    description: 'Raw base64-encoded image bytes (without data: URI prefix, or with it).',
                },
            },
            additionalProperties: false,
        },
    },
];

function toolResult(data: unknown, isError = false) {
    return {
        content: [
            {
                type: 'text',
                text: typeof data === 'string' ? data : JSON.stringify(data, null, 2),
            },
        ],
        ...(isError ? { isError: true } : {}),
    };
}

function hasScope(auth: McpAuthContext, scope: McpScope): boolean {
    return auth.scopes.has(scope);
}

function handleToolCall(
    name: string,
    args: Record<string, unknown>,
    auth: McpAuthContext,
    posts: PostsRepository,
    issuer: string,
) {
    switch (name) {
        case 'list_posts': {
            if (!hasScope(auth, 'posts:read')) {
                return toolResult('Insufficient scope: posts:read required.', true);
            }
            const publishedOnly = args['publishedOnly'] === true;
            const language =
                typeof args['language'] === 'string' ? args['language'] : undefined;
            const list = (
                posts.adminList() as {
                    id: string;
                    published: boolean;
                    language?: string;
                }[]
            ).filter((item) => {
                if (publishedOnly && !item.published) return false;
                if (language && item.language !== language) return false;
                return true;
            });
            return toolResult({ count: list.length, posts: list });
        }

        case 'get_post': {
            if (!hasScope(auth, 'posts:read')) {
                return toolResult('Insufficient scope: posts:read required.', true);
            }
            const id = typeof args['id'] === 'string' ? args['id'].trim() : '';
            if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(id)) {
                return toolResult('Invalid post slug id.', true);
            }
            const post = posts.adminArticle(id);
            if (!post) return toolResult(`Post "${id}" not found.`, true);
            return toolResult(post);
        }

        case 'save_post': {
            if (!hasScope(auth, 'posts:write')) {
                return toolResult('Insufficient scope: posts:write required.', true);
            }
            const published = args['published'] === true;
            if (published && !hasScope(auth, 'posts:publish')) {
                return toolResult(
                    'Insufficient scope: posts:publish required to publish directly. Save as draft (published: false) instead.',
                    true,
                );
            }
            const id = typeof args['id'] === 'string' ? args['id'].trim() : '';
            const title = typeof args['title'] === 'string' ? args['title'].trim() : '';
            const summary = typeof args['summary'] === 'string' ? args['summary'] : '';
            const content = typeof args['content'] === 'string' ? args['content'] : '';
            const seoTitle =
                typeof args['seoTitle'] === 'string' ? args['seoTitle'] : undefined;
            const author =
                typeof args['author'] === 'string' && args['author'].trim()
                    ? args['author'].trim()
                    : 'Nicolás Banegas';
            const keywords =
                typeof args['keywords'] === 'string' ? args['keywords'] : undefined;
            const translationGroup =
                typeof args['translationGroup'] === 'string'
                    ? args['translationGroup'].trim()
                    : undefined;
            const imageUrl =
                typeof args['imageUrl'] === 'string' ? args['imageUrl'].trim() : undefined;
            const language =
                typeof args['language'] === 'string' ? args['language'] : 'es';
            const tags = Array.isArray(args['tags'])
                ? args['tags'].filter((t): t is string => typeof t === 'string')
                : [];
            const createdAtRaw =
                typeof args['createdAt'] === 'string'
                    ? args['createdAt']
                    : new Date().toISOString();
            const revision =
                typeof args['revision'] === 'number' && Number.isInteger(args['revision'])
                    ? args['revision']
                    : -1;

            if (
                !/^[a-z0-9][a-z0-9-]{0,99}$/.test(id) ||
                !title ||
                title.length > 300 ||
                summary.length > 2000 ||
                content.length > 500000 ||
                tags.length > 30 ||
                tags.some((t) => t.length > 100) ||
                !['es', 'en', ''].includes(language) ||
                !Number.isFinite(Date.parse(createdAtRaw)) ||
                (published && (!summary.trim() || !content.trim())) ||
                (imageUrl && !/^(https:\/\/|\/[^/])/.test(imageUrl))
            ) {
                return toolResult(
                    'Invalid post fields. Check slug, title, summary, content, tags, language, createdAt, and imageUrl (must start with https:// or /).',
                    true,
                );
            }

            const post: Post = {
                id,
                title,
                summary,
                content,
                author,
                seoTitle,
                keywords,
                translationGroup,
                imageUrl,
                tags,
                language,
                createdAt: new Date(createdAtRaw),
                updatedAt: new Date(),
            };
            try {
                const saved = posts.save(post, published, revision);
                return toolResult({
                    saved,
                    url: published ? `${issuer}/blog/${id}` : `${issuer}/admin`,
                    note: published
                        ? 'Post saved and published.'
                        : 'Draft saved. Use publish_post or Admin Studio to publish.',
                });
            } catch (error) {
                if (error instanceof Error && error.message === 'CONFLICT') {
                    return toolResult(
                        `Revision conflict for "${id}". Call get_post first to fetch the current revision.`,
                        true,
                    );
                }
                throw error;
            }
        }

        case 'publish_post': {
            if (!hasScope(auth, 'posts:publish')) {
                return toolResult('Insufficient scope: posts:publish required.', true);
            }
            const id = typeof args['id'] === 'string' ? args['id'].trim() : '';
            const revision = args['revision'];
            const published = args['published'] !== false;
            if (
                !/^[a-z0-9][a-z0-9-]{0,99}$/.test(id) ||
                typeof revision !== 'number' ||
                !Number.isInteger(revision)
            ) {
                return toolResult('Valid id and integer revision are required.', true);
            }
            try {
                const updated = posts.setPublished(id, published, revision);
                return toolResult({
                    post: updated,
                    url: published ? `${issuer}/blog/${id}` : undefined,
                });
            } catch (error) {
                if (error instanceof Error) {
                    if (error.message === 'NOT_FOUND') {
                        return toolResult(`Post "${id}" not found.`, true);
                    }
                    if (error.message === 'CONFLICT') {
                        return toolResult(
                            `Revision conflict for "${id}". Call get_post to check the latest revision.`,
                            true,
                        );
                    }
                    if (error.message === 'INCOMPLETE') {
                        return toolResult(
                            `Post "${id}" cannot be published without title, summary, and content.`,
                            true,
                        );
                    }
                }
                throw error;
            }
        }

        case 'upload_media': {
            if (!hasScope(auth, 'media:write')) {
                return toolResult('Insufficient scope: media:write required.', true);
            }
            const filename =
                typeof args['filename'] === 'string' && args['filename'].trim()
                    ? args['filename'].trim().slice(0, 200)
                    : 'image.png';
            const rawB64 = typeof args['dataBase64'] === 'string' ? args['dataBase64'].trim() : '';
            if (!rawB64) {
                return toolResult('dataBase64 is required.', true);
            }
            const cleaned = rawB64.replace(/^data:[^;]+;base64,/, '');
            const buffer = Buffer.from(cleaned, 'base64');
            if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
                return toolResult('Image must be non-empty and at most 8 MB.', true);
            }
            const detected = imageType(buffer);
            if (!detected) {
                return toolResult(
                    'Unsupported or invalid image bytes. Allowed formats: PNG, JPEG, WebP, GIF.',
                    true,
                );
            }
            const id = randomUUID();
            posts.addMedia(id, detected, buffer, filename);
            return toolResult({
                id,
                url: `/api/media/${id}`,
                absoluteUrl: `${issuer}/api/media/${id}`,
                contentType: detected,
                size: buffer.length,
            });
        }

        default:
            return toolResult(`Unknown tool "${name}".`, true);
    }
}

export function createMcpRouter(posts: PostsRepository, oauth: McpOAuthStore): Router {
    const router = Router();
    router.use(createMcpAuthMiddleware(oauth));

    // Stateless Streamable HTTP: no long-lived SSE stream needed behind Cloudflare/Railway.
    router.get('/', (_req, res) => {
        res.setHeader('Allow', 'POST, DELETE, OPTIONS');
        res.sendStatus(405);
    });

    router.delete('/', (_req, res) => {
        res.sendStatus(204);
    });

    router.post('/', json({ limit: '12mb' }), (req, res) => {
        res.setHeader('X-Accel-Buffering', 'no');
        const msg = req.body as JsonRpcRequest | undefined;
        if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
            res.status(400).json({
                jsonrpc: '2.0',
                id: msg?.id ?? null,
                error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
            });
            return;
        }

        const isNotification = msg.id === undefined || msg.id === null;
        const auth = res.locals['mcpAuth'] as McpAuthContext;
        const issuer = resolveIssuer(req);

        if (msg.method === 'notifications/initialized' || msg.method === 'notifications/cancelled') {
            res.sendStatus(202);
            return;
        }

        if (msg.method === 'initialize') {
            const requested =
                typeof msg.params?.['protocolVersion'] === 'string'
                    ? msg.params['protocolVersion']
                    : SUPPORTED_PROTOCOL_VERSIONS[0];
            const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
                ? requested
                : SUPPORTED_PROTOCOL_VERSIONS[0];
            res.json({
                jsonrpc: '2.0',
                id: msg.id,
                result: {
                    protocolVersion,
                    capabilities: { tools: {} },
                    serverInfo: {
                        name: 'banegasn-blog-mcp',
                        version: '1.0.0',
                    },
                    instructions:
                        'Use list_posts and get_post to inspect existing posts, upload_media to upload cover or inline images, save_post to create or update drafts (defaults to published: false), and publish_post when ready to go live.',
                },
            });
            return;
        }

        if (msg.method === 'ping') {
            res.json({ jsonrpc: '2.0', id: msg.id, result: {} });
            return;
        }

        if (msg.method === 'tools/list') {
            res.json({
                jsonrpc: '2.0',
                id: msg.id,
                result: { tools: TOOLS },
            });
            return;
        }

        if (msg.method === 'tools/call') {
            const toolName =
                typeof msg.params?.['name'] === 'string' ? msg.params['name'] : '';
            const toolArgs =
                msg.params?.['arguments'] &&
                typeof msg.params['arguments'] === 'object' &&
                !Array.isArray(msg.params['arguments'])
                    ? (msg.params['arguments'] as Record<string, unknown>)
                    : {};
            const result = handleToolCall(toolName, toolArgs, auth, posts, issuer);
            if (isNotification) {
                res.sendStatus(202);
                return;
            }
            res.json({ jsonrpc: '2.0', id: msg.id, result });
            return;
        }

        if (isNotification) {
            res.sendStatus(202);
            return;
        }
        res.status(404).json({
            jsonrpc: '2.0',
            id: msg.id,
            error: { code: -32601, message: `Method not found: ${msg.method}` },
        });
    });

    return router;
}
