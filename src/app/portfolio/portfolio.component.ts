import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, Renderer2, computed, inject, signal } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { PORTFOLIO_PROJECTS, ProjectCategory } from './portfolio.data';

type FilterOption = 'all' | ProjectCategory;

@Component({
    selector: 'app-portfolio',
    standalone: true,
    imports: [RouterLink],
    templateUrl: './portfolio.component.html',
    styleUrl: './portfolio.component.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortfolioComponent {
    private readonly titleService = inject(Title);
    private readonly metaService = inject(Meta);
    private readonly document = inject(DOCUMENT);
    private readonly renderer = inject(Renderer2);

    readonly filter = signal<FilterOption>('all');
    readonly totalCount = PORTFOLIO_PROJECTS.length;
    readonly productCount = PORTFOLIO_PROJECTS.filter((p) => p.category === 'product').length;
    readonly clientCount = PORTFOLIO_PROJECTS.filter((p) => p.category === 'client').length;

    readonly visibleProjects = computed(() => {
        const current = this.filter();
        if (current === 'all') return PORTFOLIO_PROJECTS;
        return PORTFOLIO_PROJECTS.filter((project) => project.category === current);
    });

    constructor() {
        const origin = this.getOrigin();
        const canonicalUrl = `${origin}/portfolio`;
        const description =
            'Selected software products and client platforms built by banegasn: Pling, Tivq, Achuray, Banegas Propiedades, and Trust Ride.';

        this.titleService.setTitle('Portfolio — Selected Work | banegasn.dev');
        this.metaService.updateTag({ name: 'description', content: description });
        this.metaService.updateTag({ property: 'og:title', content: 'Portfolio — Selected Work | banegasn.dev' });
        this.metaService.updateTag({ property: 'og:description', content: description });
        this.metaService.updateTag({ property: 'og:type', content: 'website' });
        this.metaService.updateTag({ property: 'og:url', content: canonicalUrl });
        this.metaService.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
        this.metaService.updateTag({ name: 'twitter:title', content: 'Portfolio — Selected Work | banegasn.dev' });
        this.metaService.updateTag({ name: 'twitter:description', content: description });
        this.setCanonicalUrl(canonicalUrl);
    }

    private getOrigin(): string {
        const origin = this.document.location.origin;
        return origin && origin !== 'null' ? origin : 'https://banegasn.dev';
    }

    private setCanonicalUrl(canonicalUrl: string): void {
        let link: HTMLLinkElement | null = this.document.querySelector('link[rel="canonical"]');
        if (!link) {
            link = this.renderer.createElement('link');
            this.renderer.setAttribute(link, 'rel', 'canonical');
            this.renderer.appendChild(this.document.head, link);
        }
        this.renderer.setAttribute(link, 'href', canonicalUrl);
    }
}
