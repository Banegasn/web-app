import { Clipboard } from '@angular/cdk/clipboard';
import { DIALOG_DATA, DialogModule, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

interface ShareDialogData {
    shareUrl: string;
}

@Component({
    selector: 'app-share-dialog',
    imports: [DialogModule],
    template: `
        <div class="share-modal ds-surface">
            <div class="modal-head">
                <h2 class="modal-title">Share article</h2>
                <button type="button" class="close-btn" (click)="close()" aria-label="Close share dialog">
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                </button>
            </div>

            <p class="modal-label">Share via</p>
            <div class="social-grid">
                <button type="button" (click)="share('twitter')" aria-label="Share on X" class="social-btn">
                    <svg class="w-5 h-5" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M12.6.75h2.454l-5.36 6.142L16 15.25h-4.937l-3.867-5.07-4.425 5.07H.316l5.733-6.57L0 .75h5.063l3.495 4.633L12.601.75Zm-.86 13.028h1.36L4.323 2.145H2.865z"/>
                    </svg>
                    <span>X</span>
                </button>
                <button type="button" (click)="share('linkedin')" aria-label="Share on LinkedIn" class="social-btn">
                    <svg class="w-5 h-5" fill="currentColor" viewBox="2 2 20 20" aria-hidden="true">
                        <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.32 1.3v-1.11h-3.1v8.37h3.1v-4.67c0-.9.6-1.63 1.65-1.63s1.65.73 1.65 1.63v4.67zM6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68zm1.56 9.94v-8.37H5.32v8.37z"/>
                    </svg>
                    <span>LinkedIn</span>
                </button>
                <button type="button" (click)="share('whatsapp')" aria-label="Share on WhatsApp" class="social-btn">
                    <svg class="w-5 h-5" fill="currentColor" viewBox="4 4 24 24" aria-hidden="true">
                        <path d="M19.11 17.205c-.372 0-1.088 1.39-1.518 1.39a.63.63 0 0 1-.315-.1c-.802-.402-1.504-.817-2.163-1.447-.545-.516-1.146-1.29-1.46-1.963a.426.426 0 0 1-.073-.215c0-.33.99-.945.99-1.49 0-.143-.73-2.09-.832-2.335-.143-.372-.214-.487-.6-.487-.187 0-.36-.043-.53-.043-.302 0-.53.115-.746.315-.688.645-1.032 1.318-1.06 2.264v.114c-.015.99.472 1.977 1.017 2.78 1.23 1.82 2.506 3.41 4.554 4.34.616.287 2.035.888 2.722.888.817 0 2.15-.515 2.478-1.318.13-.33.244-.73.244-1.088 0-.058 0-.144-.03-.215-.1-.172-2.434-1.39-2.678-1.39zm-2.908 7.593c-1.747 0-3.48-.53-4.942-1.49L7.793 24.41l1.132-3.337a8.955 8.955 0 0 1-1.72-5.272c0-4.955 4.04-8.995 8.997-8.995S25.2 10.845 25.2 15.8c0 4.958-4.04 8.998-8.998 8.998zm0-19.798c-5.96 0-10.8 4.842-10.8 10.8 0 1.964.53 3.898 1.546 5.574L5 27.176l5.974-1.92a10.807 10.807 0 0 0 16.03-9.455c0-5.958-4.842-10.8-10.802-10.8z"/>
                    </svg>
                    <span>WhatsApp</span>
                </button>
                <button type="button" (click)="share('facebook')" aria-label="Share on Facebook" class="social-btn">
                    <svg class="w-5 h-5" fill="currentColor" viewBox="2 2 20 20" aria-hidden="true">
                        <path d="M12 2.04C6.5 2.04 2 6.53 2 12.06C2 17.06 5.67 21.21 10.44 21.96V14.96H7.9V12.06H10.44V9.81C10.44 7.31 11.93 5.96 14.22 5.96C15.31 5.96 16.45 6.15 16.45 6.15V8.62H15.19C13.95 8.62 13.56 9.39 13.56 10.18V12.06H16.34L15.89 14.96H13.56V21.96C18.34 21.21 22 17.06 22 12.06C22 6.53 17.5 2.04 12 2.04Z"/>
                    </svg>
                    <span>Facebook</span>
                </button>
            </div>

            <label for="share-url-input" class="modal-label">Or copy link</label>
            <div class="copy-row">
                <input
                    id="share-url-input"
                    type="text"
                    readonly
                    [value]="data.shareUrl"
                    class="ds-input copy-input"
                />
                <button
                    type="button"
                    (click)="copy()"
                    class="ds-btn ds-btn--sm"
                    [class.ds-btn--primary]="status() === 'Copy link'"
                    [class.is-copied]="status() === 'Copied!'"
                    [disabled]="status() !== 'Copy link'"
                >
                    {{ status() }}
                </button>
            </div>
        </div>
    `,
    styles: [`
        :host {
            display: block;
            margin: 1rem;
        }

        .share-modal {
            padding: 1.5rem;
            box-shadow: var(--shadow-lg);
            max-inline-size: 27rem;
            margin-inline: auto;
        }

        .modal-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding-block-end: 1rem;
            margin-block-end: 1.25rem;
            border-block-end: 1px solid var(--border-subtle);
        }

        .modal-title {
            font-family: var(--font-display);
            font-size: 1.15rem;
            font-weight: 700;
            color: var(--text-primary);
            margin: 0;
        }

        .close-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            inline-size: 2rem;
            block-size: 2rem;
            border-radius: var(--radius-sm);
            border: 0;
            background: transparent;
            color: var(--text-muted);
            cursor: pointer;
            transition: background-color var(--duration-fast), color var(--duration-fast);
        }

        .close-btn:hover {
            background: var(--bg-subtle);
            color: var(--text-primary);
        }

        .modal-label {
            display: block;
            font-size: 0.78rem;
            font-weight: 600;
            color: var(--text-muted);
            margin: 0 0 0.65rem;
        }

        .social-grid {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 0.5rem;
            margin-block-end: 1.35rem;
        }

        .social-btn {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 0.4rem;
            padding: 0.75rem 0.5rem;
            border-radius: var(--radius-md);
            border: 1px solid var(--border-subtle);
            background: var(--bg-subtle);
            color: var(--text-secondary);
            font-size: 0.72rem;
            font-weight: 500;
            cursor: pointer;
            transition:
                color var(--duration-fast),
                border-color var(--duration-fast),
                background-color var(--duration-fast);
        }

        .social-btn:hover {
            color: var(--accent-primary);
            border-color: var(--accent-soft-border);
            background: var(--accent-soft);
        }

        .copy-row {
            display: flex;
            gap: 0.5rem;
        }

        .copy-input {
            min-inline-size: 0;
            flex: 1;
            font-family: var(--font-mono);
            font-size: 0.78rem;
            padding-block: 0.5rem;
            background: var(--bg-subtle);
            color: var(--text-secondary);
        }

        .is-copied {
            background: var(--status-success-fg);
            color: #ffffff;
        }
    `],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShareDialogComponent {
    readonly data: ShareDialogData = inject(DIALOG_DATA);
    private readonly dialogRef = inject(DialogRef<string>);
    private readonly clipboard = inject(Clipboard);

    readonly status = signal('Copy link');

    copy(): void {
        if (this.status() !== 'Copy link') return;
        const success = this.clipboard.copy(this.data.shareUrl);
        this.status.set(success ? 'Copied!' : 'Failed!');
        setTimeout(() => this.status.set('Copy link'), 2000);
    }

    share(platform: 'facebook' | 'twitter' | 'linkedin' | 'whatsapp'): void {
        const message = 'Check out this article!';
        const encodedUrl = encodeURIComponent(this.data.shareUrl);
        const text = encodeURIComponent(message);
        let url = '';

        switch (platform) {
            case 'facebook':
                url = `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
                break;
            case 'twitter':
                url = `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${text}`;
                break;
            case 'linkedin':
                url = `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
                break;
            case 'whatsapp':
                url = `https://wa.me/?text=${encodeURIComponent(message + ' ' + this.data.shareUrl)}`;
                break;
        }

        if (url) {
            window.open(url, '_blank', 'noopener,noreferrer,width=600,height=450');
        }
    }

    close(): void {
        this.dialogRef.close();
    }
}
