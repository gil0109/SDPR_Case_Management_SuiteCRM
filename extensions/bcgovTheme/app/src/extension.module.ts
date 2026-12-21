import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {provideHttpClient, withInterceptorsFromDi} from '@angular/common/http';

@NgModule({ declarations: [], imports: [CommonModule], providers: [provideHttpClient(withInterceptorsFromDi())] })
export class ExtensionModule {
    constructor() {
        this.loadThemeStyles();
        this.installHeaderLogo();
        this.installFavicon();
    }

    init(): void {
        this.loadThemeStyles();
        this.installHeaderLogo();
        this.installFavicon();
    }

    // SuiteCRM shell loads only remoteEntry.js (the JS module), never the
    // extension index.html, so Angular "styles" (styles.*.css) are never
    // injected into the shell page. Ship theme CSS as a plain asset with a
    // stable name and add the <link> ourselves when the module loads.
    private loadThemeStyles(): void {
        if (typeof document === 'undefined') {
            return;
        }
        const id = 'bcgov-theme';
        if (document.getElementById(id)) {
            return;
        }
        const link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href = new URL('extensions/bcgovTheme/assets/bcgov-theme.css', document.baseURI).href;
        document.head.appendChild(link);
        console.info('[bcgovTheme] BC Gov theme stylesheet requested:', link.href);
    }

    // Header logo: stock logged-in navbar has a home icon only, no logo
    // element. Inject the BC Gov logo (assets/bcgov-logo.png -- official
    // Government of BC logo file, supplied by the team; NOT the Advocase
    // company_logo.png that used to sit in this extension).
    //
    // Layering: suitecrm-bcgov shows this logo. suitecrm-advocase adds
    // advocaseExt on top, whose module swaps this img's src to the Advocase
    // logo. That swap is JS on purpose: extension config import order is a
    // glob (extensions/*/config/services/**/*.yaml in config/services.yaml),
    // alphabetical in practice, so bcgovTheme config would load after
    // advocaseExt and win any parameter fight. JS swap has no such race --
    // advocaseExt's observer just re-points the src whenever it appears.
    //
    // Login page logo (scrm-logo-ui / company_logo) is handled by
    // config/services/themes/image_paths.yaml + assets/company_logo.png,
    // which must be a copy of the same BC Gov logo (ThemeImageService maps
    // by filename, so the login logo has to be named company_logo.*).
    private installHeaderLogo(): void {
        if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
            return;
        }
        const logoUrl = new URL('extensions/bcgovTheme/assets/bcgov-logo.png', document.baseURI).href;

        const insert = (): void => {
            if (document.querySelector('img.bcgov-header-logo')) {
                return;
            }
            const homeLink = document.querySelector('.top-panel .home-nav-link');
            if (!homeLink || !homeLink.parentElement) {
                return;
            }
            const img = document.createElement('img');
            img.className = 'bcgov-header-logo';
            img.src = logoUrl;
            img.alt = 'Government of British Columbia';
            // Until the official bcgov-logo.png is dropped into assets/,
            // hide instead of showing a broken-image icon.
            img.onerror = () => {
                console.warn('[bcgovTheme] bcgov-logo.png missing from extension assets; header logo hidden');
                img.remove();
            };
            homeLink.parentElement.insertBefore(img, homeLink);
            console.info('[bcgovTheme] BC Gov header logo inserted:', logoUrl);
        };

        insert();
        const observer = new MutationObserver(() => insert());
        observer.observe(document.body, {childList: true, subtree: true});
    }

    // Browser tab favicon: shell index.html hardcodes stock
    // dist/themes/suite8/images/favicon.ico; extension index.html/favicon.ico
    // are never loaded by the shell. Re-point link[rel=icon] ourselves.
    // Asset: assets/bcgov-favicon.ico (official gov.bc.ca favicon).
    // Advocase layer swaps href to its own logo (see advocaseExt module).
    private installFavicon(): void {
        if (typeof document === 'undefined') {
            return;
        }
        const href = new URL('extensions/bcgovTheme/assets/bcgov-favicon.ico', document.baseURI).href;
        let link = document.querySelector<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]');
        if (!link) {
            link = document.createElement('link');
            link.rel = 'icon';
            document.head.appendChild(link);
        }
        if (link.href !== href) {
            link.type = 'image/x-icon';
            link.href = href;
            console.info('[bcgovTheme] BC Gov favicon applied:', href);
        }
    }
}
