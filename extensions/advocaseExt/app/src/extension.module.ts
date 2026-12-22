import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {provideHttpClient, withInterceptorsFromDi} from '@angular/common/http';

@NgModule({ declarations: [], imports: [CommonModule], providers: [provideHttpClient(withInterceptorsFromDi())] })
export class ExtensionModule {
    constructor() {
        this.installAdvocaseLogo();
        this.installAdvocaseFavicon();
        this.installHideRedundantMore();
        this.installCreateLabel();
        this.installNoDropdownIcons();
        this.installAdvocaseNavbarParity();
        this.installNotificationsParity();
        this.installAdvocaseListProdLook();
        this.installAdvocaseFilterProdLook();
        this.installAdvocaseDashboardFinal();
        this.installAdvocaseAllFixV2();
        this.installAdvocaseReportsLinksFix(); // advocase-reports-links-fix advocase-reports-hash-route-v4 advocase-reports-route-v3 // advocase-all-fix-v2
        this.installAdvocaseOldUxParity();
        this.installAdvocaseBreadcrumbPagination();
        this.installAdvocaseCasesFilterCompact();
        this.installAdvocaseRecordLabels();
        this.installAdvocaseCallsSubpanels();
        this.installAdvocaseFinalParity();
    }

    init(): void {
        this.installAdvocaseLogo();
        this.installAdvocaseFavicon();
        this.installHideRedundantMore();
        this.installCreateLabel();
        this.installNoDropdownIcons();
        this.installAdvocaseNavbarParity();
        this.installNotificationsParity();
        this.installAdvocaseListProdLook();
    this.installAdvocaseOldUxParity();
    this.installAdvocaseBreadcrumbPagination();
    this.installAdvocaseCasesFilterCompact();
    this.installAdvocaseRecordLabels();
    this.installAdvocaseCallsSubpanels();
    this.installAdvocaseFinalParity();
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
            // Compare by module segment, not exact href: current-module
            // top link and its More duplicate can carry different query
            // params (return_module etc.), which made exact-href matching
            // fail on module pages and More reappear (2026-12-20).
            // Canonical module name: stock routes and navigation
            // metadata disagree for some modules (Knowledge Base tab
            // href #/knowledge-base vs its More duplicate
            // #/aok-knowledge-base, Reports vs aor-reports), which
            // made More reappear on those pages (2026-12-20).
            const canonical = (mod: string): string => {
                const aliases: Record<string, string> = {
                    'aok-knowledge-base': 'knowledge-base',
                    'knowledgebase': 'knowledge-base',
                    'aor-reports': 'reports',
                    'meetings': 'communications'
                };
                const stripped = mod.replace(/_/g, '-').replace(/^(aok|aor|aos|am|fp)-/, '');
                return aliases[mod] ?? aliases[stripped] ?? stripped;
            };
            const moduleOf = (href: string): string => {
                const m = href.match(/#\/([^/?#]+)/);
                return m ? canonical(m[1].toLowerCase()) : '';
            };
            const visibleModules = new Set<string>();
            const visibleLabels = new Set<string>();
            document
                .querySelectorAll<HTMLAnchorElement>('.navbar a.top-nav-link[href]')
                .forEach((a) => {
                    visibleModules.add(moduleOf(a.getAttribute('href') ?? ''));
                    visibleLabels.add((a.textContent ?? '').trim().toLowerCase().replace(/\s+/g, ' '));
                });
            // Current module is always rendered as the active tab, so
            // its More duplicate is redundant whatever its href form.
            visibleModules.add(moduleOf(window.location.hash));

            document
                .querySelectorAll<HTMLElement>('ul.nav-collapsed-items')
                .forEach((more) => {
                    const items = more.querySelectorAll<HTMLAnchorElement>('.more-menu .nav-item a[href]');
                    if (items.length === 0) {
                        return;
                    }
                    const redundant = Array.from(items).every((a) => {
                        const href = a.getAttribute('href') ?? '';
                        const mod = moduleOf(href);
                        const label = (a.textContent ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
                        return mod === 'home' || visibleModules.has(mod) || visibleLabels.has(label);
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

    // Prod parity: labelled "Create" button vs stock 8.10.4 "+" Quick
    // Actions. Advocase layer only -- BC Gov layer keeps stock "+"
    // (hence JS here, not bcgovTheme CSS, which is shared).
    //
    // Stock markup (base-navbar.component.html, verified vs the
    // 8.6-era overlay the prod "Create" was built from, same classes):
    //   div.action-new.action-dropdown[ngbDropdown]
    //     > ul.navbar-nav > li.global-link-item
    //       > a.action-link.primary-global-link[ngbDropdownToggle]
    //           (prod overlay added .custom-create + <div>Create</div>
    //            + caret svg; stock renders a "+" scrm-image icon)
    //       > ul.dropdown-menu (quick-action items)
    // We only append a text span inside the toggle anchor and set
    // aria-label/title. The ngbDropdownToggle handler, menu items and
    // routing are untouched; the "+" icon is hidden by
    // installNoDropdownIcons() below (prod is text-only "Create",
    // and the plus rendered misaligned under the label). Inline
    // styles, not a stylesheet: no bcgovTheme change, nothing leaks
    // into the BC Gov layer, and the span inherits BC Sans from body.
    // Idempotent (class check) so the observer cannot loop; Angular
    // re-rendering the navbar drops the span and the observer re-adds
    // it. If stock markup changes on upgrade, selector matches
    // nothing and stock "+" returns -- cosmetic fallback only.
    // Width: ~55px. Navbar already nowrap (bcgovTheme v3) and
    // redundant More is hidden above, so no wrap expected at
    // Large/XLarge tab limits; verify at Large after applying.
    private static createLabelInstalled = false;

    private installCreateLabel(): void {
        if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
            return;
        }
        if (ExtensionModule.createLabelInstalled) {
            return;
        }
        ExtensionModule.createLabelInstalled = true;

        const apply = (): void => {
            document
                .querySelectorAll<HTMLAnchorElement>('.top-panel .action-new a.action-link.primary-global-link')
                .forEach((a) => {
                    if (a.querySelector('.advocase-create-label')) {
                        return;
                    }
                    // Already labelled (e.g. future stock adds text): leave it.
                    if ((a.textContent ?? '').trim().length > 0) {
                        return;
                    }
                    const span = document.createElement('span');
                    span.className = 'advocase-create-label';
                    span.textContent = 'Create';
                    span.style.cssText =
                        'color:inherit;font-weight:600;white-space:nowrap;vertical-align:middle;';
                    a.appendChild(span);
                    const caret = document.createElement('span');
                    caret.className = 'advocase-create-caret';
                    caret.textContent = '\u25BE';
                    caret.setAttribute('aria-hidden', 'true');
                    a.appendChild(caret);
                    a.setAttribute('aria-label', 'Create');
                    a.setAttribute('title', 'Create');
                    a.style.display = 'inline-flex';
                    a.style.alignItems = 'center';
                });
        };

        apply();
        let scheduled = false;
        const observer = new MutationObserver(() => {
            if (scheduled) {
                return;
            }
            scheduled = true;
            requestAnimationFrame(() => {
                scheduled = false;
                apply();
            });
        });
        observer.observe(document.body, {childList: true, subtree: true});
    }

    // Prod parity: no icons in module dropdowns, text-only "Create".
    // Advocase layer only -- BC Gov layer keeps stock icons (hence a
    // style injected by advocaseExt, not bcgovTheme CSS, which is
    // shared by both layers).
    //
    // Stock markup (8.10.4, verified in upstream source):
    //  - module dropdown item: div.dropdown-menu.submenu >
    //    div.nav-item > scrm-menu-item-link > a.sub-nav-link
    //    containing <scrm-image> icon + label text
    //    (base-menu-item / base-menu-item-link templates)
    //  - Create toggle: div.action-new > a.primary-global-link >
    //    <scrm-image class="action-btn-icon" image="plus">, to which
    //    installCreateLabel() appends the "Create" span. The plus
    //    icon is block-ish, so it rendered below/offset from the
    //    label (Karim screenshot 2026-12-20); prod shows text only.
    // Hiding both icon elements leaves clean text menus like prod.
    // Top-nav carets, home/search/alert/user icons are NOT touched:
    // selectors are scoped to submenu dropdown links and the
    // action-new toggle only.
    // Idempotent (style id check); no observer needed, CSS applies
    // to Angular re-renders automatically. If stock markup changes
    // on upgrade, icons simply return -- cosmetic fallback only.
    private installNoDropdownIcons(): void {
        if (typeof document === 'undefined') {
            return;
        }
        if (document.getElementById('advocase-no-dropdown-icons')) {
            return;
        }
        const style = document.createElement('style');
        style.id = 'advocase-no-dropdown-icons';
        style.textContent = [
            '.top-panel .dropdown-menu.submenu a.sub-nav-link scrm-image{display:none!important;}',
            '.top-panel .action-new a.primary-global-link scrm-image.action-btn-icon{display:none!important;}',
            '.top-panel .action-new a.primary-global-link{display:inline-flex!important;align-items:center;}'
        ].join('\n');
        document.head.appendChild(style);
    }

    // Prod parity navbar shape (2026-12-20): Home as a text tab, stable
    // module order, Create as a white dropdown button. Advocase only.
    //
    // Stock 8.10.4 behaviour (navbar.abstract.ts buildTabMenu +
    // base-navbar.component.html, verified in upstream source):
    //  - Home is an icon-only link (scrm-home-menu-item), never a tab;
    //    'home' always goes into the More list.
    //  - The current module is removed from the tab list, put in More,
    //    and rendered separately FIRST (navbar.current, index 1) -- so
    //    on Contacts the order becomes Contacts/Cases/Communications/
    //    Reports/Knowledge Base, unlike prod's fixed order.
    // Prod shows: Home (text) Cases Communications Contacts Reports
    // Knowledge Base, then a white bordered "Create \u25BE" button.
    // We get there cosmetically, no core/template change:
    //  - hide the home icon, inject "Home" text into the home link;
    //  - reorder the rendered top-nav <li>s to the prod order by label
    //    (unknown modules keep relative order after the known five);
    //  - style the Create toggle as a light bordered dropdown button
    //    (caret added in installCreateLabel).
    // Reorder only moves nodes when order actually differs, so the
    // MutationObserver does not loop. Narrow widths: real overflow
    // still lands in More and installHideRedundantMore leaves it
    // visible. BC Gov layer untouched (advocaseExt-injected style).
    // Upgrade risk cosmetic: markup change = stock navbar returns;
    // check-upgrade.sh verifies the selectors still exist in stock.
    private static navbarParityInstalled = false;

    private installAdvocaseNavbarParity(): void {
        if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
            return;
        }
        if (ExtensionModule.navbarParityInstalled) {
            return;
        }
        ExtensionModule.navbarParityInstalled = true;

        if (!document.getElementById('advocase-navbar-parity')) {
            const style = document.createElement('style');
            style.id = 'advocase-navbar-parity';
            style.textContent = [
                // Home: text tab, no house icon (prod parity)
                '.top-panel ul.home-nav scrm-image.home-icon{display:none!important;}',
                '.top-panel a.home-nav-link{display:inline-flex!important;align-items:center;color:#fff!important;' +
                    'font-weight:600;white-space:nowrap;padding:0 .9rem;text-decoration:none!important;}',
                '.top-panel ul.home-nav li.nav-item.active a.home-nav-link{background:rgba(255,255,255,.14);}',
                // No header logo in Advocase navbar (prod parity,
                // more room for tabs). Login logo/favicon unchanged:
                // they are not inside .top-panel.
                'html body .top-panel nav.navbar ul.home-nav li.nav-item img.bcgov-header-logo,html body .top-panel nav.navbar scrm-home-menu-item img.bcgov-header-logo{display:none!important;}', // advocase-white-dropdowns-v4
                // advocase-white-dropdowns: module + Create + More
                // menus white with dark text like prod, not blue.
                // Advocase only (injected here, not bcgovTheme CSS).
                'html body .top-panel nav.navbar div.dropdown-menu.submenu,html body .top-panel nav.navbar div.action-new ul.dropdown-menu,html body .top-panel nav.navbar .more-menu{background:#ffffff!important;background-color:#ffffff!important;color:#1a1a1a!important;border:1px solid #c9ced6!important;border-radius:4px;box-shadow:0 6px 18px rgba(1,51,102,.18);padding:.35rem 0;}',
                'html body .top-panel nav.navbar div.dropdown-menu.submenu div.nav-item,html body .top-panel nav.navbar div.dropdown-menu.submenu scrm-menu-item-link,html body .top-panel nav.navbar div.dropdown-menu.submenu a.sub-nav-link,html body .top-panel nav.navbar div.action-new ul.dropdown-menu li,html body .top-panel nav.navbar div.action-new ul.dropdown-menu li a,html body .top-panel nav.navbar div.action-new ul.dropdown-menu a.dropdown-item,html body .top-panel nav.navbar .more-menu .nav-item,html body .top-panel nav.navbar .more-menu .nav-item a{background:#ffffff!important;background-color:#ffffff!important;color:#013366!important;text-decoration:none!important;}',
                'html body .top-panel nav.navbar div.dropdown-menu.submenu a.sub-nav-link span,html body .top-panel nav.navbar div.action-new ul.dropdown-menu a span,html body .top-panel nav.navbar .more-menu a span{color:#013366!important;background:transparent!important;}',
                'html body .top-panel nav.navbar div.dropdown-menu.submenu a.sub-nav-link:hover,html body .top-panel nav.navbar div.dropdown-menu.submenu a.sub-nav-link:focus,html body .top-panel nav.navbar div.action-new ul.dropdown-menu li a:hover,html body .top-panel nav.navbar div.action-new ul.dropdown-menu a.dropdown-item:hover,html body .top-panel nav.navbar .more-menu .nav-item a:hover{background:#e9ecef!important;background-color:#e9ecef!important;color:#013366!important;}',
                'html body .top-panel nav.navbar div.dropdown-menu.submenu a.sub-nav-link.active,html body .top-panel nav.navbar div.action-new ul.dropdown-menu a.active,html body .top-panel nav.navbar .more-menu a.active{background:#dee2e6!important;background-color:#dee2e6!important;color:#013366!important;}',
                'html body .top-panel nav.navbar div.dropdown-menu .dropdown-header{background:#ffffff!important;color:#5a6b7c!important;font-weight:700;}',
                // Create: white/light bordered dropdown button (prod)
                '.top-panel .action-new a.primary-global-link{background:#fff!important;color:#013366!important;' +
                    'border:1px solid #c9ced6;border-radius:4px;padding:.32rem .8rem;margin:0 .6rem;' +
                    'gap:.45rem;line-height:1.2;text-decoration:none!important;align-self:center;}',
                '.top-panel .action-new a.primary-global-link:hover,' +
                    '.top-panel .action-new a.primary-global-link:focus{background:#eef2f7!important;color:#013366!important;}',
                '.top-panel .action-new .advocase-create-caret{font-size:.72em;line-height:1;}'
            ].join('\n');
            document.head.appendChild(style);
        }

        const order = ['cases', 'communications', 'meetings', 'contacts', 'reports', 'knowledge base'];
        const rank = (li: Element): number => {
            const label = (li.querySelector('a.top-nav-link')?.textContent ?? '').trim().toLowerCase();
            const i = order.indexOf(label);
            return i === -1 ? order.length : i;
        };

        const apply = (): void => {
            // Home text label (icon hidden by style above)
            document.querySelectorAll<HTMLAnchorElement>('.top-panel a.home-nav-link').forEach((a) => {
                if (!a.querySelector('.advocase-home-label')) {
                    const span = document.createElement('span');
                    span.className = 'advocase-home-label';
                    span.textContent = 'Home';
                    a.appendChild(span);
                    a.setAttribute('aria-label', 'Home');
                    a.setAttribute('title', 'Home');
                }
            });
            // Stable prod order: undo stock current-module-first
            document.querySelectorAll<HTMLElement>('.top-panel ul.navbar-nav').forEach((ul) => {
                const items = Array.from(ul.children).filter(
                    (li) => li.classList.contains('top-nav') && li.querySelector('a.top-nav-link')
                );
                if (items.length < 2) {
                    return;
                }
                const sorted = [...items].sort((x, y) => rank(x) - rank(y));
                if (sorted.some((li, i) => li !== items[i])) {
                    sorted.forEach((li) => ul.appendChild(li));
                }
            });
        };

        apply();
        let scheduled = false;
        const observer = new MutationObserver(() => {
            if (scheduled) {
                return;
            }
            scheduled = true;
            requestAnimationFrame(() => {
                scheduled = false;
                apply();
            });
        });
        observer.observe(document.body, {childList: true, subtree: true});
    }

    // Prod parity: notification bell, no recently-viewed clock.
    // Advocase only -- BC Gov layer keeps stock clock + bell.
    //
    // Stock 8.10.4 (base-navbar.component.html, verified upstream):
    //  - Recently Viewed clock (div.action-history) is unconditional
    //    in the template. ui.global_recently_viewed config only sets
    //    how many items the dropdown lists; 0 would empty the list
    //    but leave the clock. There is no config switch to remove
    //    it, and overriding the whole ui parameter array from an
    //    extension would replace every other ui setting -- so hide
    //    it here instead. Module-dropdown "Recently Viewed" sections
    //    (prod Communications menu) are separate and untouched.
    //  - Notification bell (div.action-alert) already exists stock,
    //    enabled ~2s after login (AuthService enableNotifications),
    //    but the navbar suppresses it unless navigation modules
    //    include 'alerts'/'Notifications' -- i.e. the user's role
    //    must not have Alerts access disabled (ACL filter in
    //    ModuleRegistryHandler). We cannot resurrect a component
    //    Angular did not render, and faking a bell link would lose
    //    the unread count/dropdown, so we only guarantee a rendered
    //    bell is visible and ordered before the user menu. If the
    //    bell is absent after login, check Alerts ACL for the role
    //    (see docs/CHANGES-FROM-BASE.md) -- that is data/config,
    //    not theme.
    // Cosmetic fallback: markup change = clock returns / bell stock.
    private installNotificationsParity(): void {
        if (typeof document === 'undefined') {
            return;
        }
        if (document.getElementById('advocase-notifications-parity')) {
            return;
        }
        const style = document.createElement('style');
        style.id = 'advocase-notifications-parity';
        style.textContent = [
            '.top-panel .action-history{display:none!important;}',
            '.top-panel .action-alert{display:block!important;}'
        ].join('\n');
        document.head.appendChild(style);
    }

    // Prod parity list view (2026-12-20): white card, black
    // mixed-case title, white bordered Filter, light-grey table
    // header, white rows, Assigned/Status pill chips, light
    // pagination. Advocase only -- BC Gov layer keeps blue list
    // styling (hence injected style here, not bcgovTheme CSS).
    // Stock selectors: scrm-list/.list-view/.list-view-header,
    // scrm-module-title.list-view-title, .list-view-settings
    // .settings-button, .list-view-tableactions,
    // .list-view-table thead/.primary-table-header,
    // .bulk-action-button/.table-action-button/.pagination-button.
    // Chips target field-name classes (verified in live DOM:
    // field-name-assigned_user_name, field-name-state on Cases).
    // nth-last-child was wrong off Cases: on Communications it put
    // an orange pill on the empty Contact column (2026-12-21).
    // Cosmetic fallback: markup change = bcgovTheme blue returns.
    private installAdvocaseListProdLook(): void {
        if (typeof document === 'undefined') {
            return;
        }
        if (document.getElementById('advocase-list-prod-look')) {
            return;
        }
        const style = document.createElement('style');
        style.id = 'advocase-list-prod-look';
        style.textContent = [
            // Grey page, white card
            'html body scrm-list{display:block;background:#f2f2f2!important;padding:1.25rem;}',
            'html body scrm-list .list-view{background:#fff!important;border:1px solid #d9d9d9;' +
                'border-radius:8px;padding:1.5rem 1.75rem;box-shadow:0 1px 3px rgba(0,0,0,.06);}',
            // Black mixed-case title (prod "Cases", not blue "CASES")
            'html body .list-view .list-view-title,html body .list-view scrm-module-title{' +
                'color:#1a1a1a!important;text-transform:none!important;font-weight:700;' +
                'letter-spacing:0!important;}',
            'html body .list-view .list-view-title *{color:#1a1a1a!important;text-transform:none!important;}',
            'html body .list-view .list-view-hr{border-color:#e5e5e5!important;}',
            // Filter: white bordered button, dark text/icon
            'html body .list-view .list-view-settings .settings-button,' +
                'html body .list-view .quick-filter-button .settings-button{' +
                'background:#fff!important;background-color:#fff!important;color:#1a1a1a!important;' +
                'border:1px solid #8a8a8a!important;border-radius:6px;box-shadow:none!important;}',
            'html body .list-view .list-view-settings .settings-button:hover,' +
                'html body .list-view .quick-filter-button .settings-button:hover{' +
                'background:#f2f2f2!important;color:#1a1a1a!important;}',
            'html body .list-view .list-view-settings .settings-button svg,' +
                'html body .list-view .list-view-settings .settings-button svg path{fill:#1a1a1a!important;}',
            // Bulk-action / pagination bars: white/light, no blue
            'html body .list-view .list-view-tableactions,' +
                'html body scrm-table-header .list-view-tableactions,' +
                'html body scrm-table-footer .list-view-tableactions{' +
                'background:#fff!important;background-color:#fff!important;color:#333!important;' +
                'border:none!important;box-shadow:none!important;}',
            'html body .list-view-tableactions .bulk-action,' +
                'html body .list-view-tableactions .pagination-count,' +
                'html body .list-view-tableactions .centre-pagination,' +
                'html body .list-view-tableactions .pagination-label,' +
                'html body .list-view-tableactions .pagination-range-label{color:#333!important;}',
            'html body .list-view .bulk-action-button,html body .list-view .table-action-button,' +
                'html body .list-view-tableactions .pagination-button{' +
                'background:#fff!important;color:#333!important;border:1px solid #c9ced6!important;' +
                'border-radius:4px;box-shadow:none!important;}',
            'html body .list-view .bulk-action-button:hover,html body .list-view .table-action-button:hover,' +
                'html body .list-view-tableactions .pagination-button:hover{' +
                'background:#eef2f7!important;color:#013366!important;}',
            'html body .list-view-tableactions .pagination-icons svg,' +
                'html body .list-view-tableactions .pagination-icons svg path{fill:#333!important;}',
            'html body .list-view .bulk-action-group .dropdown-menu,' +
                'html body .list-view .select-action-group .dropdown-menu{' +
                'background:#fff!important;border:1px solid #d9d9d9;}',
            'html body .list-view .bulk-action-group .dropdown-menu a,' +
                'html body .list-view .select-action-group .dropdown-menu a{color:#1a1a1a!important;}',
            'html body .list-view .bulk-action-group .dropdown-menu a:hover,' +
                'html body .list-view .select-action-group .dropdown-menu a:hover{' +
                'background:#e9ecef!important;color:#1a1a1a!important;}',
            // Table: light-grey header, dark text, white rows
            'html body .list-view .list-view-table{border:1px solid #e0e0e0;border-radius:6px;' +
                'overflow:hidden;background:#fff!important;}',
            'html body .list-view .list-view-table thead,html body .list-view .primary-table-header,' +
                'html body .list-view .table thead th{' +
                'background:#f7f7f7!important;background-color:#f7f7f7!important;color:#1a1a1a!important;' +
                'border-bottom:1px solid #e0e0e0!important;}',
            'html body .list-view .list-view-table thead th,html body .list-view .primary-table-header th,' +
                'html body .list-view .list-view-table thead a,html body .list-view .primary-table-header a{' +
                'color:#1a1a1a!important;font-weight:700;}',
            'html body .list-view .list-view-table tbody tr{background:#fff!important;' +
                'border-bottom:1px solid #e5e5e5!important;}',
            'html body .list-view .list-view-table tbody tr:hover{background:#f7f9fc!important;}',
            'html body .list-view .list-view-table td{color:#1a1a1a!important;vertical-align:middle;}',
            'html body .list-view .list-view-table td a{color:#1a1a1a!important;}',
            'html body .list-view .list-view-table td a:hover{color:#255A90!important;}',
            // Assigned (yellow) / Cases State (green) pill chips,
            // by field name -- not column position, so Communications
            // Contact and other columns stay plain like OLD.
            'html body .list-view .list-view-table tbody td .field-name-assigned_user_name,' +
                'html body .list-view .list-view-table tbody td .field-name-state{' +
                'display:inline-block;padding:.15rem .6rem;border-radius:6px;white-space:nowrap;}',
            'html body .list-view .list-view-table tbody td .field-name-assigned_user_name{' +
                'background:#fdf3e0!important;border:1px solid #e8a33d!important;color:#1a1a1a!important;}',
            'html body .list-view .list-view-table tbody td .field-name-state{' +
                'background:#eef7ee!important;border:1px solid #4a9e4a!important;color:#1a1a1a!important;}',
            // Row action icons: BC Gov blue, not purple
            'html body .list-view .list-view-table td svg,html body .list-view .list-view-table td svg path{' +
                'fill:#255A90!important;}'
        ].join('\n');
        document.head.appendChild(style);
    }

    // Prod parity filter panel (2026-12-20): right white panel,
    // light header, Clear white / Search dark blue, saved bar
    // light grey, title normal case. Advocase only.
    // Stock: scrm-panel.filter-panel .card-header/.card-body,
    // .filter-body, [field-grid-actions] scrm-button.
    // Cosmetic fallback: markup change = stock panel returns.
    private installAdvocaseFilterProdLook(): void {
        if (typeof document === 'undefined') {
            return;
        }
        if (document.getElementById('advocase-filter-prod-look')) {
            return;
        }
        const style = document.createElement('style');
        style.id = 'advocase-filter-prod-look';
        style.textContent = [
            // Title normal case: "CASES" -> "Cases"
            'html body .list-view .list-view-title,html body .list-view scrm-module-title,' +
                'html body .list-view .list-view-title *,html body .list-view scrm-module-title *{' +
                'text-transform:lowercase!important;color:#1a1a1a!important;}',
            'html body .list-view .list-view-title::first-letter,' +
                'html body .list-view scrm-module-title::first-letter{text-transform:uppercase!important;}',
            // Panel card white, bordered, shadow (prod right panel)
            'html body scrm-panel.filter-panel,html body .filter-panel.panel-card,' +
                'html body .filter-panel .panel-card{' +
                'background:#fff!important;background-color:#fff!important;color:#1a1a1a!important;' +
                'border:1px solid #d9d9d9!important;border-radius:8px;' +
                'box-shadow:0 8px 28px rgba(0,0,0,.16)!important;}',
            // Header light, dark text (not dark blue bar)
            'html body .filter-panel .card-header{' +
                'background:#f7f7f7!important;background-color:#f7f7f7!important;' +
                'color:#1a1a1a!important;border-bottom:1px solid #e5e5e5!important;' +
                'border-radius:8px 8px 0 0;padding:.85rem 1.25rem!important;}',
            'html body .filter-panel .card-header .panel-title,' +
                'html body .filter-panel .card-header scrm-label,' +
                'html body .filter-panel .panel-title{color:#1a1a1a!important;font-weight:700;}',
            'html body .filter-panel .card-header button,html body .filter-panel .close-button,' +
                'html body .filter-panel .minimise-button{' +
                'background:transparent!important;color:#1a1a1a!important;border:none!important;' +
                'box-shadow:none!important;}',
            'html body .filter-panel .card-header svg,html body .filter-panel .card-header svg path{' +
                'fill:#1a1a1a!important;}',
            // Body white, labels dark
            'html body .filter-panel .card-body,html body .filter-panel .filter-body{' +
                'background:#fff!important;background-color:#fff!important;color:#1a1a1a!important;}',
            'html body .filter-panel label,html body .filter-panel .modal-label,' +
                'html body .filter-panel .filter-label,html body .filter-panel .col-form-label,' +
                'html body .filter-panel .form-check-label{color:#1a1a1a!important;font-weight:600;}',
            'html body .filter-panel input,html body .filter-panel select,' +
                'html body .filter-panel .form-control{' +
                'background:#fff!important;color:#1a1a1a!important;border:1px solid #c9ced6!important;' +
                'border-radius:6px;box-shadow:none!important;}',
            'html body .filter-panel input:focus,html body .filter-panel select:focus,' +
                'html body .filter-panel .form-control:focus{' +
                'border-color:#255A90!important;box-shadow:0 0 0 2px rgba(37,90,144,.25)!important;}',
            // Saved-filter bar light grey (not pink)
            'html body .filter-panel [class*="saved"],html body .filter-panel [class*="save-filter"],' +
                'html body .filter-panel .quick-filter-options,html body .filter-panel .saved-filters,' +
                'html body .filter-panel .filter-save-container{' +
                'background:#f2f2f2!important;background-color:#f2f2f2!important;' +
                'color:#1a1a1a!important;border:1px solid #e0e0e0;border-radius:6px;}',
            // Buttons: no salmon. Primary/Search dark blue, others white
            'html body .filter-panel button,html body .filter-panel .btn{' +
                'border-radius:6px;box-shadow:none!important;font-weight:600;}',
            'html body .filter-panel .btn-primary,html body .filter-panel button.btn-primary,' +
                'html body .filter-panel .filter-button,html body .filter-panel .search-button{' +
                'background:#013366!important;background-color:#013366!important;color:#fff!important;' +
                'border:1px solid #013366!important;}',
            'html body .filter-panel .btn-primary:hover,html body .filter-panel .filter-button:hover,' +
                'html body .filter-panel .search-button:hover{' +
                'background:#1E5189!important;background-color:#1E5189!important;color:#fff!important;}',
            'html body .filter-panel .btn-outline-primary,html body .filter-panel .btn-outline-main,' +
                'html body .filter-panel .clear-filters-button,html body .filter-panel .clear-button{' +
                'background:#fff!important;background-color:#fff!important;color:#1a1a1a!important;' +
                'border:1px solid #8a8a8a!important;}',
            'html body .filter-panel .btn-outline-primary:hover,' +
                'html body .filter-panel .clear-filters-button:hover{background:#f2f2f2!important;}',
            // Grid actions order: Clear first (white), Search last (dark blue)
            'html body .filter-panel [field-grid-actions] scrm-button:first-child button,' +
                'html body .filter-panel .field-grid-actions scrm-button:first-child button{' +
                'background:#fff!important;background-color:#fff!important;color:#1a1a1a!important;' +
                'border:1px solid #8a8a8a!important;}',
            'html body .filter-panel [field-grid-actions] scrm-button:last-child button,' +
                'html body .filter-panel .field-grid-actions scrm-button:last-child button{' +
                'background:#013366!important;background-color:#013366!important;color:#fff!important;' +
                'border:1px solid #013366!important;}',
            'html body .filter-panel [field-grid-actions] scrm-button:last-child button:hover{' +
                'background:#1E5189!important;background-color:#1E5189!important;}',
            // Desktop: right-side overlay panel like prod
            '@media (min-width:992px){' +
                'html body scrm-panel.filter-panel{position:fixed!important;top:76px;right:24px;' +
                'width:min(430px,92vw);max-height:calc(100vh - 100px);overflow-y:auto;z-index:1050;}' +
                'html body .filter-panel .filter-body scrm-field-grid .row,' +
                'html body .filter-panel .filter-body .row{flex-direction:column;}' +
                'html body .filter-panel .filter-body [class*="col-"]{max-width:100%!important;' +
                'flex:0 0 100%!important;width:100%!important;}}'
        ].join('\n');
        document.head.appendChild(style);
    }







    // Dashboard final v2 prod look (2026-12-20). Advocase only.
    // Inline !important styles + observer: BC Gov legacy CSS in the
    // dashboard iframe outranked the v1 stylesheet.
    private installAdvocaseDashboardFinal(): void {
        if (typeof document === 'undefined') { return; }
        const set = (el: Element | null, props: { [k: string]: string }): void => {
            if (!el) { return; }
            const s = (el as HTMLElement).style;
            Object.keys(props).forEach((k) => s.setProperty(k, props[k], 'important'));
        };
        const setAll = (doc: Document, sel: string,
            props: { [k: string]: string }): void => {
            doc.querySelectorAll(sel).forEach((el) => set(el, props));
        };
        const hoverCss = [
            '#dashboard #tab-actions ul.dropdown-menu li a:hover,',
            '#dashboard #tab-actions ul.dropdown-menu li:hover a{',
            'background:#e9ecef!important;color:#1a1a1a!important;}',
            '#dashboard #tab-actions>a.dropdown-toggle:hover{',
            'background:#f2f2f2!important;color:#1a1a1a!important;}',
            '#dashboard .advocase-add-dashlets:hover{',
            'background:#1e5189!important;color:#fff!important;}'
        ].join('');
        const fix = (frame: HTMLIFrameElement): void => {
            try {
                const doc = frame.contentDocument;
                if (!doc || !doc.body) { return; }
                if (!doc.querySelector('#dashboard, .dashletcontainer')) { return; }
                let style = doc.getElementById('advocase-dashboard-final-v2');
                if (!style) {
                    style = doc.createElement('style');
                    style.id = 'advocase-dashboard-final-v2';
                    style.textContent = hoverCss;
                }
                if (doc.head && doc.head.lastChild !== style) {
                    doc.head.appendChild(style);
                }
                set(doc.body, {'background': '#f2f2f2'});
                // Title row layout
                setAll(doc, '#dashboard ul.nav-dashboard', {
                    'display': 'flex', 'align-items': 'center', 'width': '100%',
                    'background': 'transparent', 'border': 'none',
                    'margin': '0 0 1rem', 'padding': '0', 'list-style': 'none'
                });
                setAll(doc, '#dashboard ul.nav-dashboard > li', {
                    'float': 'none', 'background': 'transparent',
                    'border': 'none', 'margin': '0', 'box-shadow': 'none'
                });
                // "Dashboard" plain title, NO blue box
                const tab = doc.querySelector(
                    '#dashboard ul.nav-dashboard li.active a');
                if (tab) {
                    if ((tab.textContent || '').trim() !== 'Dashboard') {
                        tab.textContent = 'Dashboard';
                    }
                    set(tab, {
                        'background': 'transparent', 'background-color': 'transparent',
                        'background-image': 'none', 'color': '#1a1a1a',
                        'border': 'none', 'box-shadow': 'none',
                        'font-size': '24px', 'line-height': '1.2',
                        'font-weight': '400', 'text-transform': 'none',
                        'padding': '0', 'margin': '0', 'cursor': 'default'
                    });
                    set(tab.closest('li'), {
                        'margin-right': 'auto', 'background': 'transparent',
                        'border': 'none', 'box-shadow': 'none'
                    });
                }
                // More Actions white, Add Dashlets DARK BLUE (prod)
                const toggle = doc.querySelector(
                    '#dashboard #tab-actions > a.dropdown-toggle');
                if (toggle) {
                    const label = (toggle.textContent || '')
                        .replace(/\s+/g, ' ').trim();
                    if (label.indexOf('More Actions') < 0) {
                        const caret = toggle.querySelector('.caret, i, svg');
                        toggle.textContent = 'More Actions ';
                        if (caret) { toggle.appendChild(caret); }
                    }
                    set(toggle, {
                        'display': 'inline-flex', 'align-items': 'center',
                        'height': '44px', 'padding': '0 18px',
                        'background': '#fff', 'background-color': '#fff',
                        'background-image': 'none', 'color': '#1a1a1a',
                        'border': '1px solid #1a1a1a', 'border-radius': '6px',
                        'box-shadow': 'none', 'font-size': '16px',
                        'font-weight': '700', 'text-transform': 'none',
                        'text-decoration': 'none', 'cursor': 'pointer',
                        'box-sizing': 'border-box', 'vertical-align': 'middle'
                    });
                    setAll(doc, '#dashboard #tab-actions > a.dropdown-toggle *',
                        {'color': '#1a1a1a', 'background': 'transparent'});
                    const li = toggle.closest('li') || toggle.parentElement;
                    if (li && li.parentElement
                        && !doc.querySelector('.advocase-add-dashlets')) {
                        const add = doc.createElement('button');
                        add.type = 'button';
                        add.className = 'advocase-add-dashlets';
                        add.textContent = 'Add Dashlets';
                        add.addEventListener('click', () => {
                            const item = Array.from(doc.querySelectorAll(
                                '#tab-actions ul.dropdown-menu a,'
                                + ' #tab-actions ul.dropdown-menu .button'))
                                .find((e) => (e.textContent || '').trim()
                                    === 'Add Dashlets');
                            if (item) { (item as HTMLElement).click(); }
                            else { (toggle as HTMLElement).click(); }
                        });
                        const wrap = doc.createElement('li');
                        wrap.appendChild(add);
                        li.parentElement.insertBefore(wrap, li.nextSibling);
                    }
                }
                setAll(doc, '#dashboard .advocase-add-dashlets', {
                    'display': 'inline-flex', 'align-items': 'center',
                    'height': '44px', 'padding': '0 18px',
                    'background': '#013366', 'background-color': '#013366',
                    'background-image': 'none', 'color': '#fff',
                    'border': '1px solid #013366', 'border-radius': '6px',
                    'box-shadow': 'none', 'font-size': '16px',
                    'font-weight': '700', 'text-transform': 'none',
                    'cursor': 'pointer', 'box-sizing': 'border-box',
                    'vertical-align': 'middle', 'margin-left': '.75rem'
                });
                // Dropdown white; Add Tab / Edit Tabs only
                setAll(doc, '#dashboard #tab-actions ul.dropdown-menu', {
                    'background': '#fff', 'background-color': '#fff',
                    'background-image': 'none', 'border': '1px solid #d9d9d9',
                    'border-radius': '8px',
                    'box-shadow': '0 4px 16px rgba(0,0,0,.15)',
                    'padding': '.35rem', 'min-width': '220px'
                });
                doc.querySelectorAll(
                    '#dashboard #tab-actions ul.dropdown-menu li'
                ).forEach((item) => {
                    const text = (item.textContent || '')
                        .replace(/\s+/g, ' ').trim();
                    if (text === 'Add Dashlets') {
                        set(item, {'display': 'none'});
                        return;
                    }
                    set(item, {
                        'display': 'block', 'background': '#fff',
                        'background-color': '#fff', 'border': 'none',
                        'box-shadow': 'none', 'margin': '0', 'padding': '0'
                    });
                    item.querySelectorAll('a, .button, span').forEach((a) => {
                        set(a, {
                            'display': 'block', 'width': '100%',
                            'box-sizing': 'border-box', 'background': '#fff',
                            'background-color': '#fff',
                            'background-image': 'none', 'color': '#1a1a1a',
                            'border': 'none', 'box-shadow': 'none',
                            'text-align': 'left', 'text-transform': 'none',
                            'font-weight': '400', 'padding': '.55rem .8rem',
                            'border-radius': '4px', 'text-decoration': 'none'
                        });
                    });
                });
                // Dashlets: white card, FULL dark header, title inside
                doc.querySelectorAll('.dashletcontainer').forEach((panel) => {
                    set(panel, {
                        'background': '#fff', 'border': '1px solid #d9d9d9',
                        'border-radius': '8px', 'box-shadow': 'none',
                        'overflow': 'hidden', 'margin-bottom': '1rem'
                    });
                    panel.querySelectorAll(
                        '.hd, .hd .tl, .hd .hd-center, .hd .tr, .hd table, .hd td'
                    ).forEach((h) => set(h, {
                        'background': '#013366', 'background-color': '#013366',
                        'background-image': 'none', 'color': '#fff',
                        'border': 'none', 'box-shadow': 'none'
                    }));
                    set(panel.querySelector('.hd'), {
                        'width': '100%', 'box-sizing': 'border-box',
                        'min-height': '44px', 'margin': '0',
                        'padding': '.35rem .75rem',
                        'border-radius': '8px 8px 0 0'
                    });
                    set(panel.querySelector(
                        '.hd p.dashboard-panel-header-text'),
                        {'display': 'none'});
                    set(panel.querySelector('.dashletToolSet'), {
                        'text-align': 'right', 'white-space': 'nowrap'
                    });
                    panel.querySelectorAll('.dashletToolSet a, .hd .icon')
                        .forEach((a) => set(a, {
                            'color': '#fff', 'visibility': 'visible',
                            'opacity': '1', 'background': 'transparent'
                        }));
                    panel.querySelectorAll('.dashletToolSet svg')
                        .forEach((a) => set(a, {'fill': '#fff', 'color': '#fff'}));
                    const body = panel.querySelector('.bd .bd-center, .bd');
                    if (body) {
                        set(body, {
                            'background': '#fff', 'background-color': '#fff',
                            'color': '#1a1a1a', 'border': 'none'
                        });
                        const titleEl = panel.querySelector(
                            '.hd p.dashboard-panel-header-text');
                        const title = titleEl
                            ? (titleEl.textContent || '')
                                .replace(/\s+/g, ' ').trim() : '';
                        if (title && !body.querySelector('.advocase-dashlet-title')) {
                            const h = doc.createElement('div');
                            h.className = 'advocase-dashlet-title';
                            h.textContent = title;
                            body.insertBefore(h, body.firstChild);
                        }
                        set(body.querySelector('.advocase-dashlet-title'), {
                            'font-size': '24px', 'font-weight': '700',
                            'color': '#1a1a1a', 'margin': '.75rem 1rem 1rem'
                        });
                    }
                    // Table header light grey, DARK text everywhere
                    panel.querySelectorAll(
                        '.dashletPanel thead, .dashletPanel thead tr,'
                        + ' .dashletPanel thead th, .dashletPanel .list tr th'
                    ).forEach((th) => set(th, {
                        'background': '#f2f2f2', 'background-color': '#f2f2f2',
                        'background-image': 'none', 'color': '#1a1a1a',
                        'border': 'none',
                        'border-bottom': '1px solid #d9d9d9',
                        'border-radius': '0', 'box-shadow': 'none'
                    }));
                    panel.querySelectorAll('.dashletPanel thead th *')
                        .forEach((el) => set(el, {
                            'background': 'transparent',
                            'background-color': 'transparent',
                            'color': '#1a1a1a', 'fill': '#1a1a1a'
                        }));
                    // Pagination light, icons/labels VISIBLE
                    panel.querySelectorAll(
                        '.pagination, .pagination td, .pagination tr'
                    ).forEach((el) => set(el, {
                        'background': '#fff', 'background-color': '#fff',
                        'background-image': 'none', 'color': '#1a1a1a',
                        'border': 'none'
                    }));
                    panel.querySelectorAll('.pagination td *')
                        .forEach((el) => set(el, {
                            'color': '#1a1a1a',
                            'visibility': 'visible', 'opacity': '1'
                        }));
                    // advocase-pagination-arrows: fill only the arrow
                    // paths. Filling every SVG node also filled the
                    // icon background <rect>, painting a black square
                    // over the arrow.
                    panel.querySelectorAll(
                        '.pagination svg path, .pagination svg polygon')
                        .forEach((el) => set(el, {'fill': '#1a1a1a'}));
                    panel.querySelectorAll('.pagination svg rect')
                        .forEach((el) => set(el, {'fill': '#f5f5f5'}));
                    panel.querySelectorAll('.pagination img')
                        .forEach((el) => set(el, {
                            'filter': 'invert(0.85)', 'opacity': '1',
                            'visibility': 'visible'
                        }));
                    const labels = ['<<', '<', '>', '>>'];
                    panel.querySelectorAll(
                        '.pagination button, .pagination a,'
                        + ' .pagination input[type="button"],'
                        + ' .pagination input[type="image"]'
                    ).forEach((btn, i) => {
                        set(btn, {
                            'background': '#fff', 'background-color': '#fff',
                            'color': '#1a1a1a', 'border': '1px solid #d9d9d9',
                            'border-radius': '4px', 'min-width': '32px',
                            'min-height': '32px', 'cursor': 'pointer'
                        });
                        const hasText = (btn.textContent || '').trim() !== ''
                            || btn.querySelector('img, svg') !== null;
                        if (!hasText) {
                            const hint = btn.getAttribute('title')
                                || btn.getAttribute('aria-label') || '';
                            btn.textContent = /first/i.test(hint) ? '<<'
                                : /prev/i.test(hint) ? '<'
                                : /next/i.test(hint) ? '>'
                                : /last/i.test(hint) ? '>>'
                                : (labels[i] || '>');
                        }
                    });
                });
                // OLD dashboard: clicking anywhere on a My Open
                // Cases row opens the case, not just the Subject
                // link. The dashlet lives in this legacy iframe,
                // so the shell list row-click handler never sees
                // these clicks -- delegate inside the iframe.
                // Edit/view icons, links, buttons and pagination
                // keep their own behaviour.
                const dw = doc.defaultView as any;
                if (dw && !dw.__advocaseDashRowClick) {
                    dw.__advocaseDashRowClick = true;
                    doc.addEventListener('click', (ev: Event) => {
                        const t = ev.target as HTMLElement;
                        if (!t || !t.closest) { return; }
                        if (t.closest('a,button,input,select,textarea,' +
                            'label,.pagination,.dashletToolSet')) {
                            return;
                        }
                        const row = t.closest(
                            '.dashletPanel table tbody tr,' +
                            '.dashletPanel .list tbody tr'
                        ) as HTMLElement | null;
                        if (!row) { return; }
                        const link = row.querySelector(
                            'a[href*="/record/"]'
                        ) as HTMLAnchorElement | null;
                        if (link) { link.click(); }
                    }, true);
                }
                setAll(doc,
                    '.dashletPanel table tbody tr,' +
                    '.dashletPanel .list tbody tr',
                    {'cursor': 'pointer'});
                // Re-apply when the iframe DOM changes (dropdown opens)
                const w = doc.defaultView as any;
                if (w && !w.__advocaseDashFinalV2) {
                    w.__advocaseDashFinalV2 = true;
                    new w.MutationObserver(() => fix(frame))
                        .observe(doc.body, {childList: true, subtree: true});
                }
            } catch (e) { /* stock dashboard stays */ }
        };
        const scan = (): void => {
            document.querySelectorAll('iframe').forEach((f) => {
                const frame = f as HTMLIFrameElement;
                fix(frame);
                if (!frame.dataset.advocaseDashFinalV2) {
                    frame.dataset.advocaseDashFinalV2 = '1';
                    frame.addEventListener('load', () => fix(frame));
                }
            });
        };
        scan();
        new MutationObserver(scan).observe(document.body,
            {childList: true, subtree: true});
        setInterval(scan, 1500);
    }


    // All-fix v2 (2026-12-20). Advocase only: Export above table,
    // normal tick checkbox, Add Dashlets modal, dropdown item gone.
    // Reports links fix (2026-12-21). Advocase only.
    // Reports (AOR_Reports) is classic-only (record: false); its
    // Create/View/Import links and Create > Create Report resolve to
    // no Angular route and clicks do nothing. Intercept those clicks
    // (capture phase, before Angular) and send them to the shell
    // hash route /#/<module>/<action>, which loads the
    // legacy screen in the classic iframe (stock toLegacy builds
    // ./legacy/index.php?module=AOR_Reports&action=...).
    private installAdvocaseReportsLinksFix(): void {
        if (typeof document === 'undefined') { return; }
        const w = window as any;
        if (w.__advocaseReportsLinksFix) { return; }
        w.__advocaseReportsLinksFix = true;
        document.addEventListener('click', (event: Event) => {
            const target = event.target as HTMLElement;
            const link = target.closest ?
                target.closest('a, button, [role="menuitem"]') as HTMLElement : null;
            if (!link) { return; }
            const href = (link.getAttribute('href') || '').toLowerCase();
            const text = (link.textContent || '').trim().toLowerCase();
            const isReports = href.indexOf('reports') !== -1 ||
                href.indexOf('aor_reports') !== -1 ||
                text === 'create report';
            if (!isReports) { return; }
            let dest = '';
            if (text === 'create report' || text === 'create' ||
                href.indexOf('editview') !== -1 ||
                /\/reports\/(edit|create)(\?|$)/.test(href)) {
                dest = '#/reports/edit' +
                    '?return_module=AOR_Reports&return_action=index';
            } else if (href.indexOf('import') !== -1 || text === 'import') {
                dest = '#/import/step1?import_module=AOR_Reports' +
                    '&return_module=AOR_Reports&return_action=index';
            } else if (text === 'view' || text === 'view reports' ||
                /\/reports\/(index|list)?(\?|$)/.test(href)) {
                dest = '#/reports';
            }
            if (!dest) { return; }
            event.preventDefault();
            event.stopPropagation();
            // Hash navigation only: a full-page /reports/... address
            // has no server route and gets rewritten to
            // /legacy/legacy/... (404). The hash route loads the
            // classic screen in the shell iframe
            // (legacy/index.php?module=AOR_Reports&action=EditView).
            if (window.location.hash === dest) {
                window.location.hash = '#/home';
                setTimeout(() => { window.location.hash = dest; }, 50);
            } else {
                window.location.hash = dest;
            }
        }, true);
    }

    private installAdvocaseAllFixV2(): void {
        if (typeof document === 'undefined') { return; }
        if (!document.getElementById('advocase-all-fix-v2')) {
            const style = document.createElement('style');
            style.id = 'advocase-all-fix-v2';
            style.textContent = [
                // Bulk bars gone totally, top and bottom (kept in DOM)
                'html body .list-view .list-view-tableactions,' +
                    'html body scrm-table-header .list-view-tableactions,' +
                    'html body scrm-table-footer .list-view-tableactions,' +
                    'html body .list-view .bulk-action-group,' +
                    'html body .list-view scrm-bulk-action{display:none!important;}',
                'html body.advocase-bulk-open-fix .list-view-tableactions,' +
                    'html body.advocase-bulk-open-fix .bulk-action-group{' +
                    'display:block!important;opacity:0!important;' +
                    'pointer-events:none!important;position:absolute!important;' +
                    'left:-9999px!important;top:0!important;}',
                // Room for the Export bar above the table while selected
                'html body.advocase-export-open .list-view{' +
                    'padding-top:128px!important;}',
                // Row checkboxes clickable; normal tick, not stock red X
                // (suite8 _checkbox.scss uses checkbox_cross.svg)
                'html body .list-view tbody input[type="checkbox"],' +
                    'html body .list-view tbody label{' +
                    'pointer-events:auto!important;cursor:pointer!important;}',
                'html body .list-view .checkbox-container input:checked' +
                    ' ~ .checkmark,html body .list-view' +
                    ' .select-action-group .checkbox-container' +
                    ' input:checked ~ .checkmark{' +
                    'background:#013366!important;' +
                    'background-color:#013366!important;' +
                    'background-image:none!important;' +
                    'border-color:#013366!important;}',
                'html body .list-view .checkbox-container' +
                    ' input:checked ~ .checkmark:after,' +
                    'html body .list-view .select-action-group' +
                    ' .checkbox-container input:checked ~ .checkmark:after{' +
                    'content:"\\2713"!important;display:block!important;' +
                    'background:none!important;background-image:none!important;' +
                    'color:#fff!important;font-size:14px!important;' +
                    'font-weight:700!important;line-height:1!important;' +
                    'text-align:center!important;width:auto!important;' +
                    'height:auto!important;left:50%!important;top:50%!important;' +
                    'transform:translate(-50%,-50%)!important;}',
                'html body .list-view .checkbox-container' +
                    ' input:indeterminate ~ .checkmark:after{' +
                    'content:"\\2013"!important;display:block!important;' +
                    'background:none!important;background-image:none!important;' +
                    'color:#013366!important;font-size:14px!important;' +
                    'font-weight:700!important;line-height:1!important;' +
                    'text-align:center!important;width:auto!important;' +
                    'height:auto!important;left:50%!important;top:50%!important;' +
                    'transform:translate(-50%,-50%)!important;}',
                // Export bar: absolute, above table left (positioned in JS)
                '.advocase-export-bar-v2{display:none;position:absolute;' +
                    'z-index:1060;align-items:center;gap:.75rem;' +
                    'background:#fff;border:1px solid #d9d9d9;' +
                    'border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.18);' +
                    'padding:.6rem .9rem;font-weight:700;color:#1a1a1a;}',
                '.advocase-export-bar-v2.advocase-show{display:flex!important;}',
                '.advocase-export-btn-v2{background:#fff;' +
                    'border:1px solid #1a1a1a;border-radius:6px;' +
                    'padding:.35rem .9rem;font-weight:700;color:#1a1a1a;' +
                    'cursor:pointer;}',
                '.advocase-export-btn-v2:hover{background:#f2f2f2;}',
                // Filter: right panel, one field per row (kept)
                '@media (min-width:992px){' +
                    'html body .filter-panel,html body scrm-panel.filter-panel,' +
                    'html body .list-view .filter-panel{position:fixed!important;' +
                    'top:150px!important;right:24px!important;left:auto!important;' +
                    'width:min(430px,92vw)!important;max-width:430px!important;' +
                    'max-height:calc(100vh - 170px)!important;overflow-y:auto!important;' +
                    'z-index:1050!important;margin:0!important;}}',
                'html body .filter-panel .row,html body .filter-panel .field-grid,' +
                    'html body .filter-panel scrm-field-grid{display:block!important;}',
                'html body .filter-panel .row>*,html body .filter-panel [class*="col-"]{' +
                    'display:block!important;width:100%!important;max-width:100%!important;' +
                    'flex:none!important;float:none!important;margin-bottom:.85rem!important;}'
            ].join('\n');
            document.head.appendChild(style);
        }
        const findToggle = (): HTMLElement | null => {
            let found: HTMLElement | null = null;
            document.querySelectorAll(
                '.list-view .bulk-action-button,.list-view button,.list-view a'
            ).forEach((n) => {
                if (!found && (n.textContent || '').trim()
                    .indexOf('Bulk Action') >= 0) {
                    found = n as HTMLElement;
                }
            });
            return found;
        };
        const runExport = (): void => {
            const toggle = findToggle();
            if (!toggle) { return; }
            document.body.classList.add('advocase-bulk-open-fix');
            toggle.click();
            const pick = (tries: number): void => {
                let done = false;
                document.querySelectorAll(
                    '.bulk-action-group .dropdown-menu a,' +
                    '.bulk-action-group .dropdown-item,.list-view .dropdown-menu a'
                ).forEach((a) => {
                    if (!done && (a.textContent || '').trim().toLowerCase()
                        .indexOf('export') >= 0) {
                        (a as HTMLElement).click();
                        done = true;
                    }
                });
                if (done || tries <= 0) {
                    document.body.classList.remove('advocase-bulk-open-fix');
                } else {
                    setTimeout(() => pick(tries - 1), 300);
                }
            };
            setTimeout(() => pick(4), 300);
        };
        let bar: HTMLElement | null = null;
        const placeBar = (): void => {
            if (!bar) { return; }
            const anchor = document.querySelector(
                '.list-view table, .list-view .list-view-table, .list-view');
            if (!anchor) { return; }
            const r = anchor.getBoundingClientRect();
            const top = Math.round(r.top + window.scrollY + 72);
            const left = Math.round(r.left + window.scrollX + 24);
            if (bar.style.top !== top + 'px') { bar.style.top = top + 'px'; }
            if (bar.style.left !== left + 'px') {
                bar.style.left = left + 'px';
            }
        };
        const scanList = (): void => {
            document.querySelectorAll(
                '.advocase-export-bar,.advocase-export-bar-v3,' +
                '.advocase-export-bar-fix'
            ).forEach((n) => n.remove());
            const checked = document.querySelectorAll(
                '.list-view tbody input[type="checkbox"]:checked');
            if (checked.length > 0) {
                document.body.classList.add('advocase-export-open');
                if (!bar || !document.body.contains(bar)) {
                    bar = document.createElement('div');
                    bar.className = 'advocase-export-bar-v2';
                    const label = document.createElement('span');
                    label.className = 'advocase-export-count-v2';
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'advocase-export-btn-v2';
                    btn.textContent = 'Export';
                    btn.addEventListener('click', runExport);
                    bar.appendChild(label);
                    bar.appendChild(btn);
                    document.body.appendChild(bar);
                }
                const count = bar.querySelector('.advocase-export-count-v2');
                const text = checked.length + ' is selected';
                if (count && count.textContent !== text) {
                    count.textContent = text;
                }
                if (!bar.classList.contains('advocase-show')) {
                    bar.classList.add('advocase-show');
                }
                placeBar();
            } else {
                document.body.classList.remove('advocase-export-open');
                if (bar && bar.classList.contains('advocase-show')) {
                    bar.classList.remove('advocase-show');
                }
            }
        };
        const fixDashboard = (frame: HTMLIFrameElement): void => {
            try {
                const doc = frame.contentDocument;
                if (!doc || !doc.body) { return; }
                if (!doc.querySelector('#dashboard, .dashletcontainer')) {
                    return;
                }
                // Stock item is <input class="addDashlets" value=
                // "Add Dashlets" data-toggle="modal">, NOT a link.
                // Move it out of More Actions and remove its <li> so
                // no styling pass can re-show it in the dropdown.
                let stockInput = doc.querySelector(
                    'body > input.addDashlets') as HTMLElement | null;
                doc.querySelectorAll(
                    '#tab-actions ul.dropdown-menu input.addDashlets,' +
                    '#tab-actions ul.dropdown-menu input[value="Add Dashlets"]'
                ).forEach((input) => {
                    const el = input as HTMLElement;
                    const li = el.closest('li');
                    el.style.setProperty('display', 'none', 'important');
                    doc.body.appendChild(el);
                    if (li) { li.remove(); }
                    stockInput = el;
                });
                const btn = doc.querySelector(
                    '.advocase-add-dashlets') as HTMLElement | null;
                if (btn && !btn.dataset.advocaseWiredV2) {
                    const fresh = btn.cloneNode(true) as HTMLElement;
                    fresh.dataset.advocaseWiredV2 = '1';
                    fresh.addEventListener('click', (ev) => {
                        ev.preventDefault();
                        ev.stopPropagation();
                        const w = doc.defaultView as any;
                        let opened = false;
                        try {
                            // Stock route: Bootstrap modal show fires
                            // show.bs.modal -> showDashletsDialog()
                            // fills #dashletsList (retrievePage.js).
                            if (w && w.$ && w.$.fn && w.$.fn.modal
                                && doc.querySelector('.modal-add-dashlet')) {
                                w.$('.modal-add-dashlet').modal('show');
                                opened = true;
                            }
                        } catch (e) { opened = false; }
                        if (!opened && stockInput) {
                            stockInput.click();
                            opened = true;
                        }
                        if (opened) {
                            // If the stock load handler was not bound
                            // yet, the modal would sit on the loading
                            // image: fill it once, the stock way.
                            setTimeout(() => {
                                try {
                                    const list = doc.getElementById(
                                        'dashletsList');
                                    const modal = doc.querySelector(
                                        '.modal-add-dashlet');
                                    const visible = modal && (modal
                                        .classList.contains('in')
                                        || modal.classList.contains('show'));
                                    const empty = list
                                        && (list.textContent || '')
                                            .trim() === '';
                                    if (visible && empty && w && w.SUGAR
                                        && w.SUGAR.mySugar
                                        && typeof w.SUGAR.mySugar
                                            .showDashletsDialog
                                            === 'function') {
                                        w.SUGAR.mySugar
                                            .showDashletsDialog();
                                    }
                                } catch (e) { /* stock modal stays */ }
                            }, 2500);
                        }
                    });
                    if (btn.parentNode) {
                        btn.parentNode.replaceChild(fresh, btn);
                    }
                }
            } catch (e) { /* stock dashboard stays */ }
        };
        const scan = (): void => {
            scanList();
            document.querySelectorAll('iframe').forEach((f) => {
                fixDashboard(f as HTMLIFrameElement);
            });
        };
        scan();
        document.addEventListener('change', scanList);
        document.addEventListener('click', () => {
            setTimeout(scanList, 50);
        });
        window.addEventListener('resize', placeBar);
        setInterval(scan, 600);
    }

  private installAdvocaseOldUxParity(): void {
    if ((window as any).__advocaseOldUx) { return; }
    (window as any).__advocaseOldUx = true;
    const hide = (): void => {
      document.querySelectorAll('button, a').forEach((el) => {
        const text = (el.textContent || '').trim();
        if (text === 'Insights') {
          (el as HTMLElement).style.setProperty('display', 'none', 'important');
        }
      });
      document.querySelectorAll('input').forEach((el) => {
        const ph = (el.getAttribute('placeholder') || '').toLowerCase();
        if (ph.includes('filter') && ph.includes('name')) {
          let node: HTMLElement | null = el as HTMLElement;
          for (let i = 0; i < 5 && node; i++) {
            if (node.querySelector('button') &&
                (node.textContent || '').toLowerCase().includes('save')) {
              node.style.setProperty('display', 'none', 'important');
              break;
            }
            node = node.parentElement;
          }
        }
      });
    };
    hide();
    new MutationObserver(hide).observe(document.body, { childList: true, subtree: true });
  }

  private installAdvocaseBreadcrumbPagination(): void {
    if ((window as any).__advocaseBreadcrumb) { return; }
    (window as any).__advocaseBreadcrumb = true;
    const labels: Record<string, string> = {
      cases: 'Cases', contacts: 'Contacts', meetings: 'Communications',
      calls: 'Calls', reports: 'Reports',
      'knowledge-base': 'Knowledge Base', home: 'Home'
    };
    const moduleLabel = (): string => {
      const seg = (window.location.hash.replace(/^#\//, '').split('/')[0] || '')
        .split('?')[0].toLowerCase();
      if (labels[seg]) { return labels[seg]; }
      return seg.split('-').map((w) =>
        w ? w.charAt(0).toUpperCase() + w.slice(1) : w).join(' ');
    };
    const grey = (el: HTMLElement, invalid: boolean): void => {
      const want = invalid ? '0.35' : '';
      if (el.style.opacity !== want) { el.style.opacity = want; }
      const aria = invalid ? 'true' : 'false';
      if (el.getAttribute('aria-disabled') !== aria) {
        el.setAttribute('aria-disabled', aria);
      }
    };
    const apply = (): void => {
      // Breadcrumb: only when stock record header + back button +
      // record name are all present (detail/edit). Otherwise leave
      // stock UI untouched.
      document.querySelectorAll('.record-view-header').forEach((header) => {
        const nameEl = header.querySelector('.record-view-name-label');
        const back = header.querySelector('.record-view-back-button') as HTMLElement | null;
        const container = header.querySelector('.record-name-container');
        const name = (nameEl?.textContent || '').trim();
        if (!nameEl || !back || !container || !name) { return; }
        const text = moduleLabel() + ' / ' + name;
        let crumb = container.querySelector('.advocase-breadcrumb') as HTMLElement | null;
        if (!crumb) {
          crumb = document.createElement('div');
          crumb.className = 'advocase-breadcrumb';
          crumb.style.cssText = 'font-size:14px;line-height:21px;color:#606060;' +
            'margin-left:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
          const wrapper = container.querySelector('.record-view-name-wrapper');
          if (wrapper && wrapper.parentElement) {
            wrapper.parentElement.insertBefore(crumb, wrapper);
          } else {
            container.insertBefore(crumb, container.firstChild);
          }
        }
        if (crumb.textContent !== text) { crumb.textContent = text; }
        if (back.style.display !== 'none') {
          back.style.setProperty('display', 'none', 'important');
        }
        const wrapper = container.querySelector('.record-view-name-wrapper') as HTMLElement | null;
        if (wrapper && wrapper.style.marginLeft !== '0px') {
          wrapper.style.marginLeft = '0px';
        }
      });
      // Pagination: grey invalid arrows, count without parentheses,
      // arrows always visible.
      document.querySelectorAll('scrm-pagination').forEach((pager) => {
        const count = pager.querySelector('.pagination-count');
        if (!count) { return; }
        const raw = (count.textContent || '').trim();
        const m = raw.match(/(\d+)\s*-\s*(\d+)\D+(\d+)/);
        if (!m) { return; }
        const first = parseInt(m[1], 10);
        const last = parseInt(m[2], 10);
        const total = parseInt(m[3], 10);
        const noParens = raw.replace(/^\(\s*/, '').replace(/\s*\)$/, '');
        if (count.textContent !== noParens) { count.textContent = noParens; }
        const invalid: Record<string, boolean> = {
          'pagination-first': first <= 1 || total === 0,
          'pagination-previous': first <= 1 || total === 0,
          'pagination-next': last >= total,
          'pagination-last': last >= total
        };
        const glyphs: Record<string, string> = {
          'pagination-first': '\u00AB', 'pagination-previous': '\u2039',
          'pagination-next': '\u203A', 'pagination-last': '\u00BB'
        };
        Object.keys(invalid).forEach((cls) => {
          let btn = pager.querySelector('.' + cls) as HTMLElement | null;
          if (!btn) {
            // Stock hides arrows in load-more mode; old Advocase
            // always showed them. Inject a greyed, disabled copy.
            btn = document.createElement('button');
            btn.className = 'pagination-button ' + cls + ' advocase-pagination-injected';
            btn.textContent = glyphs[cls];
            btn.setAttribute('disabled', 'true');
            btn.style.cssText = 'background:transparent;border:1px solid;' +
              'padding:0 0.3em;margin:0.3em;';
            if (cls === 'pagination-first' || cls === 'pagination-previous') {
              count.parentElement?.insertBefore(btn, count);
            } else {
              count.parentElement?.appendChild(btn);
            }
          }
          grey(btn, invalid[cls]);
        });
      });
    };
    apply();
    new MutationObserver(apply).observe(document.body,
      { childList: true, subtree: true, characterData: true });
  }

  private installAdvocaseCasesFilterCompact(): void {
    if (typeof document === 'undefined') { return; }
    const syncRoute = (): void => {
      const onCases = /^#\/(cases|contacts|knowledge-base|meetings|calls|reports)(\/|\?|$)/.test(window.location.hash);
      document.body.classList.toggle('advocase-cases-route', onCases);
      document.body.classList.toggle('advocase-filter-wide',
        /^#\/(contacts|knowledge-base|meetings|calls|reports)(\/|\?|$)/.test(window.location.hash));
    };
    syncRoute();
    window.addEventListener('hashchange', syncRoute);
    // Angular router navigation does not always fire hashchange,
    // and the extension can load before the route settles: poll
    // so the compact-filter body class is never late (first-open
    // flash of saved-filter/My/Open/Favorites, 2026-12-21).
    setInterval(syncRoute, 250);
    if (document.getElementById('advocase-cases-filter-compact')) { return; }
    const style = document.createElement('style');
    style.id = 'advocase-cases-filter-compact';
    const s = 'body.advocase-cases-route .filter-panel';
    style.textContent = [
      // No saved-filter name/save grid, no My Filters, no
      // My/Open/Favorites special grid (all modules, like prod/OLD)
      // Unscoped on purpose: hiding must apply on first paint,
      // before any route class lands.
      'html body .filter-panel scrm-record-grid,' +
        'html body .filter-panel .filter-select,' +
        'html body .filter-panel .special-field-grid,' +
        'html body .filter-panel .quick-filter-options,' +
        'html body .filter-panel .saved-filters{display:none!important;}',
      // Compact panel: narrower, tight padding, little scrolling
      '@media (min-width:992px){body.advocase-cases-route ' +
        'scrm-panel:has(> .filter-panel){width:min(360px,92vw)!important;' +
        'max-height:calc(100vh - 96px)!important;}}',
      '@media (min-width:992px){body.advocase-filter-wide ' +
        'scrm-panel:has(> .filter-panel){width:min(480px,92vw)!important;}}',
      s + ' .card-header{padding:.6rem 1rem!important;}',
      s + ' .card-body,' + s + ' .filter-body{padding:.6rem 1rem!important;}',
      // Fields stacked one per row, small gaps
      s + ' scrm-field-grid .form-row,' + s + ' scrm-field-grid .row{display:block!important;' +
        'margin:0 0 .55rem 0!important;}',
      s + ' scrm-field-grid .col,' + s + ' scrm-field-grid [class*="col-"]{max-width:100%!important;' +
        'flex:0 0 100%!important;width:100%!important;padding:0!important;}',
      s + ' label{font-size:.85rem!important;margin-bottom:.2rem!important;}',
      s + ' input,' + s + ' .p-multiselect,' + s + ' .form-control{' +
        'min-height:38px!important;font-size:.9rem!important;}',
      // Clear/Search pinned at bottom of panel, prod colours
      s + ' [field-grid-actions]{display:flex!important;gap:.5rem;' +
        'margin-top:.4rem!important;padding-top:.6rem;' +
        'border-top:1px solid #e5e5e5;}',
      s + ' [field-grid-actions] scrm-button{flex:1;}',
      s + ' [field-grid-actions] scrm-button button{width:100%;' +
        'min-height:40px;font-weight:600;}',
      s + ' [field-grid-actions] scrm-button:first-child button{' +
        'background:#fff!important;color:#1a1a1a!important;' +
        'border:1px solid #8a8a8a!important;}',
      s + ' [field-grid-actions] scrm-button:last-child button{' +
        'background:#013366!important;color:#fff!important;' +
        'border:1px solid #013366!important;}'
    ].join('\n');
    document.head.appendChild(style);
    const polish = (): void => {
      document.querySelectorAll('input').forEach((el) => {
        const inp = el as HTMLInputElement;
        if (!inp.placeholder && inp.closest('.global-search,scrm-global-search,header,.top-nav,nav')) {
          inp.placeholder = 'Search...';
        }
      });
    };
    polish();
    new MutationObserver(polish).observe(document.body,
      { childList: true, subtree: true });
  }

  // Record screens: stock 8.10 renders field labels ALL CAPS
  // ("DATE OF COMMUNICATION"); OLD Advocase showed title case
  // ("Date of Communication"). CSS text-transform cannot fix this
  // (capitalize leaves the other letters uppercase), so rewrite the
  // label text. Acronyms staff know stay uppercase. Only all-caps
  // labels are touched, each once (data flag), so inline editing and
  // already-correct labels are untouched. If stock selectors change
  // on upgrade this simply stops matching and labels stay stock.
  private installAdvocaseRecordLabels(): void {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
      return;
    }
    if ((window as any).__advocaseRecordLabels) { return; }
    (window as any).__advocaseRecordLabels = true;
    const keep = new Set(['OASQ', 'ASQ', 'CLBC', 'GSA', 'ID', 'KB']);
    const polish = (): void => {
      const hash = window.location.hash || '';
      const onMeetings = /^#\/meetings(\/|\?|$)/.test(hash);
      const onMeetingsEdit = /^#\/meetings\/edit(\/|\?|$)/.test(hash);
      const onCalls = /^#\/calls(\/|\?|$)/.test(hash);
      document.querySelectorAll(
        '.field-layout-field-label-wrapper label,' +
        ' .field-layout-field-label-wrapper .dynamic-label,' +
        ' .panel-title .title, .dynamic-label'
      ).forEach((el) => {
        const node = el as HTMLElement;
        const text = (node.textContent || '').trim();
        if (!text) { return; }
        // Mappings run before the once-only flag: the title-case
        // pass may flag a label during a route transition, before
        // the meetings hash is visible to this observer.
        // Communications parent field: stock label is "Account"
        // (CSS-uppercased to ACCOUNT); OLD edit says "Related to",
        // OLD record says "Accounts". Date: OLD edit "Start Date",
        // OLD record "Date of Communication & Time".
        if (onMeetings && text === 'Account') {
          node.dataset.advocaseLabel = '1';
          node.style.textTransform = 'none';
          node.textContent = onMeetingsEdit ? 'Related to' : 'Accounts';
          return;
        }
        if (onMeetingsEdit && text === 'Date Of Communication & Time') {
          node.dataset.advocaseLabel = '1';
          node.textContent = 'Start Date';
          return;
        }
        // Calls parent field: stock label is "Account"
        // (CSS-uppercased to ACCOUNT); OLD Create/Edit says
        // "Related to:" and the list/filter say "Related to".
        if (onCalls && text === 'Account') {
          node.dataset.advocaseLabel = '1';
          node.style.textTransform = 'none';
          node.textContent = 'Related to';
          return;
        }
        // Calls assignee: NEW stock label is "Assign To";
        // OLD Create/Edit/list say "Assigned to".
        if (onCalls && text === 'Assign To') {
          node.dataset.advocaseLabel = '1';
          node.textContent = 'Assigned to';
          return;
        }
        // Final parity: small words stay lowercase like OLD
        // ("Date of Communication", "City for Case"), including
        // labels an earlier polish pass already title-cased.
        if (/ (Of|For|The|And|Or|To) /.test(text)) {
          node.dataset.advocaseLabel = '1';
          node.textContent = text.replace(/ (Of|For|The|And|Or|To) /g,
            (m) => m.toLowerCase());
          return;
        }
        // Communication with no related account: stock label stays
        // "RELATED TO" caps; OLD record says "Accounts", edit
        // "Related to" (same mapping as the Account label above).
        if (onMeetings && text.toUpperCase() === 'RELATED TO') {
          // Guard: 'Related to' also uppercases to 'RELATED TO';
          // rewriting it on every mutation looped the observer
          // and hung Meetings create/record (parity3, 2026-12-22).
          const target = onMeetingsEdit ? 'Related to' : 'Accounts';
          if (text !== target) {
            node.dataset.advocaseLabel = '1';
            node.style.textTransform = 'none';
            node.textContent = target;
          }
          return;
        }
        if (onMeetingsEdit &&
            text === 'Date of Communication & Time') {
          node.dataset.advocaseLabel = '1';
          node.textContent = 'Start Date';
          return;
        }
        if (onMeetings && text === 'Assigned to') {
          node.dataset.advocaseLabel = '1';
          node.textContent = 'Assign to';
          return;
        }
        if (onCalls && text === 'Assign to') {
          node.dataset.advocaseLabel = '1';
          node.textContent = 'Assigned to';
          return;
        }
        // Cases record assignee: stock "Assign To", OLD "Assign to"
        // (Calls already mapped to "Assigned to" above).
        if (text === 'Assign To') {
          node.dataset.advocaseLabel = '1';
          node.textContent = 'Assign to';
          return;
        }
        // Stock modern label; OLD wording is "Assign to" (filter
        // already gets it from custom language LBL_ASSIGNED_TO).
        if (text === 'Assigned To') {
          node.dataset.advocaseLabel = '1';
          node.textContent = 'Assign to';
          return;
        }
        if (node.dataset.advocaseLabel) { return; }
        if (text !== text.toUpperCase() || !/[A-Z]/.test(text)) { return; }
        node.dataset.advocaseLabel = '1';
        const small = new Set(['of', 'for', 'the', 'and', 'or', 'to']);
        node.textContent = text.split(/(\s+)/).map((word, i) =>
          keep.has(word.replace(/[^A-Z]/g, ''))
            ? word
            : (i > 0 && small.has(word.toLowerCase())
              ? word.toLowerCase()
              : word.charAt(0) + word.slice(1).toLowerCase())
        ).join('');
      });
    };
    polish();
    new MutationObserver(polish).observe(document.body,
      { childList: true, subtree: true });
  }

  // Calls record subpanels: OLD Advocase shows the Contacts / Users /
  // Leads tables already open under the record (dark-blue headers).
  // Stock 8.10 shows only a "Relationships" bar with count cards;
  // each table appears only after clicking its card, and the fourth
  // card (Security Groups, which OLD does not show on Calls) renders
  // as a lock icon with no label. On a Calls record, open the first
  // three subpanels once (closing one with its x is respected -- the
  // data flag stops us reopening it), hide the fourth card, and
  // recolour the stock purple card text BC Gov blue. If stock markup
  // changes on upgrade this simply stops matching and the record
  // falls back to stock collapsed Relationships.
  private installAdvocaseCallsSubpanels(): void {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
      return;
    }
    if ((window as any).__advocaseCallsSubpanels) { return; }
    (window as any).__advocaseCallsSubpanels = true;
    const doneFor = new Set<string>();
    const sleep = (ms: number): Promise<void> =>
      new Promise((resolve) => setTimeout(resolve, ms));
    const cards = (): HTMLElement[] => Array.from(
      document.querySelectorAll('.sub-panel-banner .insight-panel-card')
    ) as HTMLElement[];
    const run = async (hash: string): Promise<void> => {
      // Wait for the record to finish loading, then open the
      // subpanels, checking the active state of each card and
      // retrying. Clicking during load, or all at once, opens
      // the wrong subpanel / loses tables (verified live
      // 2026-12-21 in the local runtime).
      await sleep(6000);
      for (let round = 0; round < 4; round++) {
        if ((window.location.hash || '') !== hash) { return; }
        const active = cards().map((c) =>
          c.classList.contains('sub-panel-banner-button-active'));
        if (active[0] && active[1] && active[2] && !active[3]) { break; }
        for (let index = 0; index < 3; index++) {
          const card = cards()[index];
          if (card && !card.classList.contains(
              'sub-panel-banner-button-active')) {
            card.click();
            await sleep(4000);
          }
        }
        // Toggle Security Groups off if it opened instead
        // (OLD does not show it on Calls).
        const fourthCard = cards()[3];
        if (fourthCard && fourthCard.classList.contains(
            'sub-panel-banner-button-active')) {
          fourthCard.click();
          await sleep(2000);
        }
      }
      const fourth = cards()[3];
      if (fourth) {
        const col = fourth.closest(
          '.sub-panel-banner-body-table-col') as HTMLElement | null;
        if (col) { col.style.display = 'none'; }
      }
    };
    const open = (): void => {
      const hash = window.location.hash || '';
      if (!/^#\/calls\/record\//.test(hash)) { return; }
      if (!document.getElementById('advocase-calls-subpanels-style')) {
        const style = document.createElement('style');
        style.id = 'advocase-calls-subpanels-style';
        style.textContent =
          '.sub-panel-banner .insight-panel-card,' +
          '.sub-panel-banner .insight-panel-card *{' +
          'color:#013366!important;}';
        document.head.appendChild(style);
      }
      const fourth = cards()[3];
      if (fourth) {
        const col = fourth.closest(
          '.sub-panel-banner-body-table-col') as HTMLElement | null;
        if (col) { col.style.display = 'none'; }
      }
      if (cards().length >= 3 && !doneFor.has(hash)) {
        doneFor.add(hash);
        void run(hash);
      }
    };
    open();
    new MutationObserver(open).observe(document.body,
      { childList: true, subtree: true });
  }

  // Final combined parity (2026-12-21 action batches): Reports,
  // Knowledge Base, Meetings and Cases/Contacts record views look
  // and behave like OLD Advocase. Advocase only; every selector was
  // verified in the live NEW runtime DOM. If stock markup changes
  // on upgrade, each piece simply stops matching and stock returns
  // -- cosmetic fallback, nothing breaks.
  private installAdvocaseFinalParity(): void {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
      return;
    }
    if ((window as any).__advocaseFinalParity) { return; }
    (window as any).__advocaseFinalParity = true;

    if (!document.getElementById('advocase-final-parity')) {
      const style = document.createElement('style');
      style.id = 'advocase-final-parity';
      style.textContent = [
        // Subpanels bar: dark blue like OLD, white cards below it
        'html body .sub-panel-banner .accordion-header.card-header{' +
          'background:#013366!important;background-color:#013366!important;' +
          'color:#fff!important;border:none!important;}',
        'html body .sub-panel-banner .sub-panel-banner-header,' +
          'html body .sub-panel-banner .sub-panel-banner-header *{' +
          'color:#fff!important;background:transparent!important;}',
        'html body .sub-panel-banner .insight-panel-card{' +
          'background:#fff!important;background-color:#fff!important;' +
          'border:1px solid #c9ced6!important;border-radius:8px;' +
          'padding:.7rem 1rem!important;cursor:pointer;}',
        'html body .sub-panel-banner .insight-panel-card *{' +
          'color:#013366!important;}',
        'html body .sub-panel-banner .insight-panel-card' +
          '.sub-panel-banner-button-active{' +
          'border-color:#013366!important;' +
          'box-shadow:inset 0 -3px 0 #013366!important;}',
        // Record Actions -> white "More Actions" like OLD
        'html body button.dropdown-toggle.button-group-button' +
          '.settings-button.advocase-more-actions{' +
          'background:#fff!important;background-color:#fff!important;' +
          'color:#1a1a1a!important;border:1px solid #8a8a8a!important;' +
          'border-radius:6px;box-shadow:none!important;}',
        // Parity2 (2026-12-21, Karim side-by-side): OLD button
        // order is More Actions LEFT, Edit RIGHT on every record.
        'html body .record-view-actions scrm-button-group>div{' +
          'display:flex!important;gap:.5rem;align-items:center;}',
        'html body .record-view-actions scrm-dropdown-button{' +
          'order:-1!important;}',
        // OLD dropdown: white menu, dark text, grey hover
        // (stock 8.10 is dark blue with white text).
        'html body .dropdown-menu.show{background:#fff!important;' +
          'background-color:#fff!important;color:#1a1a1a!important;' +
          'border:1px solid #c9ced6!important;border-radius:6px;' +
          'box-shadow:0 6px 18px rgba(0,0,0,.18)!important;' +
          'padding:.35rem 0!important;min-width:190px;}',
        'html body .dropdown-menu.show .dropdown-item{' +
          'background:#fff!important;color:#1a1a1a!important;' +
          'padding:.55rem 1.1rem!important;font-size:.95rem;}',
        'html body .dropdown-menu.show .dropdown-item:hover,' +
          'html body .dropdown-menu.show .dropdown-item:focus{' +
          'background:#e9ecef!important;color:#1a1a1a!important;}',
        // OLD subpanels (Cases/Contacts/KB): dark Subpanels bar,
        // then BIG white cards below it (icon, name, Total, count),
        // not small chips inside the bar. Cards live inside the
        // accordion header in stock markup, so wrap them onto
        // their own white row under the dark bar.
        'html body .sub-panel-banner .accordion-header.card-header{' +
          'padding:0!important;background:linear-gradient(to bottom,' +
          '#013366 0,#013366 54px,#fff 54px,#fff 100%)!important;}',
        'html body .sub-panel-banner .accordion-header>.d-flex{' +
          'flex-wrap:wrap!important;}',
        'html body .sub-panel-banner .sub-panel-banner-header{' +
          'height:54px;align-items:center!important;' +
          'padding:0 1.1rem!important;font-size:1.05rem;' +
          'font-weight:700;}',
        'html body .sub-panel-banner .accordion-header' +
          ' .justify-content-end{flex:1 1 100%!important;}',
        'html body .sub-panel-banner .row.insight-panel{' +
          'display:flex!important;flex-wrap:nowrap;gap:1rem;' +
          'padding:1.1rem;margin:0!important;width:100%;}',
        'html body .sub-panel-banner .insight-panel-card{' +
          'flex:1 1 0!important;max-width:500px;min-height:108px;' +
          'position:relative;' +
          'margin:0!important;text-align:left!important;}',
        'html body .sub-panel-banner .insight-panel-card::after{' +
          'content:"Total";position:absolute;left:1rem;bottom:.8rem;' +
          'color:#606060;font-size:.85rem;}',
        'html body .sub-panel-banner .insight-panel-card' +
          ' .statistics-sidebar-widget-row{justify-content:flex-start!important;' +
          'align-items:flex-start!important;}',
        'html body .sub-panel-banner .insight-panel-card' +
          ' .widget-entry-icon{background:#255A90;border-radius:8px;' +
          'padding:.55rem;display:inline-flex;margin-bottom:.4rem;}',
        'html body .sub-panel-banner .insight-panel-card' +
          ' .widget-entry-icon svg{filter:brightness(0) invert(1);}',
        'html body .sub-panel-banner .insight-panel-card' +
          ' .sub-panel-banner-button-title{font-size:1.05rem!important;' +
          'font-weight:700!important;color:#1a1a1a!important;}',
        'html body .sub-panel-banner .insight-panel-card' +
          ' .sub-panel-banner-value,html body .sub-panel-banner' +
          ' .insight-panel-card .widget-entry-value{position:absolute;' +
          'right:1rem;bottom:.55rem;font-size:1.25rem!important;' +
          'font-weight:700!important;color:#1a1a1a!important;}',
        // OLD Communications/Calls: NO Subpanels bar or cards at
        // all, just the open tables with dark headers. Hide the
        // banner header (cards inside it); tables stay.
        'body.advocase-open-subpanels .sub-panel-banner{' +
          'display:none!important;}',
        // OLD list rows: whole row clickable, pointer cursor.
        'html body table tbody tr.cdk-row{cursor:pointer;}',
        // Knowledge Base Categories Create/Link: white buttons
        'html body .subpanel-aok_knowledgebase_categories' +
          ' .btn-outline-light{background:#fff!important;' +
          'background-color:#fff!important;color:#013366!important;' +
          'border:1px solid #8a8a8a!important;}',
        // Expanded subpanel Create/Link: white like OLD, not
        // pale outline-on-dark (looks disabled in stock).
        'html body .sub-panel .btn-outline-light,' +
          'html body .card.panel-card .btn-outline-light{' +
          'background:#fff!important;background-color:#fff!important;' +
          'color:#013366!important;border:1px solid #8a8a8a!important;}',
        // No flash of open tables while default-closing runs.
        'body.advocase-subpanels-closing .card.panel-card' +
          '[class*="subpanel-"]{display:none!important;}',
        // Parity5: OLD never shows Activities/History. Their
        // cards are hidden in apply(), but a saved-open
        // Activities subpanel renders its table seconds after
        // load, after the closing pass -- hide the panels
        // permanently so late rendering cannot show them.
        'html body .card.panel-card.subpanel-activities,' +
          'html body .card.panel-card.subpanel-history' +
          '{display:none!important;}'
      ].join('\n');
      document.head.appendChild(style);
    }

    const doneFor = new Set<string>();
    const sleep = (ms: number): Promise<void> =>
      new Promise((resolve) => setTimeout(resolve, ms));
    const titleCase = (s: string): string => s.toLowerCase()
      .replace(/\b[a-z]/g, (c) => c.toUpperCase());

    // Auto-open one subpanel card (Meetings Contacts, KB Categories)
    // like OLD, once per record; closing it is respected.
    const autoOpen = async (hash: string): Promise<void> => {
      await sleep(3500);
      for (let round = 0; round < 3; round++) {
        if ((window.location.hash || '') !== hash) { return; }
        const card = document.querySelector(
          '.sub-panel-banner .insight-panel-card') as HTMLElement | null;
        if (!card) { await sleep(2000); continue; }
        if (card.classList.contains('sub-panel-banner-button-active')) {
          return;
        }
        card.click();
        await sleep(3000);
        if (card.classList.contains('sub-panel-banner-button-active')) {
          return;
        }
      }
    };

    // Reports classic iframe: dark bars, title-case labels, Edit
    // button beside white More Actions, Scheduled Reports open,
    // Security Groups + ALL tab hidden, blue tree links, OLD tabs,
    // Cancel (white) before Save. Selectors verified live.
    const fixReportsFrame = (frame: HTMLIFrameElement): void => {
      try {
        const doc = frame.contentDocument;
        if (!doc || !doc.body) { return; }
        if ((frame.src || '').indexOf('module=AOR_Reports') === -1 &&
            doc.URL.indexOf('module=AOR_Reports') === -1) { return; }
        if (!doc.getElementById('advocase-reports-parity')) {
          const st = doc.createElement('style');
          st.id = 'advocase-reports-parity';
          st.textContent = [
            'body .panel-heading,body .panel-heading-collapse,' +
              'body div.panel-heading.panel-heading-collapse,' +
              '#whole_subpanel_aor_scheduled_reports_aor_reports' +
              ' .panel-heading{background:#013366!important;' +
              'background-color:#013366!important;' +
              'background-image:none!important;color:#fff!important;}',
            'body .panel-heading a,body .panel-heading *{' +
              'color:#fff!important;background:transparent!important;' +
              'background-color:transparent!important;}',
            'body .label{text-transform:none!important;' +
              'background:transparent!important;' +
              'background-color:transparent!important;' +
              'color:#1a1a1a!important;}',
            '#whole_subpanel_securitygroups{display:none!important;}',
            '#All_sp_tab{display:none!important;}',
            '#tab-actions .dropdown-menu{background:#fff!important;' +
              'background-color:#fff!important;' +
              'border:1px solid #c9ced6!important;}',
            '#tab-actions .dropdown-menu a,#tab-actions .dropdown-menu input{' +
              'color:#013366!important;background:#fff!important;}',
            '#fieldTree a,#fieldTreeLeafs a{color:#255A90!important;}',
            '.tab-togglers .tab-toggler a{background:transparent!important;' +
              'color:#013366!important;text-decoration:underline!important;' +
              'border:none!important;}',
            '#CANCEL{background:#fff!important;' +
              'background-color:#fff!important;color:#1a1a1a!important;' +
              'border:1px solid #8a8a8a!important;}'
          ].join('\n');
          doc.head.appendChild(st);
        }
        const w = doc.defaultView as any;
        // ACTIONS -> More Actions (white), BASIC -> Basic
        const toggle = doc.querySelector(
          '#tab-actions .dropdown-toggle') as HTMLElement | null;
        if (toggle && (toggle.textContent || '').trim() === 'ACTIONS') {
          toggle.textContent = 'More Actions';
          toggle.style.cssText = 'background:#fff!important;' +
            'background-color:#fff!important;color:#1a1a1a!important;' +
            'border:1px solid #8a8a8a;border-radius:6px;' +
            'padding:.45rem 1rem;font-weight:700;' +
            'text-transform:none!important;';
        }
        const basic = doc.getElementById('tab0');
        if (basic && (basic.textContent || '').trim()
            .toUpperCase() === 'BASIC') {
          basic.textContent = 'Basic';
          (basic as HTMLElement).style.setProperty(
            'text-transform', 'none', 'important');
        }
        // Standalone dark-blue Edit beside More Actions (the EDIT
        // button restored in custom detailviewdefs starts life
        // inside the dropdown; move the real element out so its
        // stock click behaviour is preserved).
        const editBtn = doc.getElementById('edit_button');
        const tabActions = doc.getElementById('tab-actions');
        if (editBtn && tabActions && toggle &&
            editBtn.parentElement !== tabActions) {
          editBtn.style.cssText = 'background:#013366!important;' +
            'color:#fff!important;border:1px solid #013366;' +
            'border-radius:6px;padding:.45rem 1.2rem;' +
            'font-weight:700;cursor:pointer;' +
            'text-transform:none!important;';
          (tabActions as HTMLElement).style.cssText =
            'display:flex;gap:.5rem;align-items:center;';
          tabActions.appendChild(editBtn);
        }
        // Scheduled Reports open like OLD, once per page load;
        // closing it afterwards is respected.
        if (w && !w.__advocaseScheduledOpened) {
          const sched = doc.getElementById(
            'subpanel_title_aor_scheduled_reports_aor_reports');
          if (sched) {
            w.__advocaseScheduledOpened = true;
            if (sched.classList.contains('collapsed')) {
              setTimeout(() => sched.click(), 600);
            }
          }
        }
        // Create/Edit: Cancel (white) before Save like OLD;
        // Fields/Conditions/Charts title case.
        const save = doc.getElementById('SAVE');
        const cancel = doc.getElementById('CANCEL');
        if (save && cancel && save.parentElement &&
            cancel.parentElement === save.parentElement &&
            save.compareDocumentPosition(cancel) &
              Node.DOCUMENT_POSITION_FOLLOWING) {
          save.parentElement.insertBefore(cancel, save);
        }
        doc.querySelectorAll('.tab-togglers .tab-toggler a')
          .forEach((a) => {
            const t = (a.textContent || '').trim();
            if (t && t === t.toUpperCase()) {
              a.textContent = titleCase(t);
            }
          });
      } catch (e) { /* stock Reports screen stays */ }
    };

    const apply = (): void => {
      const hash = window.location.hash || '';
      document.body.classList.toggle('advocase-open-subpanels',
        /^#\/(meetings|calls)\/record\//.test(hash));
      // Relationships -> Subpanels; hide Activities/History cards
      // (OLD does not show them; definitions stay, only the chips
      // are hidden -- trimming definitions caused a TypeError);
      // card titles title case like OLD.
      document.querySelectorAll('.sub-panel-banner-header')
        .forEach((h) => {
          if ((h.textContent || '').trim() === 'Relationships') {
            h.textContent = 'Subpanels';
          }
        });
      document.querySelectorAll('.sub-panel-banner .insight-panel-card')
        .forEach((card) => {
          const title = card.querySelector(
            '.sub-panel-banner-button-title') as HTMLElement | null;
          if (!title) { return; }
          const t = (title.textContent || '').trim();
          const up = t.toUpperCase();
          if (up === 'ACTIVITIES' || up === 'HISTORY') {
            (card as HTMLElement).style.display = 'none';
            const col = card.closest(
              '.sub-panel-banner-body-table-col') as HTMLElement | null;
            if (col) { col.style.display = 'none'; }
          } else if (t) {
            // OLD Cases card order: Contacts, Attachments,
            // Communications (stock 8.10 reverses it).
            if (/^#\/cases\/record\//.test(hash)) {
              const order: { [k: string]: string } = {
                'CONTACTS': '1', 'ATTACHMENTS': '2',
                'COMMUNICATIONS': '3'
              };
              if (order[up]) {
                (card as HTMLElement).style.order = order[up];
              }
            }
            title.style.textTransform = 'none';
            if (title.textContent !== titleCase(t)) {
              title.textContent = titleCase(t);
            }
          }
        });
      // Record Actions -> More Actions (white, OLD wording).
      document.querySelectorAll(
        'button.dropdown-toggle.button-group-button.settings-button'
      ).forEach((btn) => {
        if ((btn.textContent || '').trim() === 'Actions') {
          btn.textContent = 'More Actions';
          btn.classList.add('advocase-more-actions');
        }
      });
      // Knowledge Base list heading capital B like OLD.
      if (/^#\/knowledge-base(\/|\?|$)/.test(hash)) {
        document.querySelectorAll('.list-view-title').forEach((el) => {
          if ((el.textContent || '').trim().toUpperCase() ===
              'KNOWLEDGE BASE' &&
              (el.textContent || '').trim() !== 'Knowledge Base') {
            (el as HTMLElement).style.setProperty(
              'text-transform', 'none', 'important');
            el.textContent = 'Knowledge Base';
          }
        });
      }
      // KB record: OLD shows the big Categories card closed;
      // stock/final-parity opened the table. Close once per
      // record; reopening by clicking the card is respected.
      if (/^#\/knowledge-base\/record\//.test(hash) &&
          !doneFor.has('kb-close-' + hash)) {
        const card = document.querySelector(
          '.sub-panel-banner .insight-panel-card') as HTMLElement | null;
        if (card && card.classList.contains(
            'sub-panel-banner-button-active')) {
          doneFor.add('kb-close-' + hash);
          setTimeout(() => card.click(), 800);
        } else if (card) {
          doneFor.add('kb-close-' + hash);
        }
      }
      // Parity5 close hidden active cards too (Activities/
      // History): skipping display:none cards left a
      // saved-open Activities table to render late.
      // Cases/Contacts record: OLD subpanels are closed by
      // default -- cards only, table appears when a card is
      // clicked. Stock 8.10 opens every table. Close the
      // active cards once per record (sequentially, verified
      // live); reopening by clicking a card is respected.
      // Communications/Calls stay open: OLD shows those tables.
      if (/^#\/(cases|contacts)\/record\//.test(hash) &&
          !doneFor.has('close-subpanels-' + hash)) {
        const cards = Array.from(document.querySelectorAll(
          '.sub-panel-banner .insight-panel-card')) as HTMLElement[];
        if (cards.length) {
          doneFor.add('close-subpanels-' + hash);
          document.body.classList.add('advocase-subpanels-closing');
          setTimeout(() => document.body.classList.remove(
            'advocase-subpanels-closing'), 9000);
          void (async (): Promise<void> => {
            await sleep(1200);
            for (let round = 0; round < 3; round++) {
              if ((window.location.hash || '') !== hash) { return; }
              const active = (Array.from(document.querySelectorAll(
                '.sub-panel-banner .insight-panel-card'
              )) as HTMLElement[]).filter((c) =>
                c.classList.contains('sub-panel-banner-button-active'));
              if (!active.length) {
                document.body.classList.remove(
                  'advocase-subpanels-closing');
                return;
              }
              for (const card of active) {
                card.click();
                await sleep(900);
              }
            }
          })();
        }
      }
      // Meetings/KB record: subpanel table already open like OLD.
      if (/^#\/meetings\/record\//.test(hash) &&
          !doneFor.has(hash) &&
          document.querySelector('.sub-panel-banner .insight-panel-card')) {
        doneFor.add(hash);
        void autoOpen(hash);
      }
      // Parity3 (2026-12-22 exhaustive traversal): OLD list
      // text size, filter font leak, footer casing, purple
      // subpanel links, CreateLink label, Actions header,
      // icon-only row button labels.
      if (!document.getElementById('advocase-parity3')) {
        const st = document.createElement('style');
        st.id = 'advocase-parity3';
        st.textContent =
          'table tbody td,table thead th{font-size:16px!important}' +
          '.list-view-title{font-size:36px!important}' +
          '.filter-panel input,.filter-panel select,' +
          '.filter-panel .ng-select,.filter-panel .ng-placeholder' +
          '{font-family:inherit!important}' +
          'footer a,.footer a{text-transform:none!important}' +
          '.sub-panel-banner a,.insight-panel a' +
          '{color:#255a90!important}';
        document.head.appendChild(st);
      }
      document.querySelectorAll('a,button,span').forEach((el) => {
        if ((el.textContent || '').trim() === 'CreateLink') {
          el.textContent = 'Create Link';
        }
      });
      document.querySelectorAll('table thead th').forEach((th) => {
        if (!(th.textContent || '').trim() &&
            th.closest('table')?.querySelector(
              'tbody tr td:last-child button')) {
          th.textContent = 'Actions';
        }
      });
      document.querySelectorAll(
        'table tbody tr td:last-child button').forEach((b) => {
        const btn = b as HTMLElement;
        if (!btn.getAttribute('aria-label') &&
            !(btn.textContent || '').trim()) {
          const icon = btn.querySelector(
            '[class*="phone"],[class*="call"]') ? 'Log Call'
            : 'Create Document';
          btn.setAttribute('aria-label', icon);
          btn.setAttribute('title', icon);
        }
      });
      // Reports classic iframe.
      document.querySelectorAll('iframe').forEach((f) => {
        const frame = f as HTMLIFrameElement;
        fixReportsFrame(frame);
        if (!frame.dataset.advocaseReportsParity) {
          frame.dataset.advocaseReportsParity = '1';
          frame.addEventListener('load', () => fixReportsFrame(frame));
        }
      });
    };
    // OLD: clicking anywhere on a list row opens the record.
    // Stock 8.10 only the name link works. Delegate: row click
    // (not checkbox/link/button/input) clicks the record link.
    if (!(window as any).__advocaseRowClick) {
      (window as any).__advocaseRowClick = true;
      document.addEventListener('click', (ev) => {
        const t = ev.target as HTMLElement;
        if (!t || !t.closest) { return; }
        if (t.closest('a,button,input,select,textarea,label,' +
            '.checkbox-container,.dropdown-menu')) { return; }
        const row = t.closest('table tbody tr.cdk-row') as HTMLElement | null;
        if (!row) { return; }
        const link = row.querySelector(
          'a[href*="/record/"]') as HTMLAnchorElement | null;
        if (link) { link.click(); }
      }, true);
    }
    apply();
    let scheduled = false;
    const observer = new MutationObserver(() => {
      if (scheduled) { return; }
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        apply();
      });
    });
    observer.observe(document.body, {childList: true, subtree: true});
    setInterval(apply, 2000);
  }
}

