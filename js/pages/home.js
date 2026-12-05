import { mobileQuery, random, reducedMotionQuery, safely, store, wait } from '../utils.js';
import { TYPE_MS } from '../dialogue.js';
import { journeyProgress, resetProgress } from '../progress.js';

const GREETING_ENDPOINT = '/.netlify/functions/greeting';
const RECENT_GREETINGS_KEY = 'recentGreetings';
const RECENT_GREETINGS_KEPT = 4; // must stay below the number of fallbacks per time of day
const GREETING_CACHE_KEY = 'greetingCache'; // the last greeting from the service, reused across refreshes
// A built-in greeting, used while the service can't be reached, is kept this long before the
// service is asked again
const FALLBACK_KEPT_MS = 10 * 60 * 1000;
// Used when the greeting service is unavailable, so the card still says something fitting.
const FALLBACK_GREETINGS = {
    morning: [
        'Good morning!',
        'Morning! Coffee first?',
        'Rise and shine!',
        'A fresh day begins.',
        'Hello, early thinker!',
        'Morning light, new ideas.',
    ],
    afternoon: [
        'Good afternoon!',
        'Hey, glad you dropped by!',
        'Afternoon! Stay curious.',
        'Hello there, wanderer!',
        'Nice to see you!',
        'Welcome in. Look around!',
    ],
    evening: [
        'Good evening!',
        'Evening! Time to reflect.',
        'Hello, night owl!',
        'Welcome. Stay a while.',
        'The stars say hi.',
        'Quiet hours, good thoughts.',
    ],
};
const MIN_LOADER_MS = 700;
const BANNER_DURATION_MS = 7000;
const BANNER_OFFSET = -70;
const RESET_TAPS = 5; // quick taps on the "Philosophy" skill that reset the RPG progress
const RESET_TAP_GAP_MS = 600;
const RESET_NOTICE_MS = 3500;

// The banner lives outside <main>, so it survives page transitions.
const banner = document.querySelector('.mobile-alert-container');
const bannerTimerBar = banner.querySelector('.mobile-alert-timer-bar');
let bannerShown = false;
let greetingRequest = null; // the greeting being shown, reused when coming back to this page while it stands
let controller = null; // ends what this page listens for when it is left
let resetNoticeTimer = null; // puts the greeting back after the easter egg's notice
let planetFrame = null; // the animation frame that moves the avatar's small planet next

export function init(main) {
    controller = new AbortController();
    const { signal } = controller;
    const card = main.querySelector('.profile-card');

    anime({ targets: card, scale: [0.95, 1], duration: 800, easing: 'easeOutExpo', delay: 100 });

    // Clicking the name flips the card to the portfolio side (desktop only).
    main.querySelector('.profile-name').addEventListener('click', () => {
        if (!mobileQuery.matches) card.classList.add('flipped');
    });
    main.querySelector('.profile-card-back').addEventListener('click', () => {
        card.classList.remove('flipped');
    });

    // Each starts on its own (`safely`): one that fails is reported and leaves the rest running.
    safely('journey progress', () => renderJourney(main));
    safely('greeting', () => showGreeting(main.querySelector('.greeting'), signal));
    safely('reset easter egg', () => initResetEasterEgg(main));
    safely('orbit', () => orbitPlanet(main.querySelector('.profile-avatar')));
    safely('screen tip', () => initScreenTip(main.querySelector('.card-details .btn'), signal));

    if (mobileQuery.matches && !bannerShown) showBanner();
}

export function cleanup() {
    controller?.abort();
    clearTimeout(resetNoticeTimer);
    cancelAnimationFrame(planetFrame);
    anime.remove([banner, bannerTimerBar]);
    banner.classList.remove('is-open');
    banner.style.opacity = 0;
}

// --- Planet (the small dot on the dashed orbit round the avatar) ---

