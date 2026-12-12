import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
    selector: 'app-brand-mark',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <svg
            [attr.width]="size()"
            [attr.height]="size()"
            viewBox="0 0 32 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            class="brand-svg">
            <!-- Architectural geometric 'b' stem -->
            <rect x="4.5" y="4" width="4.6" height="23" rx="2.3" fill="currentColor" />
            <!-- Sculpted geometric bowl -->
            <path
                fill-rule="evenodd"
                clip-rule="evenodd"
                d="M15.4 11.4C11.15 11.4 7.7 14.85 7.7 19.1C7.7 23.35 11.15 26.8 15.4 26.8C19.65 26.8 23.1 23.35 23.1 19.1C23.1 14.85 19.65 11.4 15.4 11.4ZM15.4 15.5C13.41 15.5 11.8 17.11 11.8 19.1C11.8 21.09 13.41 22.7 15.4 22.7C17.39 22.7 19 21.09 19 19.1C19 17.11 17.39 15.5 15.4 15.5Z"
                fill="currentColor" />
            <!-- Signature .dev precision node -->
            <circle cx="26.2" cy="24.3" r="2.6" fill="var(--brand-dot, var(--accent-primary, #2553eb))" />
        </svg>
    `,
    styles: `
        :host {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }
        .brand-svg {
            display: block;
        }
    `,
})
export class BrandMarkComponent {
    readonly size = input<number>(26);
}
