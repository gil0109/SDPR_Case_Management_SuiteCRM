import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {provideHttpClient, withInterceptorsFromDi} from '@angular/common/http';

@NgModule({ declarations: [], imports: [CommonModule], providers: [provideHttpClient(withInterceptorsFromDi())] })
export class ExtensionModule {
    constructor() {
        this.loadThemeStyles();
    }

    init(): void {
        this.loadThemeStyles();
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
}