// Its angle is the sum of a few slow swings of different sizes and paces that never line up the
// same way twice: [degrees to either side, seconds per swing]. Together they carry it at most
// about 95 degrees from the top of the ring.
const PLANET_SWINGS = [
    [55, 31],
    [28, 13],
    [12, 5.5],
];

/**
 * Lets the planet drift along its orbit, forwards and back, the way something floating would:
 * it never stops and starts, it just slows into each turn and out again, a little differently
 * every time. Each visit starts the swings at different points, so no two visits match.
 */
function orbitPlanet(avatar) {
    if (reducedMotionQuery.matches) return;

    const swings = PLANET_SWINGS.map(([reach, period]) => ({ reach, pace: (Math.PI * 2) / period, phase: random(0, Math.PI * 2) }));
    const drift = (time) => {
        const seconds = time / 1000;
        const angle = swings.reduce((sum, { reach, pace, phase }) => sum + reach * Math.sin(seconds * pace + phase), 0);
        avatar.style.setProperty('--planet', `${angle.toFixed(2)}deg`);
        planetFrame = requestAnimationFrame(drift);
    };
    planetFrame = requestAnimationFrame(drift);
}

// --- Screen tip (on the start button, for screens bigger than the philosophy page was made on) ---

// MANUAL: the philosophy page is laid out on a 1920 x 1080 screen. Wider or taller than that in
// CSS pixels, its art and boxes sit small in a lot of sky; zooming in brings it back. Only with a
// mouse: a tip that follows the pointer means nothing to a finger.
const largeScreenQuery = window.matchMedia(
    '(hover: hover) and (pointer: fine) and (min-width: 1921px), (hover: hover) and (pointer: fine) and (min-height: 1081px)',
);
const SCREEN_TIP_TEXT = 'Best seen on a standard-size screen. On a bigger one, try zooming in.';
const SCREEN_TIP_GAP = 18; // px between the pointer and the tip
const SCREEN_TIP_GRID = 3; // it moves in whole pixels of the star field's grid, so it steps, not glides

/**
 * A note beside the pointer while it is on the start button, saying the next page looks best on
 * a smaller screen, without naming a size. It is on <body>, not in <main>,
 * and goes when the page does. With reduced motion it stands still above the button.
 */
function initScreenTip(button, signal) {
    const tip = document.createElement('div');
    tip.className = 'screen-tip';
    tip.id = 'screen-tip';
    tip.setAttribute('role', 'tooltip');
    tip.textContent = SCREEN_TIP_TEXT;
    tip.hidden = true;
    document.body.append(tip);
    signal.addEventListener('abort', () => {
        tip.remove();
        button.removeAttribute('aria-describedby');
    });

    const snap = (value) => Math.round(value / SCREEN_TIP_GRID) * SCREEN_TIP_GRID;
    const place = (x, y) => {
        const { offsetWidth: width, offsetHeight: height } = tip;
        // Below and to the right of the pointer, turned to the other side near an edge of the window
        const left = x + SCREEN_TIP_GAP + width > innerWidth ? x - SCREEN_TIP_GAP - width : x + SCREEN_TIP_GAP;
        const top = y + SCREEN_TIP_GAP + height > innerHeight ? y - SCREEN_TIP_GAP - height : y + SCREEN_TIP_GAP;
        tip.style.transform = `translate(${snap(left)}px, ${snap(top)}px)`;
    };
    const show = (event) => {
        if (!largeScreenQuery.matches) return;
        tip.hidden = false;
        if (reducedMotionQuery.matches) {
            const box = button.getBoundingClientRect();
            place(box.left - SCREEN_TIP_GAP, box.top - tip.offsetHeight - 2 * SCREEN_TIP_GAP);
        } else place(event.clientX, event.clientY);
    };
    const hide = () => (tip.hidden = true);

    // Said to a screen reader too, but only where it is true
    const describe = () => {
        if (largeScreenQuery.matches) button.setAttribute('aria-describedby', tip.id);
        else button.removeAttribute('aria-describedby');
    };
    describe();
    largeScreenQuery.addEventListener('change', describe, { signal });

    button.addEventListener('pointerenter', show, { signal });
    button.addEventListener('pointermove', (event) => !reducedMotionQuery.matches && !tip.hidden && place(event.clientX, event.clientY), { signal });
    button.addEventListener('pointerleave', hide, { signal });
    // Pressed, the page is on its way: the tip mustn't ride over the wipe
    button.addEventListener('pointerdown', hide, { signal });
}

