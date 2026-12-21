import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {provideHttpClient, withInterceptorsFromDi} from '@angular/common/http';

@NgModule({ declarations: [], imports: [CommonModule], providers: [provideHttpClient(withInterceptorsFromDi())] })
export class ExtensionModule {
    constructor() {
        this.installAdvocaseLogo();
        this.installAdvocaseFavicon();
    }

    init(): void {
        this.installAdvocaseLogo();
        this.installAdvocaseFavicon();
    }

    // Advocase layer sits on top of bcgovTheme: same BC Gov theme, but the
    // Advocase logo instead of the BC Gov logo.
    //
    // Why JS swap and not config: extension config is imported by glob
    // (extensions/*/config/services/**/*.yaml in stock config/services.yaml),
    // alphabetical in practice -- advocaseExt loads BEFORE bcgovTheme, so a
    // themes.image_paths override here would be overwritten by bcgovTheme's.
    // Frontend extension load order is likewise not a documented guarantee.
    // A MutationObserver that re-points the logo src whenever it (re)appears
    // is order-independent: whichever module runs first, final src is ours.
    // Observer watches childList only, and we check src before setting, so
    // no feedback loop.
    //
    // Covers both logos:
    //  - header: img.bcgov-header-logo injected by bcgovTheme
    //  - login:  img.image-company_logo rendered by scrm-logo-ui
    // Asset: app/src/assets/advocase-logo.png (the current Advocase sun
    // logo, formerly company_logo.png in bcgovTheme).
    private installAdvocaseLogo(): void {
        if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
            return;
        }
        const logoUrl = new URL('extensions/advocaseExt/assets/advocase-logo.png', document.baseURI).href;

        const swap = (): void => {
            document
                .querySelectorAll<HTMLImageElement>('img.bcgov-header-logo, img.image-company_logo')
                .forEach((img) => {
                    if (img.src !== logoUrl) {
                        img.src = logoUrl;
                        img.alt = 'Advocase';
                        console.info('[advocaseExt] Advocase logo applied:', logoUrl);
                    }
                });
        };

        swap();
        const observer = new MutationObserver(() => swap());
        observer.observe(document.body, {childList: true, subtree: true});
    }

    // Browser tab favicon: bcgovTheme points link[rel=icon] at BC Gov
    // favicon; Advocase layer swaps it to the Advocase logo (square PNG
    // works as favicon). Observer on head in case bcgovTheme runs after us
    // or shell re-renders head links; src check prevents loops.
    private installAdvocaseFavicon(): void {
        if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
            return;
        }
        const href = new URL('extensions/advocaseExt/assets/advocase-logo.png', document.baseURI).href;
        const swap = (): void => {
            let link = document.querySelector<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]');
            if (!link) {
                link = document.createElement('link');
                link.rel = 'icon';
                document.head.appendChild(link);
            }
            if (link.href !== href) {
                link.type = 'image/png';
                link.href = href;
                console.info('[advocaseExt] Advocase favicon applied:', href);
            }
        };
        swap();
        const observer = new MutationObserver(() => swap());
        observer.observe(document.head, {childList: true, subtree: true, attributes: true, attributeFilter: ['href']});
    }
}
