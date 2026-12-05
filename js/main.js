// Entry point. GSAP, Barba and Anime.js are loaded as globals by the page.
import './report.js'; // first, so it hears about anything that goes wrong in the rest
import { firstPageShown, transitions } from './transitions.js';
import { initStars } from './stars.js';
import { FADE_MS, silenceAll } from './music.js';
import { breathe, preloadPageCode, protectImages, safely, showButtonPresses, syncHead } from './utils.js';
// Each page module exports init(main) and cleanup(), keyed by its data-barba-namespace. They are
// loaded when needed rather than with this file, so a page's first visit doesn't wait for the
// others' code: the card needs a small part of what the philosophy page and the journey do. The
// build has each page fetch its own module alongside this one (modulepreload, build.mjs), and the
// pages a page links to have theirs fetched ahead with them, but not run (prefetchLinkedPages).
const pages = {
    home: () => import('./pages/home.js'),
    philosophy: () => import('./pages/philosophy.js'),
    about: () => import('./pages/about.js'),
    journey: () => import('./pages/journey.js'),
    notfound: () => import('./pages/not-found.js'),
};
// The pages with music of their own: the music box on the philosophy page, the journey's player
const MUSIC_PAGES = new Set(['philosophy', 'journey']);
// The address of each page a link can lead to -> its namespace, for fetching its code ahead
const PAGE_AT = { '/': 'home', '/philosophy': 'philosophy', '/about': 'about', '/journey': 'journey' };

const loading = new Map(); // namespace -> the promise of its module
const ready = new Map(); // namespace -> its module, once loaded

/** Loads a page's module once, however often it is asked for. One that failed to arrive is tried again next time. */
function loadPage(namespace) {
    if (!loading.has(namespace)) {
        const load = pages[namespace]().then(
            (page) => {
                ready.set(namespace, page);
                return page;
            },
            (error) => {
                loading.delete(namespace);
                throw error;
            },
        );
        loading.set(namespace, load);
    }
    return loading.get(namespace);
}

// The scripts are here: the page's cover on the first load is the entrance's to lift now, or,
// without the libraries, the page shows as it is (`.scripts-started` in css/styles.css). If they
// came so late that the stylesheet has shown the page already, it stays as it is.
const firstMain = document.querySelector('main');
if (firstMain && parseFloat(getComputedStyle(firstMain).opacity) > 0) {
    firstPageShown();
    // Read by the stylesheet and the about page, so what is already showing isn't hidden to be
    // built again; the next page moved to is no longer this one (below).
    document.documentElement.classList.add('first-page-shown');
}
document.documentElement.classList.add('scripts-started');

safely('star field', initStars);
safely('image protection', protectImages);
safely('button presses', showButtonPresses);

/**
 * Starts a page. One that fails to start is reported, and its content is shown as it is (see
 * `.no-animation` in css/styles.css), since what would have revealed it may not have run; the
 * next page starts afresh. A failure here mustn't reach Barba either, or the move would stop halfway.
 */
async function startPage(namespace, main) {
    document.documentElement.classList.remove('no-animation');
    // One frame first, so the move's animations are under way (on the browser's compositor, see
    // js/transitions.js) before the page's setup takes the thread: started after it, "Hi" came up
    // late. And another between running the page's code and starting the page.
    await breathe();
    const started = await safely(`${namespace} page`, async () => {
        const page = await loadPage(namespace);
        await breathe();
        // Left already, while its code was still arriving: the next page is the one to start
        if (!main.isConnected) return true;
        await page.init(main);
        return true;
    });
    if (!started && main.isConnected) document.documentElement.classList.add('no-animation');
}

