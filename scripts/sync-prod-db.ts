import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { commentsDatabasePath } from '../server/comments';
import { imageType } from '../server/media-type';
import { PostsRepository } from '../server/posts-repository';
import type { Post, PostArticle, PostSummary } from '../src/app/models/post.model';

interface AdminPostRecord extends Post {
    published: boolean;
    revision: number;
}

const args = new Set(process.argv.slice(2));
const includeDrafts = args.has('--include-drafts') || args.has('--drafts');
const baseUrl = (process.env['PROD_URL'] || 'https://banegasn.dev').replace(/\/+$/, '');
const dbPath = commentsDatabasePath();

function extractMediaIds(post: Post): string[] {
    const ids = new Set<string>();
    const pattern = /\/api\/media\/([a-zA-Z0-9._-]+)/g;
    for (const source of [post.imageUrl ?? '', post.content ?? '']) {
        for (const match of source.matchAll(pattern)) {
            if (match[1]) ids.add(match[1]);
        }
    }
    return [...ids];
}

async function fetchJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
    const response = await fetch(url, { headers });
    if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching ${url}`);
    }
    return (await response.json()) as T;
}

async function loginAdmin(): Promise<string> {
    let username = process.env['ADMIN_USERNAME'] || '';
    let password = process.env['ADMIN_PASSWORD'] || '';
    if (!username || !password) {
        const rl = createInterface({ input: stdin, output: stdout });
        try {
            if (!username) username = (await rl.question('Admin username: ')).trim();
            if (!password) password = (await rl.question('Admin password: ')).trim();
        } finally {
            rl.close();
        }
    }
    const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Admin-Request': '1',
        },
        body: JSON.stringify({ username, password }),
    });
    if (!response.ok) {
        throw new Error(`Admin login failed (${response.status}).`);
    }
    const setCookie = response.headers.get('set-cookie');
    if (!setCookie) throw new Error('Admin login did not return a session cookie.');
    return setCookie.split(';')[0];
}

async function syncPublicPosts(): Promise<{ post: Post; published: boolean }[]> {
    const discovered = new Set<string>();
    for (const lang of ['es', 'en']) {
        let offset = 0;
        while (true) {
            const page = await fetchJson<PostSummary[]>(
                `${baseUrl}/api/posts?language=${lang}&limit=100&offset=${offset}`,
            );
            for (const summary of page) discovered.add(summary.id);
            if (page.length < 100) break;
            offset += 100;
        }
    }

    const queue = [...discovered];
    const fetched = new Map<string, Post>();
    while (queue.length > 0) {
        const id = queue.shift()!;
        if (fetched.has(id)) continue;
        const article = await fetchJson<PostArticle>(
            `${baseUrl}/api/posts/${encodeURIComponent(id)}`,
        );
        fetched.set(id, {
            ...article.post,
            createdAt: new Date(article.post.createdAt),
        });
        for (const t of article.translations ?? []) {
            if (!fetched.has(t.id)) queue.push(t.id);
        }
    }

    return [...fetched.values()].map((post) => ({ post, published: true }));
}

async function syncAdminPosts(cookie: string): Promise<{ post: Post; published: boolean }[]> {
    const headers = { Cookie: cookie };
    const list = await fetchJson<AdminPostRecord[]>(`${baseUrl}/api/admin/posts`, headers);
    const results: { post: Post; published: boolean }[] = [];
    for (const item of list) {
        const full = await fetchJson<AdminPostRecord>(
            `${baseUrl}/api/admin/posts/${encodeURIComponent(item.id)}`,
            headers,
        );
        results.push({
            post: {
                id: full.id,
                title: full.title,
                summary: full.summary,
                content: full.content,
                createdAt: new Date(full.createdAt),
                imageUrl: full.imageUrl,
                author: full.author,
                seoTitle: full.seoTitle,
                tags: full.tags,
                keywords: full.keywords,
                language: full.language,
                translationGroup: full.translationGroup,
            },
            published: !!full.published,
        });
    }
    return results;
}

async function main(): Promise<void> {
    console.log(`Syncing ${includeDrafts ? 'published + draft' : 'published'} posts from ${baseUrl} -> ${dbPath}`);
    const records = includeDrafts
        ? await syncAdminPosts(await loginAdmin())
        : await syncPublicPosts();

    const repo = new PostsRepository(dbPath);
    try {
        const mediaIds = new Set<string>();
        for (const { post, published } of records) {
            repo.syncRemotePost(post, published);
            for (const id of extractMediaIds(post)) mediaIds.add(id);
        }

        let downloadedMedia = 0;
        for (const id of mediaIds) {
            if (repo.media(id)) continue;
            const res = await fetch(`${baseUrl}/api/media/${encodeURIComponent(id)}`);
            if (!res.ok) {
                console.warn(`Warning: could not fetch /api/media/${id} (HTTP ${res.status})`);
                continue;
            }
            const buffer = Buffer.from(await res.arrayBuffer());
            const detected = imageType(buffer) || res.headers.get('content-type')?.split(';')[0] || 'application/octet-stream';
            repo.addMediaBatch([{ id, type: detected, data: buffer, name: id }]);
            downloadedMedia++;
        }

        console.log(
            `Synced ${records.length} posts (${records.filter((r) => r.published).length} published, ${records.filter((r) => !r.published).length} drafts) and ${downloadedMedia} new media files.`,
        );
    } finally {
        repo.close();
    }
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
});
