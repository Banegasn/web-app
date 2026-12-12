import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
    selector: 'app-footer',
    standalone: true,
    imports: [RouterLink],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <footer class="site-footer">
            <div class="ds-container footer-inner">
                <div class="footer-brand">
                    <a routerLink="/" class="brand-link">
                        <span class="brand-name">banegasn<span class="brand-tld">.dev</span></span>
                    </a>
                    <span class="footer-sep" aria-hidden="true">·</span>
                    <p class="footer-copy">&copy; {{ year }} Nicolás Banegas</p>
                </div>

                <nav class="footer-links" aria-label="Footer navigation">
                    <a routerLink="/">Home</a>
                    <a routerLink="/portfolio">Portfolio</a>
                    <a routerLink="/blog">Blog</a>
                    <a routerLink="/about">About</a>
                    <a href="https://www.linkedin.com/in/nicolasbanegas/" target="_blank" rel="noopener noreferrer">
                        LinkedIn <span aria-hidden="true">↗</span>
                    </a>
                    <a href="https://github.com/Banegasn" target="_blank" rel="noopener noreferrer">
                        GitHub <span aria-hidden="true">↗</span>
                    </a>
                </nav>
            </div>
        </footer>
    `,
    styles: `
        .site-footer {
            margin-block-start: auto;
            border-block-start: 1px solid var(--border-subtle);
            background: var(--bg-canvas);
            padding-block: 2.25rem;
        }

        .footer-inner {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 1rem 2rem;
        }

        .footer-brand {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 0.65rem;
        }

        .brand-link {
            text-decoration: none;
            color: var(--text-primary);
        }

        .brand-name {
            font-family: var(--font-display);
            font-size: 1rem;
            font-weight: 800;
            letter-spacing: -0.03em;
        }

        .brand-tld {
            color: var(--accent-primary);
        }

        .footer-sep {
            color: var(--text-muted);
            opacity: 0.45;
        }

        .footer-copy {
            margin: 0;
            font-size: 0.875rem;
            color: var(--text-muted);
        }

        .footer-links {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 0.65rem 1.4rem;
        }

        .footer-links a {
            color: var(--text-muted);
            text-decoration: none;
            font-size: 0.875rem;
            font-weight: 500;
            white-space: nowrap;
            transition: color var(--duration-fast) var(--ease-standard);
        }

        .footer-links a:hover {
            color: var(--text-primary);
        }
    `,
})
export class FooterComponent {
    readonly year = new Date().getFullYear();
}
