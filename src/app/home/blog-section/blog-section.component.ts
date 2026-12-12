import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { BlogPostCardComponent } from '../../components/post-card/blog-post-card.component';
import { PostsService } from '../../services/posts.service';

@Component({
    selector: 'app-blog-section',
    imports: [BlogPostCardComponent, DatePipe, RouterLink],
    templateUrl: './blog-section.component.html',
    styles: `
        :host {
            display: block;
        }
        .blog-section {
            padding-block: clamp(3.5rem, 7vw, 5.5rem) clamp(5rem, 9vw, 7rem);
        }
        .featured-card {
            display: grid;
            grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
            align-items: stretch;
            overflow: hidden;
            text-decoration: none;
            color: inherit;
        }
        .featured-media {
            position: relative;
            min-width: 0;
            width: 100%;
            min-height: 22rem;
            overflow: hidden;
            background: var(--bg-subtle);
            border-inline-end: 1px solid var(--border-subtle);
        }
        .featured-image {
            position: absolute;
            inset: 0;
            display: block;
            width: 100%;
            height: 100%;
            object-fit: cover;
            transition: transform var(--duration-slow) var(--ease-out);
        }
        @media (prefers-reduced-motion: no-preference) {
            .featured-card:hover .featured-image {
                transform: scale(1.03);
            }
        }
        .featured-body {
            padding: clamp(1.75rem, 3.2vw, 2.75rem);
            display: flex;
            flex-direction: column;
            justify-content: center;
            gap: 1rem;
        }
        .featured-meta {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 0.55rem;
            font-family: var(--font-mono);
            font-size: 0.75rem;
            color: var(--text-muted);
        }
        .featured-tag {
            color: var(--accent-primary);
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }
        .featured-title {
            font-family: var(--font-display);
            font-size: clamp(1.5rem, 2.4vw, 2rem);
            font-weight: 700;
            line-height: 1.18;
            letter-spacing: -0.028em;
            color: var(--text-primary);
            margin: 0;
            transition: color var(--duration-fast);
        }
        .featured-card:hover .featured-title {
            color: var(--accent-primary);
        }
        .featured-summary {
            font-size: 1.025rem;
            line-height: 1.7;
            color: var(--text-secondary);
            margin: 0;
        }
        .featured-cta {
            margin-block-start: 0.5rem;
            display: inline-flex;
            align-items: center;
            gap: 0.45rem;
            font-size: 0.9rem;
            font-weight: 600;
            color: var(--text-primary);
            transition: color var(--duration-fast);
        }
        .featured-card:hover .featured-cta {
            color: var(--accent-primary);
        }
        .featured-arrow {
            transition: transform var(--duration-fast) var(--ease-out);
        }
        .featured-card:hover .featured-arrow {
            transform: translateX(4px);
        }
        @media (prefers-reduced-motion: no-preference) {
            @supports (animation-timeline: view()) {
                @keyframes scroll-reveal {
                    from {
                        opacity: 0.65;
                        transform: translateY(18px);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0);
                    }
                }
                .featured-card,
                app-blog-post-card {
                    animation: scroll-reveal linear both;
                    animation-timeline: view();
                    animation-range: entry 0% cover 22%;
                }
            }
        }
        @media (max-width: 900px) {
            .featured-card {
                grid-template-columns: 1fr;
            }
            .featured-media {
                aspect-ratio: 16 / 9;
                border-inline-end: 0;
                border-block-end: 1px solid var(--border-subtle);
            }
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlogSectionComponent {
    readonly postsService = inject(PostsService);
    readonly posts = toSignal(this.postsService.getLatestPosts(3));
}
