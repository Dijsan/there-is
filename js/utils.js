import { describeError, report } from './report.js';

// Breakpoints shared with css/styles.css.
// MANUAL: the two files are kept the same by hand; change a breakpoint in both.
export const mobileQuery = window.matchMedia('(max-width: 768px)');
export const smallMobileQuery = window.matchMedia('(max-width: 480px)');
export const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

/**
 * The 3D library, fetched only for the journey (see vendor.mjs); js/rpg.js asks for it ahead. It
 * lives here rather than with the journey's world, so a page that only needs to know where it is
 * (the card, through js/rpg.js) doesn't carry the world's code too.
 */
export const THREE_URL = '/vendor/three.module.js';

export const random = (min, max) => min + Math.random() * (max - min);

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Gives the browser a moment between pieces of a long setup: it draws a frame (and answers a tap)
 * before the next piece, instead of freezing until the whole setup is done. A hidden tab draws no
 * frames, so there it goes on after a moment.
 */
export const breathe = () =>
    Promise.race([new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))), wait(50)]);

/**
 * Runs `start` (a feature starting up, `name` saying which) so that if it fails, it fails alone:
 * the error is reported (js/report.js) and the page carries on with the features after it, instead
 * of stopping where the error was. Returns what `start` returns, or undefined if it threw; a
 * promise it returns that rejects is reported too, and settles as undefined.
 */
export function safely(name, start) {
    const failed = (error) => {
        console.error(`${name} could not start:`, error);
        report('feature failed', { ...describeError(error), source: name });
        return undefined;
    };
    try {
        const result = start();
        return result instanceof Promise ? result.catch(failed) : result;
    } catch (error) {
        return failed(error);
    }
}

/** The rows of a text art. A newline that ends the art renders no row of its own, so it isn't one. */
export const artRows = (art) => art.replace(/\r/g, '').replace(/\n$/, '').split('\n');

// JSON values in localStorage. It can be unavailable (private mode); then nothing is remembered between visits.
export const store = {
    get(key, fallback) {
        try {
            return JSON.parse(localStorage.getItem(key)) ?? fallback;
        } catch {
            return fallback;
        }
    },
    set(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch {
            // Not remembered.
        }
    },
    remove(key) {
        try {
            localStorage.removeItem(key);
        } catch {
            // Nothing to remove.
        }
    },
};

/** A repeatable pseudo-random number in [0, 1) for up to three integers (a cell, a pixel, a moment). */
export function hash(a, b, c = 0) {
    let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A repeatable random number generator, so a scene drawn from it is the same every time it is laid out. */
export function seeded(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A smooth random curve through `points` values, read with u from 0 to points - 1. */
export function rollingCurve(rand, points) {
    const values = Array.from({ length: points + 1 }, rand);
    return (u) => {
        const i = Math.min(points - 1, Math.floor(u));
        const f = u - i;
        const ease = f * f * (3 - 2 * f);
        return values[i] * (1 - ease) + values[i + 1] * ease;
    };
}

// Ordered dithering for the pixel-art scenes: a pixel is drawn where the wanted density beats
// this 4x4 pattern, which turns a gradient into the stippled bands of old sprites.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const threshold = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

/**
 * Calls `onChange(inView)` as `element` comes onto the screen and leaves it, until `signal` aborts,
 * so that things can stop drawing while nobody sees them. Several changes can arrive in one go
 * when the page was busy; only the latest says where the element is now. `rootMargin` widens what
 * counts as the screen (e.g. '100% 0px' is a screen's height above and below it). Returns a
 * function that stops the watching sooner.
 */
export function watchInView(element, signal, onChange, rootMargin = '0px') {
    const observer = new IntersectionObserver((entries) => onChange(entries.at(-1).isIntersecting), { rootMargin });
    observer.observe(element);
    const stop = () => observer.disconnect();
    signal.addEventListener('abort', stop);
    return stop;
}

const scripts = new Map(); // src -> the promise of its having run

/** Loads a classic script once, however often it is asked for; resolves when it has run. */
export function loadScript(src) {
    if (!scripts.has(src)) {
        scripts.set(
            src,
            new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = src;
                script.onload = resolve;
                script.onerror = (error) => {
                    // Forgotten, so the next request tries again instead of getting this failure.
                    scripts.delete(src);
                    script.remove();
                    reject(error);
                };
                document.head.append(script);
            }),
        );
    }
    return scripts.get(src);
}

