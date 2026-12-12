import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { FooterComponent } from './components/footer/footer.component';
import { NavbarComponent } from './navbar/navbar.component';

@Component({
    selector: 'app-root',
    standalone: true,
    imports: [RouterOutlet, NavbarComponent, FooterComponent],
    template: `
        @if (!isAdmin()) {
            <a href="#main-content" class="skip-link">Skip to main content</a>
            <div class="min-h-dvh flex flex-col">
                <app-navbar />
                <div id="main-content" class="flex-1 flex flex-col">
                    <router-outlet />
                </div>
                <app-footer />
            </div>
        } @else {
            <router-outlet />
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
    private readonly router = inject(Router);
    readonly isAdmin = toSignal(
        this.router.events.pipe(
            filter((event) => event instanceof NavigationEnd),
            map(() => this.router.url.startsWith('/admin')),
            startWith(this.router.url.startsWith('/admin')),
        ),
        { initialValue: this.router.url.startsWith('/admin') },
    );
}
