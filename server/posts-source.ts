import { defer, of } from 'rxjs';
import type { PostsSource } from '../src/app/services/posts.service';
import { commentsDatabasePath } from './comments';
import { PostsRepository } from './posts-repository';

let repository: PostsRepository | undefined;
export function useRuntimePosts(value: PostsRepository): void {
    repository = value;
}

// Only imported by the server config. SSR/prerendering reads SQLite without HTTP.
export function createServerPostsSource(): PostsSource {
    repository ??= new PostsRepository(commentsDatabasePath());
    const posts = repository;
    return {
        list: (query) => defer(() => of(posts.list(query))),
        article: (id) => defer(() => of(posts.article(id))),
    };
}