if (!window.gsap || !window.anime) {
    // An animation library didn't arrive, and nothing else reveals what the stylesheet hides
    // for them: show the pages as they are (see `.no-animation` in css/styles.css).
    document.documentElement.classList.add('no-animation');
} else if (!window.barba) {
    // Without Barba the links load whole pages, so the one page there is gets initialised here.
    const main = document.querySelector('main');
    if (main.dataset.barbaNamespace in pages) startPage(main.dataset.barbaNamespace, main);
} else {
    // A dialogue box closes with a fade, which the overlay would wipe over: the outgoing page's go at once.
    // They are removed with their page, so nothing takes the class off again.
    barba.hooks.before(() => document.querySelectorAll('.rpg-dialog').forEach((box) => box.classList.add('is-leaving')));
    barba.hooks.before(() => document.documentElement.classList.remove('first-page-shown'));
    barba.hooks.afterLeave(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    barba.hooks.afterEnter(({ next }) => syncHead(next.html));
    // Barba only starts a transition once it has the page it leads to, so a click would sit
    // through the download before anything moved. The pages a page links to are fetched ahead.
    barba.hooks.after(prefetchLinkedPages);
    silenceSilentPages();

    holdAddressDuringMoves();

    barba.init({
        preventRunning: true,
        transitions,
        // Barba runs view hooks on the first load too, so this is the only place pages are initialised.
        views: Object.keys(pages).map((namespace) => ({
            namespace,
            afterEnter({ next }) {
                startPage(namespace, next.container); // not awaited: Barba goes on as it always did
            },
            afterLeave() {
                // A page whose code never arrived started nothing, so has nothing to clean up
                const page = ready.get(namespace);
                if (page) safely(`${namespace} page cleanup`, page.cleanup);
            },
        })),
    });
    prefetchLinkedPages();
}

/**
 * Makes sure nothing is heard on a page without music. Each page stops its own as it is left,
 * fading it out (js/music.js, js/journey-music.js); this is the guard behind that, should a fade's
 * timer be held up or a page's cleanup fail. It waits for the fade to finish, and a move begun
 * meanwhile calls it off, so it never cuts into music the next page has started. A page put away
 * (another site opened, an in-app browser closed, the back/forward cache) is silenced at once;
 * the music stays switched on and comes back with the page.
 */
function silenceSilentPages() {
    let timer = null;
    barba.hooks.before(() => clearTimeout(timer));
    barba.hooks.after(({ next }) => {
        if (!MUSIC_PAGES.has(next.namespace)) timer = setTimeout(silenceAll, FADE_MS + 100);
    });
    window.addEventListener('pagehide', silenceAll);
}

/**
 * Barba changes the address the moment a link is pressed. In-app browsers (Instagram's, on
 * Android) answer every new address by growing their header, which pushes the whole page down
 * while it is still in view, and it shows. So during a page move the address is held back and
 * set once the outgoing page is covered (afterLeave: the overlay is up, or the page has faded),
 * when the header can grow out of sight. The address ends up the same; it is set 0.6 s later.
 */
function holdAddressDuringMoves() {
    let holding = false;
    const held = []; // [the history method, its arguments], each asked for while holding, in order
    const release = () => {
        holding = false;
        for (const [method, args] of held.splice(0)) method.apply(history, args);
    };
    for (const name of ['pushState', 'replaceState']) {
        const method = history[name];
        history[name] = function (...args) {
            if (!holding) return method.apply(this, args);
            held.push([method, args]);
        };
    }
    // Every move starts in barba.go, whether from a link or from a script (goTo in js/utils.js)
    const go = barba.go;
    barba.go = function (...args) {
        holding = true;
        const moving = go.apply(this, args);
        // A move Barba turned down (the same page, one already running) changes nothing; let go at once
        if (!moving?.then) release();
        else moving.then(release, release);
        return moving;
    };
    barba.hooks.afterLeave(release);
}

/** Fetches the site's other pages that the current one links to, and their code, once the browser has a quiet moment. */
function prefetchLinkedPages() {
    // Not for a visitor who asked their browser to spare their data, nor on a connection too slow to
    // carry more than the page itself. (Browsers that don't say are taken to be fine.)
    const { saveData, effectiveType } = navigator.connection ?? {};
    if (saveData || /2g/.test(effectiveType)) return;
    const fetchPages = () => {
        for (const link of document.querySelectorAll('main a[href]')) {
            if (link.origin !== location.origin || link.pathname === location.pathname) continue;
            barba.prefetch(link.href);
            // Fetched, not run: most visitors never open every page the card links to
            if (PAGE_AT[link.pathname]) preloadPageCode(PAGE_AT[link.pathname]);
        }
    };
    // The pages' animations leave few quiet moments, so it waits for one no longer than two seconds.
    if (window.requestIdleCallback) requestIdleCallback(fetchPages, { timeout: 2000 });
    else setTimeout(fetchPages, 200);
}