// --- Mobile banner (once per page load) ---

function showBanner() {
    bannerShown = true;

    const dismiss = () => {
        anime.remove([banner, bannerTimerBar]);
        banner.classList.remove('is-open');
        anime({ targets: banner, translateY: BANNER_OFFSET, opacity: 0, duration: 500, easing: 'easeInExpo' });
    };

    banner.classList.add('is-open');
    banner.querySelector('.mobile-alert-close').addEventListener('click', dismiss, { once: true });

    // Slide in, then let the timer bar run out before dismissing.
    anime
        .timeline()
        .add({
            targets: banner,
            translateY: [BANNER_OFFSET, 0],
            opacity: [0, 1],
            duration: 800,
            easing: 'easeOutExpo',
            delay: 1500,
        })
        .add({
            targets: bannerTimerBar,
            scaleX: [1, 0],
            duration: BANNER_DURATION_MS,
            easing: 'linear',
            complete: dismiss,
        });
}

// --- Journey (the level and wisdom earned on the philosophy page, in the card's header) ---

function renderJourney(main) {
    const { level, exp, maxExp } = journeyProgress();
    main.querySelector('.card-journey-level').textContent = `LV ${level}`;
    main.querySelector('.card-journey-exp').textContent = `${exp}/${maxExp}`;
    main.querySelector('.card-journey .rpg-bar-fill').style.width = `${(exp / maxExp) * 100}%`;

    // Like a game's title screen: a new visitor presses start, one with wisdom saved continues.
    const label = exp > 0 ? 'Continue' : 'Press start';
    const button = main.querySelector('.card-details .btn');
    button.textContent = label;
    button.setAttribute('aria-label', `${label}: read my philosophy`);
}

// --- Greeting ---

function currentTimeOfDay() {
    const hour = new Date().getHours();
    if (hour < 12) return 'morning';
    if (hour < 18) return 'afternoon';
    return 'evening';
}

/** Greetings shown on recent page loads (newest first), so a built-in one can differ from them. */
const readRecentGreetings = () => store.get(RECENT_GREETINGS_KEY, []);

function rememberGreeting(text) {
    const earlier = readRecentGreetings().filter((greeting) => greeting !== text);
    store.set(RECENT_GREETINGS_KEY, [text, ...earlier].slice(0, RECENT_GREETINGS_KEPT));
}

/** Whether a greeting, as { text, timeOfDay, until }, can still be shown now. */
const stillStands = (greeting) => greeting?.timeOfDay === currentTimeOfDay() && Date.now() < greeting.until;

/**
 * The greeting to show: { text, timeOfDay, until }. The service gives every visitor the same one
 * until a moment it names (`until`, functions/greeting.mjs); it is kept here until then and no
 * longer, so a phone and a computer never show different ones, and refreshes in between don't ask
 * again. If the service can't be reached, a built-in one that wasn't shown recently, for a while.
 */
