import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';

type ColorScheme = 'light' | 'dark';

const STORAGE_KEY = 'color-scheme';

/**
 * Two-state color scheme controller following modern web color-scheme guidelines:
 * - Default follows OS preference (<meta name="color-scheme" content="light dark">).
 * - Toggling switches to the opposite of the currently rendered scheme.
 * - Reverting back to the OS preference removes the localStorage override.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
    private readonly document = inject(DOCUMENT);
    private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

    readonly activeScheme = signal<ColorScheme>('light');

    constructor() {
        if (!this.isBrowser) return;

        this.syncFromEnvironment();

        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        mediaQuery.addEventListener('change', () => this.syncFromEnvironment());

        window.addEventListener('storage', (event) => {
            if (event.key === STORAGE_KEY) {
                this.applyStoredScheme(this.readStorage());
            }
        });
    }

    toggle(): void {
        if (!this.isBrowser) return;

        const systemScheme = this.getSystemScheme();
        const currentScheme = this.activeScheme();
        const targetScheme: ColorScheme = currentScheme === 'dark' ? 'light' : 'dark';

        if (targetScheme === systemScheme) {
            this.removeStorage();
            this.setMetaContent('light dark');
        } else {
            this.writeStorage(targetScheme);
            this.setMetaContent(targetScheme);
        }

        this.activeScheme.set(targetScheme);
    }

    private syncFromEnvironment(): void {
        const stored = this.readStorage();
        this.applyStoredScheme(stored);
    }

    private applyStoredScheme(stored: ColorScheme | null): void {
        if (stored) {
            this.setMetaContent(stored);
            this.activeScheme.set(stored);
        } else {
            this.setMetaContent('light dark');
            this.activeScheme.set(this.getSystemScheme());
        }
    }

    private getSystemScheme(): ColorScheme {
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    private setMetaContent(value: 'light dark' | ColorScheme): void {
        let meta = this.document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
        if (!meta) {
            meta = this.document.createElement('meta');
            meta.name = 'color-scheme';
            this.document.head.appendChild(meta);
        }
        meta.content = value;
    }

    private readStorage(): ColorScheme | null {
        try {
            const value = localStorage.getItem(STORAGE_KEY);
            return value === 'light' || value === 'dark' ? value : null;
        } catch {
            return null;
        }
    }

    private writeStorage(value: ColorScheme): void {
        try {
            localStorage.setItem(STORAGE_KEY, value);
        } catch {
            // Storage may be blocked; in-memory theme still applies.
        }
    }

    private removeStorage(): void {
        try {
            localStorage.removeItem(STORAGE_KEY);
        } catch {
            // Ignore storage restrictions.
        }
    }
}
