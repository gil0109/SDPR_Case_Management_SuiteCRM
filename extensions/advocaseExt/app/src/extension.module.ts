import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {provideHttpClient, withInterceptorsFromDi} from '@angular/common/http';

@NgModule({ declarations: [], imports: [CommonModule], providers: [provideHttpClient(withInterceptorsFromDi())] })
export class ExtensionModule {
    constructor() {
        this.installAdvocaseLogo();
        this.installAdvocaseFavicon();
        this.installHideRedundantMore();
    }

    init(): void {
        this.installAdvocaseLogo();
        this.installAdvocaseFavicon();
        this.installHideRedundantMore();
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

    // Hide the navbar "More" dropdown when it contains nothing useful.
    //
    // Stock behaviour (8.10.4 NavbarAbstract.buildTabMenu): Home always
    // goes into the More list, and so does the module you are currently
    // on (it is also rendered as the active top-nav item). The More
    // <ul class="nav-collapsed-items"> renders whenever that list is
    // non-empty, so with the Advocase nav (Home + 5 modules, all
    // visible at Large/XLarge tab limits) More shows up containing only
    // "Home" -- already covered by the home icon -- or Home + a
    // duplicate of the current module.
    //
    // Why not remove Home from the seeded system tabs instead? That
    // fixes the home page only (current module still lands in More on
    // every module page) and drops Home from the mobile sidebar, which
    // is built from the same tab list. Why not CSS in bcgovTheme? It
    // would also hide genuine overflow in the BC Gov layer. This lives
    // in advocaseExt only, and only hides More when every item in it
    // is Home or already visible as a top-nav item -- at narrower
    // widths, where real modules overflow into More, it stays visible.
    //
    // Comparison is by link href, not label: labels can be truncated
    // or translated. Observer watches childList only (Angular
    // re-renders the navbar on navigation/resize); our own style
    // change is an attribute mutation, so no feedback loop. If stock
    // markup changes on upgrade, selector simply matches nothing and
    // More reappears -- cosmetic fallback, nothing breaks.
    private static hideMoreInstalled = false;

    private installHideRedundantMore(): void {
        if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
            return;
        }
        // constructor() and init() both call this; install once.
        if (ExtensionModule.hideMoreInstalled) {
            return;
        }
        ExtensionModule.hideMoreInstalled = true;

        const evaluate = (): void => {
            const visibleHrefs = new Set<string>();
            document
                .querySelectorAll<HTMLAnchorElement>('.navbar a.top-nav-link[href]')
                .forEach((a) => visibleHrefs.add(a.getAttribute('href') ?? ''));

            document
                .querySelectorAll<HTMLElement>('ul.nav-collapsed-items')
                .forEach((more) => {
                    const items = more.querySelectorAll<HTMLAnchorElement>('.more-menu .nav-item a[href]');
                    if (items.length === 0) {
                        return;
                    }
                    const redundant = Array.from(items).every((a) => {
                        const href = a.getAttribute('href') ?? '';
                        const isHome = /(^|\/)#\/home(\?|$)/.test(href) || href.endsWith('#/home');
                        return isHome || visibleHrefs.has(href);
                    });
                    const display = redundant ? 'none' : '';
                    if (more.style.display !== display) {
                        more.style.display = display;
                    }
                });
        };

        evaluate();
        // Throttle to one evaluation per frame; navbar re-renders can
        // arrive as many small mutations.
        let scheduled = false;
        const observer = new MutationObserver(() => {
            if (scheduled) {
                return;
            }
            scheduled = true;
            requestAnimationFrame(() => {
                scheduled = false;
                evaluate();
            });
        });
        observer.observe(document.body, {childList: true, subtree: true});
    }
}
