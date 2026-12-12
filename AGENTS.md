# Agent Instructions — banegasn.dev

- **Posts live in SQLite, not in git.** Never create Markdown files under `content/posts/`.
- **To create or edit production blog posts**, connect to the authenticated remote MCP server at `https://banegasn.dev/mcp` (OAuth 2.1 browser login). See [docs/mcp-blog-agent.md](docs/mcp-blog-agent.md) for the exact tools and workflow.
- **To populate your local SQLite database with real production posts and media**, run:
  ```bash
  pnpm db:pull
  ```
  (Use `pnpm db:pull -- --include-drafts` if you also need drafts.)
- **Default to drafts:** When creating posts via MCP `save_post`, leave `published: false` unless the user explicitly asks to publish immediately with `publish_post`.
