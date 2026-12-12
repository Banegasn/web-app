import { createAuthRouter } from './admin-auth';
import { createAdminRouter, createMediaRouter } from './admin';
import express from 'express';
import { createMcpOAuthRouter, McpOAuthStore } from './mcp-oauth';
import { createMcpRouter } from './mcp-server';
import { PostsRepository } from './posts-repository';
import { createPostsRouter } from './posts';
import { commentsDatabasePath, createCommentsRouter } from './comments';

const server = express();
const port = Number.parseInt(process.env['COMMENTS_PORT'] || '4001', 10);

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

server.listen(port, '127.0.0.1', () => {
    console.log(`Blog API & MCP listening on http://127.0.0.1:${port}`);
});
