// Tells the site's owner when something goes wrong in a visitor's browser, which nobody would
// otherwise know: script errors, a feature that failed to start (`safely` in js/utils.js), and the
// page jumping by itself after it has been open a while. Each report goes to the site's own
// function (functions/report.mjs), which keeps it; nothing goes to anyone else, and nothing in it
// says who the visitor is. Read them with `netlify blobs:list reports` (README).
//
// It stays quiet on the owner's own machine (localhost), unless `localStorage.reportLocally` is
// 'true', for testing.

const ENDPOINT = '/api/report'; // functions/report.mjs, rate-limited there
const MAX_REPORTS = 5; // per page load, so a loop that throws every frame sends five, not thousands
const MAX_STACK = 1000; // characters of the stack kept, enough for the top few calls
// A layout shift counts as a jump when it moves this much of the screen (as the browser scores
// it), once the page has been open a minute, and the visitor did nothing in the half second
// before it: shifts that follow a click or a key are the page answering, not jumping.
const JUMP_SCORE = 0.05;
const JUMP_AFTER_MS = 60_000;
const MAX_JUMPS = 3;

const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
let quiet = local;
try {
    if (local && localStorage.getItem('reportLocally') === 'true') quiet = false;
} catch {
    // Storage refused: stays quiet locally.
}

let sent = 0;
const seen = new Set(); // what was already reported, so the same error isn't sent again
const loadedAt = performance.now();
let hiddenAt = document.hidden ? performance.now() : null;
let hiddenFor = 0; // ms the tab was last hidden for
let shownAt = -Infinity; // when it last came back
document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = performance.now();
    else if (hiddenAt !== null) {
        shownAt = performance.now();
        hiddenFor = shownAt - hiddenAt;
        hiddenAt = null;
    }
});

/** Sends one report: `kind` says what it is, `details` what is known about it. Never throws. */
export function report(kind, details = {}) {
    try {
        const key = `${kind}|${details.message ?? ''}|${details.source ?? ''}`;
        if (quiet || sent >= MAX_REPORTS || seen.has(key)) return;
        seen.add(key);
        sent++;
        const body = JSON.stringify({
            kind,
            ...details,
            page: location.pathname,
            openFor: Math.round(performance.now() - loadedAt), // ms since the site was loaded
            browser: navigator.userAgent,
            screen: `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`,
        });
        const blob = new Blob([body], { type: 'application/json' });
        if (!navigator.sendBeacon?.(ENDPOINT, blob)) {
            fetch(ENDPOINT, { method: 'POST', body: blob, keepalive: true }).catch(() => {});
        }
    } catch {
        // A report that can't be sent is given up; it must never cause an error of its own.
    }
}

/** What can be said about an error without the visitor's data: its message and where in the code. */
export function describeError(error) {
    if (error instanceof Error) {
        return { message: `${error.name}: ${error.message}`.slice(0, 300), stack: (error.stack ?? '').slice(0, MAX_STACK) };
    }
    return { message: String(error).slice(0, 300) };
}

window.addEventListener('error', (event) => {
    // An image or script that failed to load comes here too, without a message: its address says what.
    if (!event.message && event.target && event.target !== window) {
        report('failed to load', { message: event.target.src || event.target.href || event.target.tagName });
        return;
    }
    // An error in another site's script (YouTube's player, on the journey) reaches the page as a
    // bare "Script error." with no file, line or stack: nothing in it to act on.
    if (!event.error && !event.filename) return;
    report('error', {
        ...describeError(event.error ?? event.message),
        source: `${event.filename}:${event.lineno}:${event.colno}`,
    });
}, true);

window.addEventListener('unhandledrejection', (event) => report('unhandled rejection', describeError(event.reason)));

/** A short name for an element that a person can find in the page: its tag, id and classes. */
function nameOf(node) {
    if (!(node instanceof Element)) return node?.nodeName ?? '?';
    const classes = [...node.classList].slice(0, 3).map((name) => `.${name}`).join('');
    return `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}${classes}`;
}

// The page jumping by itself after it has been open a while: what moved, how far, and whether the
// tab had just come back from being hidden (a sleep, another tab), which is when such jumps show.
let jumps = 0;
try {
    new PerformanceObserver((list) => {
        for (const shift of list.getEntries()) {
            if (shift.hadRecentInput || shift.value < JUMP_SCORE || jumps >= MAX_JUMPS) continue;
            if (shift.startTime - loadedAt < JUMP_AFTER_MS) continue;
            jumps++;
            report('page jumped', {
                message: (shift.sources ?? []).map((source) => nameOf(source.node)).join(', ') || 'unknown',
                score: Number(shift.value.toFixed(3)),
                moved: (shift.sources ?? []).map(({ previousRect: a, currentRect: b }) => `${Math.round(b.x - a.x)},${Math.round(b.y - a.y)}`).join(' '),
                // Whether the tab came back from being hidden in the 5 s before, and for how long it was
                backFromHidden: shift.startTime - shownAt < 5000 ? Math.round(hiddenFor) : null,
            });
        }
    }).observe({ type: 'layout-shift', buffered: false });
} catch {
    // Browsers without layout-shift entries (Safari, Firefox) report errors only.
}
