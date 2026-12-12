# Blog MCP Server & Database Workflow (for AI Agents)

This blog (`https://banegasn.dev`) stores **all posts and media in SQLite** — there are no hardcoded Markdown files in `content/posts/`.

## 1. Connecting to Production via MCP (OAuth 2.1 Browser Login)

Production exposes a standard **Streamable HTTP MCP server** protected by **OAuth 2.1 + PKCE + Dynamic Client Registration** at:

```
https://banegasn.dev/mcp
```

### MCP Client Configuration

Add this to your MCP client (Antigravity, Claude Code, Cursor, etc.):

```json
{
  "mcpServers": {
    "banegasn-blog": {
      "url": "https://banegasn.dev/mcp"
    }
  }
}
```

### How Authentication Works

1. Your MCP client sends an initial request to `https://banegasn.dev/mcp`.
2. The server responds `401 Unauthorized` with `WWW-Authenticate: Bearer resource_metadata="https://banegasn.dev/.well-known/oauth-protected-resource"`.
3. Your MCP client automatically discovers OAuth metadata, registers dynamically at `/oauth/register`, and opens the user's browser at `https://banegasn.dev/oauth/authorize`.
4. The user signs in with their `ADMIN_USERNAME` / `ADMIN_PASSWORD` and clicks **Approve**.
5. The server issues a PKCE-verified access token (24h) and rotating refresh token (30d), stored hashed in SQLite.

## 2. Available MCP Tools

| Tool | Scope | Purpose |
| :--- | :--- | :--- |
| `list_posts` | `posts:read` | List all published posts and drafts (filter by `publishedOnly` or `language`). |
| `get_post` | `posts:read` | Read full metadata, Markdown content, `published` flag, and current `revision`. |
| `upload_media` | `media:write` | Upload a base64 PNG/JPEG/WebP/GIF (max 8 MB) and get `/api/media/<id>`. |
| `save_post` | `posts:write` | Create or update a post. **Defaults to `published: false` (draft)**. Use `revision: -1` for new posts or the current `revision` for updates. |
| `publish_post` | `posts:publish` | Explicitly publish (`published: true`) or unpublish (`published: false`) an existing post. |

### Recommended Agent Workflow for New Blog Posts

1. Call `list_posts` first to check existing slugs, `translationGroup` naming, and tone.
2. If adding a cover or inline image, call `upload_media` first and use the returned `/api/media/<id>` as `imageUrl`.
3. Call `save_post` with `published: false` (default) for both Spanish (`<slug>`) and English (`<slug>-en`) versions sharing the same `translationGroup`.
4. Ask the user to review the draft in Studio (`https://banegasn.dev/admin`), or call `publish_post` once approved.
5. **Markdown tip:** Put bold formatting *outside* links (`**[text](url)**`, not `[**text**](url)`).

## 3. Syncing Real Production Posts to Your Local Database

To develop locally with real production posts and images:

```bash
# Sync all published posts + /api/media/* assets (no login required)
pnpm db:pull

# Also include unpublished drafts (uses ADMIN_USERNAME/ADMIN_PASSWORD or prompts)
pnpm db:pull -- --include-drafts
```

Then start the local dev server:

```bash
pnpm dev
```

## 4. Production Deployment Notes (Railway + Cloudflare)

- **Required env vars on Railway:**
  - `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH` (generate with `pnpm admin:password`)
  - `COMMENTS_DB_PATH` pointing to the persistent Railway volume (stores posts, comments, media, and OAuth tokens)
  - `PUBLIC_SITE_URL=https://banegasn.dev` (ensures OAuth discovery metadata always emits canonical HTTPS URLs behind Cloudflare/Railway proxies)
  - Optional: `CLOUDFLARE_ORIGIN_SECRET` (if Cloudflare injects `X-Origin-Secret`, rate-limiting trusts `CF-Connecting-IP`)
- **Edge caching:**
  - Public SSR pages (`/`, `/blog`, `/blog/:id`), `/api/posts*`, `/sitemap.xml`, and `/api/media/*` emit Cloudflare-friendly `Cache-Control` + `ETag` headers (`s-maxage` + `stale-while-revalidate`, and `immutable` for media).
  - `/mcp`, `/oauth/*`, `/api/auth/*`, `/api/admin/*`, and `/admin/*` always return `Cache-Control: no-store, private` so Cloudflare never caches sensitive or authenticated responses.