async function fetchGreeting() {
    const timeOfDay = currentTimeOfDay();
    const cached = store.get(GREETING_CACHE_KEY, null);
    if (stillStands(cached)) return cached;

    try {
        const response = await fetch(`${GREETING_ENDPOINT}?${new URLSearchParams({ timeOfDay })}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { greeting, until } = await response.json();
        if (!greeting) throw new Error('No greeting in response');
        // An answer without a moment of its own (the service before it said one) is kept as briefly as a built-in one
        const answer = { text: greeting, timeOfDay, until: Number.isFinite(until) ? until : Date.now() + FALLBACK_KEPT_MS };
        store.set(GREETING_CACHE_KEY, answer);
        return answer;
    } catch (error) {
        console.warn('Using a built-in greeting:', error.message);
        const recent = readRecentGreetings();
        const choices = FALLBACK_GREETINGS[timeOfDay].filter((text) => !recent.includes(text));
        return { text: choices[Math.floor(Math.random() * choices.length)], timeOfDay, until: Date.now() + FALLBACK_KEPT_MS };
    }
}

let typingRun = 0; // only the latest text keeps typing

/** Types `text` into `element` one character at a time, like the dialogue box on the philosophy page. */
async function typeOut(element, text) {
    const run = ++typingRun;
    if (reducedMotionQuery.matches) {
        element.textContent = text;
        return;
    }
    for (let typed = 1; typed <= text.length && run === typingRun; typed++) {
        element.textContent = text.slice(0, typed);
        await wait(TYPE_MS);
    }
}

let shownGreeting = null; // the greeting last asked for, { text, timeOfDay, until }, once it has arrived

/** The greeting being shown, or a new one once it has run out (its hour, or the time of day, is over). */
function latestGreeting() {
    if (!greetingRequest || (shownGreeting && !stillStands(shownGreeting))) {
        shownGreeting = null;
        // Keep the loader up long enough to register even when the response is instant.
        greetingRequest = Promise.all([fetchGreeting(), wait(MIN_LOADER_MS)]).then(([greeting]) => {
            rememberGreeting(greeting.text);
            shownGreeting = greeting;
            return greeting.text;
        });
    }
    return greetingRequest;
}

/**
 * Fills the greeting box, and keeps it current: when the card is shown again (back to its tab, or
 * restored by the browser's back and forward buttons, as phones do with a tab left open), a
 * greeting that has run out is replaced by the one every other device now shows.
 */
async function showGreeting(box, signal) {
    const text = box.querySelector('.greeting-text');
    let typed = null;
    const show = async () => {
        const waiting = !shownGreeting;
        if (waiting) box.classList.add('loading');
        const greeting = await latestGreeting();
        if (signal.aborted) return;
        box.classList.remove('loading');
        if (greeting === typed) return;
        typed = greeting;
        typeOut(text, greeting);
    };
    const showIfRunOut = () => {
        if (!document.hidden && shownGreeting && !stillStands(shownGreeting)) show();
    };
    document.addEventListener('visibilitychange', showIfRunOut, { signal });
    window.addEventListener('pageshow', showIfRunOut, { signal });
    await show();
}

// --- Easter egg ---

/**
 * Tapping the "Philosophy" skill tag five times in quick succession wipes the RPG progress
 * of the philosophy page (level, discoveries and the first-visit tour). The greeting box
 * confirms it.
 */
function initResetEasterEgg(main) {
    const tag = main.querySelector('[data-reset-egg]');
    const greetingText = main.querySelector('.greeting-text');
    let taps = 0;
    let tapTimer = null;

    tag.addEventListener('click', async () => {
        clearTimeout(tapTimer);
        tapTimer = setTimeout(() => (taps = 0), RESET_TAP_GAP_MS);
        if (++taps < RESET_TAPS) return;
        taps = 0;

        resetProgress();
        renderJourney(main);
        tag.animate(
            [{ transform: 'scale(1)' }, { transform: 'scale(1.4) rotate(-8deg)' }, { transform: 'scale(1)' }],
            { duration: 450, easing: 'ease-out' },
        );
        // The box shows its loader until the greeting has arrived, so the notice waits for that.
        const greeting = await latestGreeting();
        if (!greetingText.isConnected) return; // the visitor has left the page meanwhile
        typeOut(greetingText, 'Journey reset. Back to LV 1!');
        clearTimeout(resetNoticeTimer);
        resetNoticeTimer = setTimeout(() => typeOut(greetingText, greeting), RESET_NOTICE_MS);
    });
}
