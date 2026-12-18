import { provideHttpClient, withFetch } from '@angular/common/http';
import { ApplicationConfig, provideZonelessChangeDetection } from '@angular/core';
import { provideClientHydration, withIncrementalHydration } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling, withNavigationErrorHandler } from '@angular/router';
import { routes } from './app.routes';

const CHUNK_RELOAD_KEY = 'chunk-reload-ts';
const CHUNK_ERROR_RE = /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|error loading dynamically imported module/i;

export const appConfig: ApplicationConfig = {
    providers: [
        provideZonelessChangeDetection(),
        provideRouter(routes,
            withComponentInputBinding(),
            withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
            withNavigationErrorHandler((navigationError) => {
                if (typeof window === 'undefined') {
                    return;
                }
                const message = String(
                    (navigationError.error as { message?: string } | undefined)?.message ?? navigationError.error ?? '',
                );
                if (!CHUNK_ERROR_RE.test(message)) {
                    return;
                }
                const now = Date.now();
                const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
                if (now - lastReload < 10_000) {
                    return;
                }
                window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
                window.location.assign(navigationError.url || window.location.href);
            }),
        ),
        provideHttpClient(withFetch()),
        provideClientHydration(withIncrementalHydration())
    ]
};