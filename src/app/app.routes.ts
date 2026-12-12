import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, Routes } from '@angular/router';
import { PostsService } from './services/posts.service';

export const routes: Routes = [
    {
        path: 'tools/seo',
        data: { language: 'es' },
        loadComponent: () =>
            import('./tools/seo/seo-tool.component').then(
                (m) => m.SeoToolComponent,
            ),
    },
    {
        path: 'tools/seo/en',
        data: { language: 'en' },
        loadComponent: () =>
            import('./tools/seo/seo-tool.component').then(
                (m) => m.SeoToolComponent,
            ),
    },
    {
        path: 'admin',
        canDeactivate: [
            (component: { leave: () => boolean }) => component.leave(),
        ],
        loadComponent: () =>
            import('./admin/studio/studio.component').then(
                (m) => m.StudioComponent,
            ),
    },
    {
        path: 'about',
        loadComponent: () =>
            import('./about/about.component').then(
                (m) => m.AboutComponent,
            ),
    },
    {
        path: 'portfolio',
        loadComponent: () =>
            import('./portfolio/portfolio.component').then(
                (m) => m.PortfolioComponent,
            ),
    },
    {
        path: 'blog',
        resolve: {
            posts: () => {
                const postsService = inject(PostsService);
                return postsService.getAllPosts({ limit: 25 });
            },
        },
        loadComponent: () =>
            import('./blog/blog-list/blog-list.component').then(
                (m) => m.BlogListComponent,
            ),
    },
    {
        path: 'blog/:id',
        resolve: {
            article: (route: ActivatedRouteSnapshot) =>
                inject(PostsService).getArticle(route.params['id']),
        },
        loadComponent: () =>
            import('./blog/blog-post/blog-post.component').then(
                (m) => m.BlogPostComponent,
            ),
    },
    {
        path: '',
        loadComponent: () =>
            import('./home/home.component').then((m) => m.HomeComponent),
    },
    { path: '**', redirectTo: '/' },
];
