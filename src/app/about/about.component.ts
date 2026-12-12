import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, Renderer2, afterNextRender, computed, inject, signal } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';

type SystemTrack = 'legacy' | 'product' | 'data';

const TRACK_DETAILS: Record<SystemTrack, { coreLabel: string; caption: string }> = {
    legacy: {
        coreLabel: 'MODERNIZE',
        caption: 'Upgrade aging platforms and architecture without slowing your team down.',
    },
    product: {
        coreLabel: '0 → 1 POC',
        caption: 'Turn an ambitious idea into a working proof of concept in days, not months.',
    },
    data: {
        coreLabel: 'AI · SCALE',
        caption: 'Streamline workflows and integrate practical AI where it creates real leverage.',
    },
};

@Component({
    selector: 'app-about',
    standalone: true,
    imports: [RouterLink],
    templateUrl: './about.component.html',
    styleUrl: './about.component.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AboutComponent {
    private readonly titleService = inject(Title);
    private readonly metaService = inject(Meta);
    private readonly document = inject(DOCUMENT);
    private readonly renderer = inject(Renderer2);
    private readonly destroyRef = inject(DestroyRef);

    readonly activeTrack = signal<SystemTrack>('product');
    readonly isHoveringTrack = signal(false);
    readonly barcelonaTime = signal<string>('');
    readonly spotX = signal<string>('50%');
    readonly spotY = signal<string>('25%');

    readonly currentTrackDetail = computed(() => TRACK_DETAILS[this.activeTrack()]);

    constructor() {
        const origin = this.getOrigin();
        const canonicalUrl = `${origin}/about`;
        const description =
            'About Nico (banegasn) — Software Tech Lead with 10+ years of experience crafting products, user experiences, and scalable company systems.';

        this.titleService.setTitle('About Nico — Software Tech Lead & Freelance Engineer | banegasn.dev');
        this.metaService.updateTag({ name: 'description', content: description });
        this.metaService.updateTag({ property: 'og:title', content: 'About Nico — Software Tech Lead & Freelance Engineer | banegasn.dev' });
        this.metaService.updateTag({ property: 'og:description', content: description });
        this.metaService.updateTag({ property: 'og:type', content: 'website' });
        this.metaService.updateTag({ property: 'og:url', content: canonicalUrl });
        this.metaService.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
        this.metaService.updateTag({ name: 'twitter:title', content: 'About Nico — Software Tech Lead & Freelance Engineer | banegasn.dev' });
        this.metaService.updateTag({ name: 'twitter:description', content: description });
        this.setCanonicalUrl(canonicalUrl);

        afterNextRender(() => {
            this.updateBarcelonaTime();
            const timer = setInterval(() => this.updateBarcelonaTime(), 30_000);
            this.destroyRef.onDestroy(() => clearInterval(timer));
        });
    }

    selectTrack(track: SystemTrack): void {
        this.activeTrack.set(track);
        this.isHoveringTrack.set(true);
    }

    clearHover(): void {
        this.isHoveringTrack.set(false);
    }

    onInvitePointerMove(event: MouseEvent): void {
        const target = event.currentTarget as HTMLElement | null;
        if (!target) {
            return;
        }
        const rect = target.getBoundingClientRect();
        this.spotX.set(`${Math.round(event.clientX - rect.left)}px`);
        this.spotY.set(`${Math.round(event.clientY - rect.top)}px`);
    }

    private updateBarcelonaTime(): void {
        try {
            const formatted = new Intl.DateTimeFormat('en-GB', {
                timeZone: 'Europe/Madrid',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
            }).format(new Date());
            this.barcelonaTime.set(formatted);
        } catch {
            this.barcelonaTime.set('');
        }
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
