import { Clipboard } from '@angular/cdk/clipboard';
import { Dialog } from '@angular/cdk/dialog';
import { DOCUMENT, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, Renderer2, SecurityContext, ViewEncapsulation, computed, effect, inject, input, viewChild } from '@angular/core';
import { DomSanitizer, Meta, Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import plaintext from 'highlight.js/lib/languages/plaintext';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { Marked } from 'marked';
import { ShareDialogComponent } from '../../components/share/share.dialog.component';
import { Post, PostArticle, PostSummary } from '../../models/post.model';
import { BlogCommentsComponent } from '../blog-comments/blog-comments.component';

// Register only the languages used by published posts, once per module.
for (const [name, language] of Object.entries({ bash, json, markdown, plaintext, typescript, xml, yaml })) {
    hljs.registerLanguage(name, language);
}
hljs.registerAliases(['shell'], { languageName: 'bash' });

@Component({
    selector: 'app-blog-post',
    host: { class: 'blog-post' },
    imports: [DatePipe, RouterLink, BlogCommentsComponent],
    encapsulation: ViewEncapsulation.None,
    styleUrls: ['./blog-post.component.css'],
    templateUrl: './blog-post.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class BlogPostComponent implements OnDestroy {
    readonly article = input<PostArticle>();
    readonly preview = input(false);
    readonly post = computed(() => this.article()?.post);
    readonly translations = computed(() => this.article()?.translations ?? []);
    readonly readingTimeMinutes = computed(() => {
        const content = this.post()?.content;
        if (!content) return 0;
        const words = content.trim().split(/\s+/).filter(Boolean).length;
        return Math.max(1, Math.round(words / 220));
    });

    readonly markdownContent = viewChild<ElementRef<HTMLDivElement>>('markdownContent');

    private readonly markdown = new Marked();
    private readonly sanitizer = inject(DomSanitizer);
    private readonly renderer = inject(Renderer2);
    private readonly titleService = inject(Title);
    private readonly metaService = inject(Meta);
    private readonly router = inject(Router);
    private readonly document = inject(DOCUMENT);
    private readonly previousLang = this.document.documentElement.lang;
    private readonly dialog = inject(Dialog);
    private readonly clipboard = inject(Clipboard);
    private jsonLdScript?: HTMLScriptElement;
    private hreflangLinks: HTMLLinkElement[] = [];
    private removeContentClickListener?: () => void;

    constructor() {
        // Configure marked to use highlight.js for syntax highlighting
        this.markdown.use({
            renderer: {
                code(this, args: { code?: string; lang?: string; text?: string; raw?: string }): string | false {
                    const code = args.text || args.code || '';
                    const lang = args.lang || 'plaintext';
                    const validLanguage = lang && hljs.getLanguage(lang) ? lang : 'plaintext';
                    const highlighted = hljs.highlight(code, { language: validLanguage, ignoreIllegals: true }).value;
                    const label = validLanguage === 'plaintext' ? 'text' : validLanguage;
                    return `<div class="code-block"><div class="code-block-header"><span class="code-block-lang">${label}</span><button type="button" class="code-copy-btn">Copy</button></div><pre><code class="hljs language-${validLanguage}">${highlighted}</code></pre></div>`;
                },
                link(this, args: { href?: string | null; title?: string | null; tokens?: unknown[]; text?: string }): string {
                    const href = args.href || '#';
                    const text = args.tokens?.length
                        ? this.parser.parseInline(args.tokens as never)
                        : (args.text || href);
                    const titleAttr = args.title ? ` title="${args.title}"` : '';
                    if (href.startsWith('http://') || href.startsWith('https://')) {
                        return `<a href="${href}" target="_blank" rel="noopener noreferrer"${titleAttr}>${text}</a>`;
                    }
                    return `<a href="${href}"${titleAttr}>${text}</a>`;
                }
            }
        });

        effect(() => {
            const post = this.post();
            const element = this.markdownContent()?.nativeElement;

            if (post) {
                if (!this.preview()) {
                this.document.documentElement.lang = post.language || 'es';
                // --- SEO Meta Tag Updates ---
                const postTitle = post.seoTitle || post.title;
                this.titleService.setTitle(`${postTitle} | banegasn.dev`);

                const description = post.summary;
                const origin = this.getOrigin();
                const canonicalUrl = origin + this.router.url.split('?')[0].split('#')[0];
                const imageUrl = post.imageUrl
                    ? (post.imageUrl.startsWith('http://') || post.imageUrl.startsWith('https://')
                        ? post.imageUrl
                        : `${origin}${post.imageUrl.startsWith('/') ? '' : '/'}${post.imageUrl}`)
                    : `${origin}/images/default.jpg`;
                const publishedTime = this.toIsoDate(post.createdAt);
                const modifiedTime = this.toIsoDate(post.updatedAt || post.createdAt) || publishedTime;
                const keywords = post.keywords || post.tags?.join(', ');

                this.metaService.updateTag({ name: 'description', content: description });
                if (keywords) {
                    this.metaService.updateTag({ name: 'keywords', content: keywords });
                }
                this.metaService.updateTag({ property: 'og:title', content: postTitle });
                this.metaService.updateTag({ property: 'og:description', content: description });
                this.metaService.updateTag({ property: 'og:type', content: 'article' });
                this.metaService.updateTag({ property: 'og:url', content: canonicalUrl });
                this.metaService.updateTag({ property: 'og:image', content: imageUrl });
                this.metaService.updateTag({ property: 'og:site_name', content: 'banegasn.dev' });
                this.metaService.updateTag({ property: 'og:locale', content: post.language === 'en' ? 'en_US' : 'es_ES' });
                if (publishedTime) {
                    this.metaService.updateTag({ property: 'article:published_time', content: publishedTime });
                }
                if (modifiedTime) {
                    this.metaService.updateTag({ property: 'article:modified_time', content: modifiedTime });
                }
                this.metaService.updateTag({ property: 'article:author', content: post.author || 'banegasn' });
                this.metaService.updateTag({ property: 'article:section', content: 'Software Development' });

                this.metaService.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
                this.metaService.updateTag({ name: 'twitter:title', content: postTitle });
                this.metaService.updateTag({ name: 'twitter:description', content: description });
                this.metaService.updateTag({ name: 'twitter:image', content: imageUrl });

                this.setCanonicalUrl(canonicalUrl);
                this.setJsonLd(post, canonicalUrl, imageUrl, publishedTime, modifiedTime, keywords);

                // --- hreflang tags for translations ---
                this.setHreflangTags(post, this.translations(), origin);
                }

                // --- Markdown Rendering ---
                if (element) {
                    const htmlContent = this.markdown.parse(this.stripDuplicateTitle(post), { async: false });
                    this.renderer.setProperty(element, 'innerHTML', this.preview()
                        ? this.sanitizer.sanitize(SecurityContext.HTML, htmlContent) || ''
                        : htmlContent);
                    this.removeContentClickListener?.();
                    this.removeContentClickListener = this.renderer.listen(element, 'click', (event: MouseEvent) => this.onContentClick(event));
                }
            }
        });
    }

    onContentClick(event: MouseEvent): void {
        const target = event.target as HTMLElement | null;
        const button = target?.closest<HTMLButtonElement>('.code-copy-btn');
        if (!button) return;

        const code = button.closest('.code-block')?.querySelector('pre code')?.textContent ?? '';
        if (!code) return;

        if (this.clipboard.copy(code)) {
            button.textContent = 'Copied';
            button.dataset['copied'] = 'true';
            setTimeout(() => {
                button.textContent = 'Copy';
                delete button.dataset['copied'];
            }, 1800);
        }
    }

    sharePost(): void {
        if (this.preview()) return;
        const currentUrl = this.document.location.href;
        this.dialog.open<string>(ShareDialogComponent, {
            data: { shareUrl: currentUrl },
            width: '450px',
        });
    }

    private getOrigin(): string {
        const origin = this.document.location.origin;
        return origin && origin !== 'null' && origin.startsWith('https') ? origin : 'https://banegasn.dev';
    }

    private stripDuplicateTitle(post: Post): string {
        return post.content.replace(/^#\s+.+\s*/, '');
    }

    private toIsoDate(value: Date | string | undefined): string | undefined {
        if (!value) return undefined;

        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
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

    private setHreflangTags(post: Post, translations: PostSummary[], origin: string): void {
        this.hreflangLinks.forEach(link => this.renderer.removeChild(this.document.head, link));
        this.hreflangLinks = [];

        const currentLang = post.language || 'es';
        const allVersions: { lang: string; url: string }[] = [
            { lang: currentLang, url: origin + `/blog/${post.id}` },
            ...translations.map(t => ({ lang: t.language || 'es', url: origin + `/blog/${t.id}` }))
        ];

        for (const version of allVersions) {
            const link = this.renderer.createElement('link');
            this.renderer.setAttribute(link, 'rel', 'alternate');
            this.renderer.setAttribute(link, 'hreflang', version.lang);
            this.renderer.setAttribute(link, 'href', version.url);
            this.renderer.appendChild(this.document.head, link);
            this.hreflangLinks.push(link);
        }

        if (allVersions.length > 1) {
            const xDefault = this.renderer.createElement('link');
            this.renderer.setAttribute(xDefault, 'rel', 'alternate');
            this.renderer.setAttribute(xDefault, 'hreflang', 'x-default');
            this.renderer.setAttribute(xDefault, 'href', allVersions[0].url);
            this.renderer.appendChild(this.document.head, xDefault);
            this.hreflangLinks.push(xDefault);
        }
    }

    private setJsonLd(post: Post, canonicalUrl: string, imageUrl: string, publishedTime?: string, modifiedTime?: string, keywords?: string): void {
        if (!this.jsonLdScript) {
            this.jsonLdScript = this.renderer.createElement('script');
            this.renderer.setAttribute(this.jsonLdScript, 'type', 'application/ld+json');
            this.renderer.appendChild(this.document.head, this.jsonLdScript);
        }

        const jsonLd = {
            '@context': 'https://schema.org',
            '@type': 'BlogPosting',
            inLanguage: post.language,
            headline: post.title,
            description: post.summary,
            image: [imageUrl],
            datePublished: publishedTime,
            dateModified: modifiedTime,
            author: {
                '@type': 'Person',
                name: post.author || 'banegasn',
                url: this.getOrigin(),
                sameAs: [
                    'https://github.com/Banegasn',
                    'https://banegasn.dev'
                ]
            },
            publisher: {
                '@type': 'Person',
                name: 'banegasn',
                url: this.getOrigin(),
                sameAs: [
                    'https://github.com/Banegasn',
                    'https://banegasn.dev'
                ]
            },
            mainEntityOfPage: {
                '@type': 'WebPage',
                '@id': canonicalUrl
            },
            keywords
        };

        this.renderer.setProperty(this.jsonLdScript, 'textContent', JSON.stringify(jsonLd));
    }

    ngOnDestroy() {
        this.removeContentClickListener?.();
        if (this.preview()) return;
        this.document.documentElement.lang = this.previousLang;
        // Remove all meta tags when component is destroyed
        this.metaService.removeTag('name="description"');
        this.metaService.removeTag('name="keywords"');
        this.metaService.removeTag('property="og:title"');
        this.metaService.removeTag('property="og:description"');
        this.metaService.removeTag('property="og:type"');
        this.metaService.removeTag('property="og:site_name"');
        this.metaService.removeTag('property="og:locale"');
        this.metaService.removeTag('property="og:url"');
        this.metaService.removeTag('property="og:image"');
        this.metaService.removeTag('property="article:published_time"');
        this.metaService.removeTag('property="article:modified_time"');
        this.metaService.removeTag('property="article:author"');
        this.metaService.removeTag('property="article:section"');
        this.metaService.removeTag('name="twitter:card"');
        this.metaService.removeTag('name="twitter:title"');
        this.metaService.removeTag('name="twitter:description"');
        this.metaService.removeTag('name="twitter:image"');
        if (this.jsonLdScript) {
            this.renderer.removeChild(this.document.head, this.jsonLdScript);
            this.jsonLdScript = undefined;
        }
        this.hreflangLinks.forEach(link => this.renderer.removeChild(this.document.head, link));
        this.hreflangLinks = [];
        this.titleService.setTitle('banegasn.dev');
    }
} 
