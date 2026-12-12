import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { BlogPostCardComponent } from '../../components/post-card/blog-post-card.component';
import { PostsService } from '../../services/posts.service';

@Component({
    selector: 'app-blog-section',
    imports: [BlogPostCardComponent, RouterLink],
    templateUrl: './blog-section.component.html',
    styles: `
        :host {
            display: block;
        }
        .blog-section {
            padding-block: clamp(3.5rem, 7vw, 5.5rem) clamp(5rem, 9vw, 7rem);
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
                app-blog-post-card {
                    animation: scroll-reveal linear both;
                    animation-timeline: view();
                    animation-range: entry 0% cover 22%;
                }
            }
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlogSectionComponent {
    readonly postsService = inject(PostsService);
    readonly posts = toSignal(this.postsService.getLatestPosts(3));
}
