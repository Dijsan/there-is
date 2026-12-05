import { breathe, loadScript, mobileQuery, safely, smallMobileQuery, wait, whenNear } from '../utils.js';
import { startMeteorShower } from '../meteors.js';
import { initScrollIndicator } from '../scroll-indicator.js';
import { makeAsciiInteractive } from '../ascii-interactive.js';
import { makeImageAscii } from '../ascii-image.js';
import { animateHourglass } from '../hourglass.js';
import { initPortraits } from '../portraits.js';
import { initNightWatch } from '../night-watch.js';
import { initNightVillage } from '../night-village.js';
import { initStreetScene } from '../street-scene.js';
import { initRpg } from '../rpg.js';
import { initTextmodeMarquee } from '../textmode-marquee.js';
import { initParallax } from '../parallax.js';
import { addPillars } from '../pillars.js';
import { initConstellations } from '../constellations.js';
import { addSkyNote } from '../sky-note.js';
import { setStarNight } from '../stars.js';
import { initCursorStar } from '../cursor-star.js';

const RPG_UI_HEIGHT = 180; // status bar plus an open dialogue box, roughly
const LENIS_URL = '/vendor/lenis.min.js'; // only this page scrolls with it, so only this page fetches it (see vendor.mjs)
const ART_WAIT_MS = 1500; // how long the rest of the page waits for the ASCII art before going ahead

let controller = null;

export async function init(main) {
    controller = new AbortController();
    const { signal } = controller;

    document.body.classList.add('philosophy-page');
    setStarNight(true);
    // Each feature starts on its own (`safely`): one that fails is reported and leaves the rest running.
    const flyOn = safely('meteor shower', () => startMeteorShower(document.getElementById('meteor-canvas'), signal));
    safely('scroll indicator', () => initScrollIndicator(signal));
    safely('cursor star', () => initCursorStar(signal));
    await breathe();
    if (signal.aborted) return;
    let lenis = null; // arrives a moment after the page; until then, and without it, scrolling is the browser's own
    loadScript(LENIS_URL).then(
        () => {
            if (!signal.aborted) lenis = safely('smooth scroll', () => initSmoothScroll(signal)) ?? null;
        },
        () => {},
    );
    safely('parallax', () => initParallax(main, signal));

    const footer = main.querySelector('.timestamp-footer');
    renderTimestamp(footer);
    mobileQuery.addEventListener('change', () => renderTimestamp(footer), { signal });

    anime({
        targets: main.querySelector('.container'),
        translateY: [20, 0],
        duration: 800,
        easing: 'easeOutExpo',
        delay: 100,
    });
    safely('title', () => typeTitle(main.querySelector('#title'), signal));
    // The page starts in a few pieces, with a breath between them (`breathe`): all at once it held
    // the thread for a third of a second on a phone, while the move's "Hi" was on screen.
    await breathe();
    if (signal.aborted) return;
    const nightWatch = main.querySelector('.night-watch');
    safely('night watch', () => initNightWatch(nightWatch, signal));
    // A star clicked in the night scene flies out of it and carries on across the page's sky
    nightWatch.addEventListener('fall', (event) => flyOn?.(event.detail), { signal });
    // The closing street is built when it comes within a screen of view: at the foot of the page,
    // and not shown on phones at all, it was the largest part of the start (its box keeps its size
    // in the stylesheet, so nothing moves when it is drawn).
    const street = main.querySelector('.street-scene');
    whenNear(street, signal).then(() => safely('street scene', () => initStreetScene(street, signal)));
    safely('pillars', () => addPillars(main.querySelector('.hero')));
    safely('constellations', () => initConstellations(main, signal));
    safely('sky note', () => addSkyNote(main, signal));

    // Each piece of art comes alive as soon as its text is in place.
    // The banner at the top also hides a town (js/night-village.js).
    const art = loadAsciiArt(main, signal, (pre) => {
        if (!pre.closest('.clear-text')) safely('hourglass', () => animateHourglass(pre, signal));
        else {
            // No banner comes back with reduced motion, by design: the village is then a still town
            // (js/night-village.js), so it starts either way
            const banner = safely('banner', () => makeAsciiInteractive(pre, signal));
            if (pre.closest('.hero')) safely('night village', () => initNightVillage(pre, banner, signal));
        }
    });
    // The art on screen changes the page height, so the scroll reveals wait for it, but not for long.
    await Promise.race([art, wait(ART_WAIT_MS)]);
    await breathe();
    if (signal.aborted) return;

    safely('ascii image', () => makeImageAscii(main.querySelector('.ascii-image-container'), signal));
    // Centres an element in the part of the viewport that the RPG dialogue box leaves free.
    // Without an element, goes back to the top of the page. `onArrive` runs once the page is there.
    const scrollToElement = (element, onArrive) => {
        if (!element) {
            // Locked, so the visitor's own scrolling can't cut it short and leave `onArrive` uncalled.
            if (lenis) lenis.scrollTo(0, { lock: true, onComplete: onArrive });
            else {
                window.scrollTo({ top: 0, behavior: 'instant' });
                onArrive?.();
            }
            return;
        }
        const freeHeight = window.innerHeight - RPG_UI_HEIGHT;
        if (lenis) lenis.scrollTo(element, { offset: -(freeHeight - element.offsetHeight) / 2 });
        else element.scrollIntoView({ block: 'center' });
    };
    const discover = safely('rpg', () => initRpg(main, signal, scrollToElement)) ?? (() => {});
    await breathe();
    if (signal.aborted) return;
    nightWatch.addEventListener('check', () => discover('watcher'));
    main.querySelector('.hero > .ascii-art').addEventListener('village', () => discover('village'));
    main.querySelectorAll('.constellation').forEach((sky) =>
        sky.addEventListener('check', () => discover(sky.dataset.figure)),
    );
    safely('quote reveals', () => revealQuotes(main, signal));
    safely('key words', () => splitKeyWords(main));
    safely('portraits', () => initPortraits(main, signal));
    // The quotes speak when pointed at (mouse) or tapped (touch).
    main.querySelectorAll('.quote').forEach((quote) => {
        quote.addEventListener('mouseenter', () => discover('quotes'));
        quote.addEventListener('click', () => discover('quotes'));
        makePressable(quote);
    });
    makePressable(main.querySelector('.ascii-figure-section .ascii-art'), 'Hourglass');
    const marquee = main.querySelector('.continuous-text-wrapper');
    safely('textmode marquee', () => initTextmodeMarquee(marquee, signal));
    safely('marquee reveal', () => revealMarquee(marquee, signal, () => discover('marquee', marquee)));
    safely('back link reveal', () => revealOnScroll([main.querySelector('.back-link')], '0px', (link) => discover('end', link), signal));
    safely('hourglass reveal', () => revealFigure(main.querySelector('.ascii-figure-section'), signal));
}