/**
 * Resolves once `element` is within `margin` of the screen, as a share of the screen's height
 * (never, if `signal` aborts first).
 */
export function whenNear(element, signal, margin = '100%') {
    return new Promise((resolve) => {
        const stop = watchInView(
            element,
            signal,
            (visible) => {
                if (!visible) return;
                stop(); // it has nothing more to say
                resolve();
            },
            `${margin} 0px`,
        );
    });
}

/** Coalesces bursts of calls (scroll, resize) into at most one per animation frame. */
export function rafThrottle(fn) {
    let scheduled = false;
    return () => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            fn();
        });
    };
}

// The canonical address too: a phone's share button can send that rather than the address bar's.
const HEAD_LINKS = 'link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"], link[rel="canonical"]';

/**
 * Goes to another of the site's pages the way its links do: through Barba, without adding a history
 * entry (they carry data-barba-history="replace"), or as an ordinary page load where Barba didn't start.
 */
export function goTo(url) {
    if (!window.barba) {
        location.href = url;
        return;
    }
    const link = document.createElement('a');
    link.href = url;
    link.dataset.barbaHistory = 'replace';
    barba.go(url, link);
}

// The published files each page's code is in, by namespace, as the build lists them in every
// page's head (build.mjs). Locally there is no list, and a page's code loads when it is opened.
let pageCode = null;
const preloadedCode = new Set();

/**
 * Fetches the code of the page in `namespace` ahead of a visit, without running it: the browser
 * downloads and compiles it, and it runs only if the page is opened.
 */
export function preloadPageCode(namespace) {
    if (!pageCode) {
        try {
            pageCode = JSON.parse(document.querySelector('meta[name="page-code"]')?.content ?? '{}');
        } catch {
            pageCode = {};
        }
    }
    for (const href of pageCode[namespace] ?? []) {
        if (preloadedCode.has(href)) continue;
        preloadedCode.add(href);
        const link = document.createElement('link');
        link.rel = 'modulepreload';
        link.href = href;
        document.head.append(link);
    }
}

/** Barba only swaps <main>, so copy the title, icons and canonical address over from the fetched page. */
export function syncHead(html) {
    const next = new DOMParser().parseFromString(html, 'text/html');
    document.title = next.title;
    document.head.querySelectorAll(HEAD_LINKS).forEach((link) => link.remove());
    document.head.append(...next.head.querySelectorAll(HEAD_LINKS));
}

const MIN_PRESS_MS = 160; // how long a button stays pressed at least, however quick the click
const releaseTimers = new WeakMap(); // button -> the timer that will end its pressed look

/**
 * Shows every .btn as pressed (.is-pressed in css/styles.css) from the moment it is pressed until
 * it is let go, and never shorter than MIN_PRESS_MS: a quick click is over before the browser's
 * own :active state has had time to show.
 */
export function showButtonPresses() {
    document.addEventListener('pointerdown', (event) => {
        const button = event.target.closest?.('.btn');
        if (!button || event.button !== 0) return;
        const pressedAt = performance.now();
        clearTimeout(releaseTimers.get(button)); // an earlier press mustn't end this one
        button.classList.add('is-pressed');
        const release = () => {
            for (const type of ['pointerup', 'pointercancel']) window.removeEventListener(type, release);
            const left = MIN_PRESS_MS - (performance.now() - pressedAt);
            releaseTimers.set(button, setTimeout(() => button.classList.remove('is-pressed'), Math.max(0, left)));
        };
        for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, release);
    });
}

/**
 * Blocks the context menu on images, the art drawn on canvases (the night watch, the street, the
 * journey and the rest) and about-page nav links, and image dragging. Without it a canvas offers
 * Copy image and Save image as like any picture.
 */
export function protectImages() {
    document.addEventListener('contextmenu', (event) => {
        if (event.target.closest('img, canvas, .about-nav-link')) event.preventDefault();
    });
    document.addEventListener('dragstart', (event) => {
        // Dragging selected text starts on a text node, which has no closest().
        if (event.target.closest?.('img')) event.preventDefault();
    });
}
