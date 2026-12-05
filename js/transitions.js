// Barba page transitions.
//
// `leave` hooks return their animation so Barba waits for it. `enter` and `once` hooks return
// theirs to `uncoversPage` at the foot of the file, which notes it and gives Barba nothing:
// Barba keeps the outgoing <main> in the layout until `enter` resolves, and the incoming page
// should initialise while it is still covered.

import { wait } from './utils.js';

const OVERLAY = '.transition-overlay';
const GREETING = '.transition-greeting';
const TITLE = '.transition-title';

// Settles once the page that came in is fully uncovered. The dialogue box waits for it, so its
// first message doesn't come up while the overlay is still moving off the page (js/dialogue.js).
let uncovered = Promise.resolve();
let isUncovered = true;
// The longest way in (`titleIn`) takes under 2.5 s. Past this the page counts as uncovered anyway,
// so an animation that was killed or never ran can't keep the dialogue box silent for good.
const UNCOVER_LIMIT_MS = 4000;

// Whether the first page was already showing before the scripts came: the stylesheet shows it by
// itself when they are slow (`.scripts-started` in css/styles.css), and its entrance would hide
// it again and replay it. Set by js/main.js.
let shownBeforeScripts = false;

/** Notes that the first page is already in view, so its entrance doesn't run. */
export function firstPageShown() {
    shownBeforeScripts = true;
}

/** Resolves once the page last moved to is fully uncovered (at once if no transition ran). */
export const pageUncovered = () => uncovered;

/** Whether the page last moved to is already fully uncovered. */
export const pageIsUncovered = () => isUncovered;

/** Notes `animation` as what uncovers the incoming page. */
function uncovering(animation) {
    const settled = Promise.race([animation.then(), wait(UNCOVER_LIMIT_MS)]);
    uncovered = settled;
    isUncovered = false;
    // An earlier page's animation finishing late says nothing about this one.
    settled.then(() => {
        if (uncovered === settled) isUncovered = true;
    });
}

// The moves are animated by the browser itself (Web Animations), not by GSAP: only opacity and
// movement change, which the browser runs on its own compositor thread, so they keep their pace
// while the incoming page sets itself up behind the overlay. With GSAP, which works out every
// frame on the page's thread, that setup (a third of a second on a phone, for the philosophy
// page) froze "Hi" as it came up (measured 2026-11-05). The curves are GSAP's own, as before.
const EASE = {
    in: 'cubic-bezier(0.55, 0.055, 0.675, 0.19)', // power2.in
    out: 'cubic-bezier(0.215, 0.61, 0.355, 1)', // power2.out
    inOut: 'cubic-bezier(0.455, 0.03, 0.515, 0.955)', // power1.inOut
    steps: 'steps(3)', // the journey's title, stepping on and off as pixel art would
};
// Shown or hidden, as GSAP's autoAlpha: invisible things are also out of the way of the pointer
const SHOWN = { opacity: 1, visibility: 'visible' };
const HIDDEN = { opacity: 0, visibility: 'hidden' };

/**
 * Animates `target` (an element or a selector) from the first of `keyframes` to the last, `at`
 * seconds into the move, for `duration` seconds. It holds the first frame until it starts, unless
 * it `follows` another animation of the same element (the later one would win over it all along),
 * and once done leaves the last as the element's own style, as GSAP did. Resolves when done.
 */
function animate(target, keyframes, { at = 0, duration = 0.6, easing = EASE.out, follows = false }) {
    const element = typeof target === 'string' ? document.querySelector(target) : target;
    const fill = follows ? 'forwards' : 'both';
    const animation = element.animate(keyframes, { delay: at * 1000, duration: duration * 1000, easing, fill });
    return animation.finished.then(
        () => {
            if (element.isConnected) animation.commitStyles();
            animation.cancel();
        },
        () => {}, // cancelled: the next move has taken the element over
    );
}

/** Settles once every part of a move has played. */
const together = (...parts) => Promise.all(parts).then(() => {});

/** Overlay rises from the bottom while the page slides up and out. */
function wipeOut(container) {
    return together(
        animate(container, [{ ...SHOWN, transform: getComputedStyle(container).transform }, { ...HIDDEN, transform: 'translateY(-50px)' }], { easing: EASE.in }),
        animate(OVERLAY, [{ transform: 'translateY(100%)' }, { transform: 'translateY(0%)' }], { easing: EASE.in }),
    );
}

/** The incoming page rises into place, from `at` seconds into the move. */
const pageIn = (container, at) =>
    animate(container, [{ ...HIDDEN, transform: 'translateY(50px)' }, { ...SHOWN, transform: 'translateY(0px)' }], { at });

/** The overlay continues off the top, from `at` seconds into the move. */
const overlayOff = (at) => animate(OVERLAY, [{ transform: 'translateY(0%)' }, { transform: 'translateY(-100%)' }], { at });

/** Overlay continues off the top while the page slides up into place. */
function wipeIn(container) {
    return together(pageIn(container, 0.1), overlayOff(0));
}

/** Like `wipeIn`, but flashes the greeting on the overlay first. */
function greetIn(container) {
    return together(
        animate(GREETING, [{ ...HIDDEN, transform: 'scale(0.6)' }, { ...SHOWN, transform: 'scale(1.05)' }], {}),
        animate(GREETING, [{ ...SHOWN, transform: 'scale(1.05)' }, { ...HIDDEN, transform: 'scale(0.7)' }], { at: 0.6, duration: 0.1, easing: EASE.in, follows: true }),
        overlayOff(0.6),
        pageIn(container, 0.7),
    );
}

/** Like `wipeIn`, but the journey's title steps onto the overlay and off it first, as pixel art would. */
function titleIn(container) {
    return together(
        animate(TITLE, [HIDDEN, SHOWN], { duration: 0.45, easing: EASE.steps }),
        animate(TITLE, [SHOWN, HIDDEN], { at: 1.35, duration: 0.3, easing: EASE.steps, follows: true }),
        overlayOff(1.45),
        pageIn(container, 1.55),
    );
}

const wipe = {
    once: ({ next }) => (shownBeforeScripts ? Promise.resolve() : wipeIn(next.container)),
    leave: ({ current }) => wipeOut(current.container),
    enter: ({ next }) => wipeIn(next.container),
};

const fade = {
    leave: ({ current }) => animate(current.container, [{ opacity: getComputedStyle(current.container).opacity }, { opacity: 0 }], { duration: 0.4, easing: EASE.inOut }),
    enter: ({ next }) => animate(next.container, [{ opacity: 0 }, { opacity: 1 }], { at: 0.1, duration: 0.4, easing: EASE.inOut }),
};

/** Notes what a transition's `enter` or `once` returns as what uncovers the page, and gives Barba nothing (see the top). */
const uncoversPage = (transition) => ({
    ...transition,
    ...(transition.enter && { enter: (data) => void uncovering(transition.enter(data)) }),
    ...(transition.once && { once: (data) => void uncovering(transition.once(data)) }),
});

export const transitions = [
    { name: 'wipe', ...wipe },
    {
        name: 'greeting',
        from: { namespace: ['home'] },
        to: { namespace: ['philosophy'] },
        leave: wipe.leave,
        enter: ({ next }) => greetIn(next.container),
    },
    {
        name: 'journey',
        from: { namespace: ['philosophy'] },
        to: { namespace: ['journey'] },
        leave: wipe.leave,
        enter: ({ next }) => titleIn(next.container),
    },
    { name: 'fade-to-about', to: { namespace: ['about'] }, ...fade },
    { name: 'fade-from-about', from: { namespace: ['about'] }, ...fade },
].map(uncoversPage);