export function cleanup() {
    controller?.abort();
    document.body.classList.remove('philosophy-page');
    setStarNight(false);
}

/**
 * Eases mouse-wheel scrolling with Lenis instead of jumping a notch at a time.
 * Touch and keyboard scrolling stay native. Returns the Lenis instance, or null if the
 * library failed to load or the visitor prefers reduced motion.
 */
function initSmoothScroll(signal) {
    if (!window.Lenis || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;

    const lenis = new Lenis({ lerp: 0.09 }); // lower = longer glide
    // Lenis glides by the time since its last frame. After a hidden tab or a sleep that is minutes,
    // and a glide still under way would jump to its end at once; so it is given its own clock, on
    // which no frame lasts longer than MAX_STEP_MS.
    const MAX_STEP_MS = 50;
    let clock = 0;
    let last = 0;
    let frame = requestAnimationFrame(function step(time) {
        clock += last ? Math.min(MAX_STEP_MS, Math.max(0, time - last)) : 0;
        last = time;
        lenis.raf(clock);
        frame = requestAnimationFrame(step);
    });
    signal.addEventListener('abort', () => {
        cancelAnimationFrame(frame);
        lenis.destroy();
    });
    return lenis;
}

/**
 * Replaces each `.ascii-art[data-src]` loading indicator with the fetched text art and hands the
 * new <pre> to `onLoad`. Resolves once the art that is on display has settled: art that this
 * screen size hides can't move the page, so it loads without anything waiting for it.
 */
function loadAsciiArt(main, signal, onLoad) {
    const loadOne = async (art) => {
        const wrapper = art.querySelector('.ascii-content-wrapper');
        // Written into the page already (pages.mjs), so there is nothing to wait for
        const written = wrapper.querySelector('pre');
        if (written) {
            onLoad(written);
            return;
        }
        let text;
        try {
            const response = await fetch(art.dataset.src, { signal });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            text = await response.text();
        } catch (error) {
            if (signal.aborted) return;
            console.error(`Could not load ${art.dataset.src}:`, error);
            const indicator = wrapper.querySelector('.loading-indicator');
            indicator.textContent = `Error loading ${art.dataset.src.split('/').pop()}.`;
            indicator.classList.add('is-error');
            return;
        }
        const pre = document.createElement('pre');
        pre.textContent = text;
        wrapper.replaceChildren(pre);
        onLoad(pre);
    };
    const loads = [...main.querySelectorAll('.ascii-art[data-src]')].map((art) => {
        const load = loadOne(art);
        return art.offsetParent ? load : null;
    });
    return Promise.all(loads);
}

/** Lets a clickable element that isn't a button be reached with Tab and worked with Enter or Space. */
function makePressable(element, label) {
    element.tabIndex = 0;
    element.setAttribute('role', 'button');
    if (label) element.setAttribute('aria-label', label);
    element.addEventListener('keydown', (event) => {
        if (event.target !== element || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault(); // Space would otherwise scroll the page
        event.stopPropagation(); // ...and either key would also move the tour's dialogue on (js/rpg.js)
        element.click();
    });
}

/** Runs `reveal(element)` once, the first time each element scrolls into view. */
function revealOnScroll(elements, rootMargin, reveal, signal) {
    const observer = new IntersectionObserver(
        (entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                observer.unobserve(entry.target);
                reveal(entry.target);
            }
        },
        { rootMargin, threshold: 0.1 },
    );
    elements.forEach((element) => observer.observe(element));
    signal.addEventListener('abort', () => observer.disconnect());
}

function revealQuotes(main, signal) {
    const quotes = [...main.querySelectorAll('.quote-container')];
    const reveal = (quote) => {
        // On mobile the stylesheet already shows the quotes, so there is nothing to animate.
        // Still mark them as revealed, or they would vanish if the window grows to desktop size.
        if (mobileQuery.matches) {
            quote.style.opacity = 1;
            return;
        }
        anime({
            targets: quote,
            opacity: [0, 1],
            translateY: [30, 0],
            duration: 750,
            easing: 'easeOutExpo',
            delay: (quotes.indexOf(quote) + 1) * 150,
        });
    };
    revealOnScroll(quotes, '0px 0px -50px 0px', reveal, signal);
}

/**
 * Splits the quotes' key words into letters, numbered within their quote (--i) and across all
 * of them (--n), so the stylesheet can run their glow through them in reading order. Screen
 * readers get the words whole, from a hidden copy, as some would read the letters one by one.
 */
function splitKeyWords(main) {
    let n = 0;
    main.querySelectorAll('.quote').forEach((quote) => {
        let i = 0;
        quote.querySelectorAll('.quote-key').forEach((key) => {
            const letters = [...key.textContent].map((letter) => {
                const span = document.createElement('span');
                span.className = 'quote-char';
                span.textContent = letter;
                span.style.setProperty('--i', i++);
                span.style.setProperty('--n', n++);
                return span;
            });
            const spoken = document.createElement('span');
            spoken.className = 'visually-hidden';
            spoken.textContent = key.textContent;
            const shown = document.createElement('span');
            shown.setAttribute('aria-hidden', 'true');
            shown.append(...letters);
            key.replaceChildren(spoken, shown);
        });
    });
}

function revealMarquee(wrapper, signal, onReveal) {
    const reveal = () => {
        onReveal();
        anime
            .timeline({ easing: 'easeOutExpo' })
            .add({ targets: wrapper, opacity: [0, 1], duration: 600 })
            .add({ targets: wrapper.querySelectorAll('.line-separator'), scaleX: [0, 1], duration: 800 }, '-=400');
    };
    revealOnScroll([wrapper], '0px 0px -80px 0px', reveal, signal);
}

/** Fades the figure in, then slides the ASCII art and its image apart (the stylesheet cancels the slide on mobile). */
function revealFigure(section, signal) {
    const START = 650;
    const SPREAD = 40;
    const reveal = () =>
        anime
            .timeline({ easing: 'easeOutExpo', duration: 800 })
            .add({ targets: section, opacity: [0, 1], duration: 480 }, START)
            .add({ targets: section.querySelector('.ascii-content-wrapper'), translateX: -SPREAD }, START + 50)
            .add({ targets: section.querySelector('.ascii-image-container'), translateX: SPREAD, opacity: [0, 1] }, START + 50)
            .add({ targets: section.querySelector('img'), filter: ['blur(5px)', 'blur(0px)'] }, START + 50);
    revealOnScroll([section], '0px 0px -100px 0px', reveal, signal);
}

function typeTitle(title, signal) {
    const text = title.textContent;
    const speed = smallMobileQuery.matches ? 120 : mobileQuery.matches ? 80 : 100;
    const startDelay = smallMobileQuery.matches ? 700 : 500;
    let typed = 0;

    // The wait before the next key, the way a hand types: no two keys evenly apart, a breath
    // between words, a reach for Shift before a capital, and now and then a short hesitation.
    const pause = () => {
        const last = text[typed - 1];
        const next = text[typed];
        let ms = speed * (0.55 + Math.random() * 0.9);
        if (last === ' ') ms += speed * (0.8 + Math.random());
        if (next !== next.toLowerCase()) ms += speed * 0.6;
        if (Math.random() < 0.08) ms += speed * (1.5 + Math.random() * 1.5);
        return ms;
    };

    const typeNext = () => {
        title.textContent = text.slice(0, ++typed);
        if (typed < text.length) timer = setTimeout(typeNext, pause());
        else title.dataset.typing = 'false'; // lets the caret start blinking
    };

    title.textContent = '';
    title.dataset.typing = 'true';
    let timer = setTimeout(typeNext, startDelay);
    signal.addEventListener('abort', () => clearTimeout(timer));
}

function renderTimestamp(footer) {
    const now = new Date();
    footer.textContent = mobileQuery.matches
        ? now.toLocaleDateString()
        : `"Time is but an illusion, yet here we are: ${now.toLocaleString()}"\nA simple timestamp for a complex world`;
}
