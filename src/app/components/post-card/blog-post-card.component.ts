import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PostSummary } from '../../models/post.model';

@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    selector: 'app-blog-post-card',
    imports: [DatePipe, RouterLink],
    templateUrl: './blog-post-card.component.html',
    styles: `
        :host {
            display: block;
            height: 100%;
        }

        .post-card {
            display: flex;
            flex-direction: column;
            height: 100%;
            overflow: hidden;
            text-decoration: none;
            color: inherit;
        }

        .post-media {
            position: relative;
            aspect-ratio: 16 / 9;
            overflow: hidden;
            background: var(--bg-subtle);
            border-block-end: 1px solid var(--border-subtle);
        }

        .post-image {
            display: block;
            inline-size: 100%;
            block-size: 100%;
            object-fit: cover;
            transition: transform var(--duration-slow) var(--ease-out);
        }

        @media (prefers-reduced-motion: no-preference) {
            .post-card:hover .post-image {
                transform: scale(1.035);
            }
        }

        .post-placeholder {
            inline-size: 100%;
            block-size: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            color: var(--text-muted);
        }

        .post-body {
            padding: 1.4rem 1.5rem 1.5rem;
            display: flex;
            flex-direction: column;
            flex: 1;
        }

        .post-meta {
            display: flex;
            align-items: center;
            gap: 0.45rem;
            margin-block-end: 0.75rem;
            font-family: var(--font-mono);
            font-size: 0.72rem;
            color: var(--text-muted);
        }

        .meta-dot {
            opacity: 0.5;
        }

        .post-tag {
            color: var(--accent-primary);
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            max-inline-size: 12rem;
        }

        .post-title {
            font-family: var(--font-display);
            font-size: 1.28rem;
            font-weight: 700;
            line-height: 1.26;
            letter-spacing: -0.022em;
            color: var(--text-primary);
            margin: 0 0 0.7rem;
            transition: color var(--duration-fast) var(--ease-standard);
        }

        .post-card:hover .post-title {
            color: var(--accent-primary);
        }

        .post-summary {
            font-size: 0.975rem;
            line-height: 1.65;
            color: var(--text-secondary);
            margin: 0 0 1.35rem;
            display: -webkit-box;
            -webkit-line-clamp: 3;
            -webkit-box-orient: vertical;
            overflow: hidden;
        }

        .post-footer {
            margin-block-start: auto;
            display: inline-flex;
            align-items: center;
            gap: 0.4rem;
            font-size: 0.825rem;
            font-weight: 600;
            color: var(--text-primary);
            transition: color var(--duration-fast) var(--ease-standard);
        }

        .post-card:hover .post-footer {
            color: var(--accent-primary);
        }

        .post-arrow {
            transition: transform var(--duration-fast) var(--ease-out);
        }

        .post-card:hover .post-arrow {
            transform: translateX(4px);
        }
    `,
})
export class BlogPostCardComponent {
    readonly post = input<PostSummary>();
}
