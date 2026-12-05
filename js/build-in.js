// The about page's way in on desktop: a few pixel mouse cursors put the page together. One types
// the title, one draws the chapters box open like a selection, and the chapters on screen are
// dragged in from the right edge and set down in their places. Then the cursors leave and the page
// is the visitor's.
//
// Everything is worked out before anything moves: each cursor's route, and from it what every box
// looks like at every moment, sampled 24 times a second. Each element then gets one Web Animation
// that holds each sample until the next (`steps(1, end)`), so the motion is stepped, as everywhere
// on the site, while the routes themselves are a hand's: curved, quick in the middle and slow at
// the ends, a little past the target and back. Moving things change only `transform` and
// `opacity`, which the browser runs on its compositor; nothing runs per frame on the page's thread,
// and when it is over nothing is left behind.

import { rafThrottle, seeded } from './utils.js';

const FPS = 24;
const STEP = 1 / FPS;
const PIXEL = 2; // the cursor's pixel, in screen pixels
const GOLD = '#ffe45c'; // --rpg-gold: what the pointer is on
const WHITE = '#fff'; // the frame's own colour (--frame)
const FRAME = 3; // the frame's width (--frame)

// The arrow, pixel by pixel: B the outline, W the fill. Its tip is the top-left pixel. The size of
// an everyday pointer, a little under twice as large as a screen's own.
const ARROW = [
    'B',
    'BB',
    'BWB',
    'BWWB',
    'BWWWB',
    'BWWWWB',
    'BWWWWWB',
    'BWWWWWWB',
    'BWWWWBBBB',
    'BWWBWWB',
    'BWB BWWB',
    'BB  BWWB',
    'B    BWWB',
    '     BWWB',
    '      BB',
];

// The text beam a pointer turns into over words. Its point is its middle.
const BEAM = [
    'BBB BBB',
    'BWWBWWB',
    'BBBWBBB',
    '  BWB',
    '  BWB',
    '  BWB',
    '  BWB',
    '  BWB',
    '  BWB',
    '  BWB',
    '  BWB',
    '  BWB',
    'BBBWBBB',
    'BWWBWWB',
    'BBB BBB',
];

function pixelSvg(map, className) {
    const paths = { B: '', W: '' };
    map.forEach((row, y) => [...row].forEach((c, x) => (paths[c] !== undefined ? (paths[c] += `M${x} ${y}h1v1h-1z`) : null)));
    const width = Math.max(...map.map((row) => row.length));
    return `<svg class="${className}" width="${width * PIXEL}" height="${map.length * PIXEL}" viewBox="0 0 ${width} ${map.length}" shape-rendering="crispEdges" aria-hidden="true"><path fill="#000" d="${paths.B}"/><path fill="#fff" d="${paths.W}"/></svg>`;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, s) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
const bezier = (a, c, b, s) => lerp(lerp(a, c, s), lerp(c, b, s), s);
// A hand's reach: starts and ends at rest, quickest in the middle (the minimum-jerk curve)
const reach = (u) => u * u * u * (10 - 15 * u + 6 * u * u);
const settle = (u) => 1 - (1 - u) * (1 - u);
const px = (v) => `${Math.round(v)}px`;

/**
 * One cursor's route, planned ahead: where it is at any time, and when its button is down.
 * `speed` scales every move, so the cursors don't work like one machine.
 */
function makeCursor(start, startAt, speed, rand) {
    const moves = []; // { from, to, t0, t1, at(u) }
    const clicks = []; // [down, up] of the short presses, shown as a nudge
    const during = (spans, t) => spans.some(([a, b]) => t >= a && t < b);
    let clock = startAt;
    let here = start;
    let downAt = null;

    const cursor = {
        /** [from, until] spans when it is out of sight (a screen hides the pointer while typing)... */
        hidden: [],
        /** ...and when it is over words, and so shows as the text beam. */
        beam: [],
        isHidden: (t) => during(cursor.hidden, t),
        isBeam: (t) => during(cursor.beam, t),
        get clock() {
            return clock;
        },
        get here() {
            return here;
        },
        wait(seconds) {
            clock += seconds;
            return cursor;
        },
        /** Waits until `time`, if it is later than now. */
        until(time) {
            clock = Math.max(clock, time);
            return cursor;
        },
        /** The short pause of someone aiming before they press. */
        aim() {
            return cursor.wait(0.07 + rand() * 0.05);
        },
        /**
         * Moves to `to` along a gentle curve. Longer reaches take longer, though not in
         * proportion (Fitts' law). A long one goes a few pixels past and comes back, unless
         * it is a drag that has to end exactly (`exact`).
         */
        moveTo(to, { drag = false, exact = false } = {}) {
            const from = here;
            const dx = to[0] - from[0];
            const dy = to[1] - from[1];
            const distance = Math.hypot(dx, dy);
            if (distance < 1) return cursor;
            const duration = speed * (drag ? 1.15 : 1) * (0.1 + 0.085 * Math.log2(1 + distance / 32));
            const bend = (rand() - 0.5) * 0.24 * distance * (drag ? 0.5 : 1);
            const control = [from[0] + dx / 2 - (dy / distance) * bend, from[1] + dy / 2 + (dx / distance) * bend];
            const past = !exact && distance > 80 ? 2 + rand() * 2 : 0;
            const end = [to[0] + (dx / distance) * past, to[1] + (dy / distance) * past];
            const split = past ? 0.84 : 1;
            moves.push({
                from,
                to,
                t0: clock,
                t1: clock + duration,
                at: (u) => (u < split ? bezier(from, control, end, reach(u / split)) : lerp(end, to, settle((u - split) / (1 - split)))),
            });
            clock += duration;
            here = to;
            return cursor;
        },
        press() {
            downAt = clock;
            clock += STEP;
            return cursor;
        },
        release() {
            if (clock - downAt < 0.2) clicks.push([downAt, clock]);
            clock += STEP;
            return cursor;
        },
        click() {
            return cursor.aim().press().wait(STEP).release();
        },
        /** Where the tip is at `t`. */
        at(t) {
            let point = start;
            for (const move of moves) {
                if (t < move.t0) return point;
                if (t < move.t1) return move.at((t - move.t0) / (move.t1 - move.t0));
                point = move.to;
            }
            return point;
        },
        /** Leaves by the nearer side of the screen. */
        leave(width) {
            const right = here[0] > width / 2;
            return cursor.moveTo([right ? width + 40 : -40, here[1] + (rand() - 0.3) * 120]);
        },
        /** Its transform at `t`, placed on the page `origin` (the screen point the page's top-left is at). */
        transform(t, origin) {
            const [x, y] = cursor.at(t);
            const nudge = during(clicks, t) ? PIXEL : 0;
            return `translate(${px(x + nudge - origin[0])}, ${px(y + nudge - origin[1])})`;
        },
    };
    return cursor;
}

/**
 * How far each letter of `element`'s text reaches from its left edge, for typing it out; null
 * when the text isn't a single line of plain text (it then just appears).
 */
function letterStops(element) {
    const text = element.firstChild;
    if (!text || text.nodeType !== Node.TEXT_NODE || text.nextSibling) return null;
    const range = document.createRange();
    range.selectNodeContents(text);
    if (range.getClientRects().length !== 1) return null;
    const left = element.getBoundingClientRect().left;
    const stops = [...text.data].map((_, i) => {
        range.setEnd(text, i + 1);
        const rects = range.getClientRects();
        return rects[rects.length - 1].right - left;
    });
    range.setEnd(text, 1);
    const first = range.getClientRects()[0];
    stops.start = first.left; // where the text begins on screen
    stops.middle = (first.top + first.bottom) / 2; // and the middle of its line
    return stops;
}

/** When each letter of `text` is typed, from `start`, a keystroke every `gap` seconds or so. */
function keystrokes(text, start, [shortest, longest], rand) {
    let t = start;
    return [...text].map((letter, i) => {
        // A word goes down in a run; the space after it, and now and then a letter, waits a little
        const pause = letter === ' ' || text[i - 1] === ' ' ? 0.05 + rand() * 0.04 : rand() < 0.12 ? 0.07 : 0;
        t += shortest + rand() * (longest - shortest) + pause;
        return t;
    });
}

// Text comes in through pixel noise: 3 px cells on a 16 x 16 tile, each with its own seeded moment,
// shown as a few masks that let more of them through each step (.build-noise in css/styles.css).
const NOISE_STEPS = 6;
const NOISE_BLUR = 1.6; // px, at the first step
const NOISE = (() => {
    const rand = seeded(0x5eed);
    const cells = Array.from({ length: 256 }, rand);
    return Array.from({ length: NOISE_STEPS }, (_, step) => {
        let path = '';
        cells.forEach((moment, i) => {
            if (moment < (step + 1) / (NOISE_STEPS + 1)) path += `M${i % 16} ${i >> 4}h1v1h-1z`;
        });
        const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'><path d='${path}'/></svg>`;
        return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    });
})();

/** Mask tracks that bring `element` in through the noise from `start`. */
const noiseIn = (start) => {
    const image = (t) => {
        const step = Math.floor((t - start) / STEP + 1e-6);
        return t < start ? NOISE[0] : step < NOISE_STEPS ? NOISE[step] : 'none';
    };
    // With it, a slight blur that clears as the noise fills in (the owner's choice, 2026-11-05)
    const blur = (t) => {
        const step = Math.max(0, Math.floor((t - start) / STEP + 1e-6));
        return step < NOISE_STEPS ? `blur(${(NOISE_BLUR * (1 - step / NOISE_STEPS)).toFixed(2)}px)` : 'none';
    };
    return { opacity: (t) => (t < start ? 0 : 1), maskImage: image, webkitMaskImage: image, filter: blur };
};

/** A mask track that shows `element` from its top-left corner, `size(t)` ([width, height]) of it. */
const wipe = (size) => {
    const value = (t) => {
        const shown = size(t);
        return shown ? `${px(shown[0])} ${px(shown[1])}` : '100% 100%';
    };
    return { maskSize: value, webkitMaskSize: value };
};

/** A value that becomes `after` at `time`, `before` until then. */
const from = (time, before, after) => (t) => (t < time ? before : after);

/**
 * Turns each element's tracks (a style property as a function of time) into one stepped Web
 * Animation over `total` seconds. A sample that repeats the one before it is left out: the one
 * before is held until something changes anyway.
 */
function play(tracks, total) {
    const count = Math.max(1, Math.ceil(total / STEP));
    return tracks.map(([element, properties]) => {
        const frames = [];
        let last = '';
        for (let i = 0; i <= count; i++) {
            const t = i * STEP;
            const frame = { offset: i / count, easing: 'steps(1, end)' };
            for (const name in properties) frame[name] = properties[name](t);
            const key = JSON.stringify({ ...frame, offset: 0 });
            if (key !== last || i === count) frames.push(frame);
            last = key;
        }
        return element.animate(frames, { duration: count * STEP * 1000, fill: 'both' });
    });
}

/**
 * Plays the build. Resolves once the page is in place: when the cursors are done, at once if the
 * visitor clicks, presses a key that doesn't scroll or the window changes size, or when `signal`
 * ends it. Scrolling lets it carry on.
 *
 * `calm` is for a visitor who has seen it before: the boxes are there from the start as empty grey
 * frames, and the cursors fill each one where it is, so nothing travels across the screen.
 */
export async function buildIn(main, { signal, calm = false }) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const rand = seeded(0x0ab0);

    // Every measurement first, then the writes
    const title = main.querySelector('.about-header h1');
    const subtitle = main.querySelector('.about-subtitle');
    const nav = main.querySelector('.about-nav');
    const navLines = [...nav.querySelectorAll('.about-nav-list > li')];
    const sections = [...main.querySelectorAll('.about-section')];
    const box = new Map([title, subtitle, nav, ...sections].map((element) => [element, element.getBoundingClientRect()]));
    const inView = (element) => box.get(element).bottom > 0 && box.get(element).top < height;
    const titleStops = letterStops(title);
    // The cursors are drawn on the page, not the screen, so a visitor who scrolls while they work
    // takes them along with the boxes they are building (see .build-cursor in css/styles.css)
    const page = document.body.getBoundingClientRect();
    const origin = [page.left, page.top];
    const subtitleStops = letterStops(subtitle);

    const tracks = [];
    const cursors = [];
    const extras = []; // elements added to the page for the build, removed after it
    // Elements given a mask for the build (classes in css/styles.css), taken off after it. Masks,
    // not clip-path: Chrome runs a clip-path animation on the GPU, where it can stall at a step
    // when it is scrolled out of view and back, leaving a title half typed (2026-11-05).
    const masked = new Map(); // element -> class
    const mask = (element, className) => masked.set(element, className);
    const MUTED = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim() || '#888';
    // An empty grey frame until `filled`; the click that fills it shows gold for a moment
    const frameUntil = (filled) => (t) => (t < filled - 2 * STEP ? MUTED : t < filled ? GOLD : WHITE);
    let end = 0;
    const until = (time) => (end = Math.max(end, time));

    // Types `element`'s text out from `start`; returns when each letter goes down.
    const typeOut = (element, stops, start, gaps) => {
        const rect = box.get(element);
        if (!stops) {
            tracks.push([element, { opacity: from(start, 0, 1) }]);
            return [start];
        }
        const times = keystrokes(element.textContent, start, gaps, rand);
        mask(element, 'build-wipe');
        tracks.push([
            element,
            {
                opacity: from(times[0], 0, 1),
                ...wipe((t) => {
                    const typed = times.findLastIndex((time) => time <= t);
                    if (typed === times.length - 1) return null;
                    return [typed < 0 ? 0 : stops[typed] + 2, rect.height];
                }),
            },
        ]);
        return times;
    };

    // The text caret in `element`, from `shown` until `gone`: just after the last letter typed,
    // solid while the keys are going and blinking whenever they rest, as a text field's does.
    const caret = (element, stops, times, shown, gone) => {
        if (!stops) return;
        const rect = box.get(element);
        const style = getComputedStyle(element);
        const size = parseFloat(style.fontSize);
        const bar = document.createElement('div');
        bar.className = 'build-caret';
        bar.style.width = px(Math.max(2, Math.round(size / 10)));
        bar.style.height = px(size);
        bar.style.background = style.color;
        extras.push(bar);
        tracks.push([
            bar,
            {
                opacity: (t) => {
                    if (t < shown || t >= gone) return 0;
                    const typed = times.findLastIndex((time) => time <= t);
                    const rest = t - Math.max(shown, typed < 0 ? shown : times[typed]);
                    return rest < 0.4 || Math.floor((rest - 0.4) / 0.3) % 2 === 1 ? 1 : 0;
                },
                transform: (t) => {
                    const typed = times.findLastIndex((time) => time <= t);
                    const x = typed < 0 ? stops.start - 1 : rect.left + stops[typed] + 2;
                    return `translate(${px(x - origin[0])}, ${px(stops.middle - size / 2 - origin[1])})`;
                },
            },
        ]);
    };

    // 1. The title: a pointer comes in from the top and turns into the text beam over the line.
    //    It clicks where the text will begin, and goes out of sight as the typing starts, as a
    //    screen hides it; the caret it leaves types the title, then the subtitle on the next line,
    //    blinks at the end, and the pointer comes back and goes.
    let typist = null;
    if (inView(title)) {
        const rect = box.get(title);
        const start = titleStops?.start ?? rect.left;
        typist = makeCursor([start - 260, -40], 0, 1, rand);
        typist.moveTo([start - 1, titleStops?.middle ?? rect.top + rect.height / 2]);
        const overText = typist.clock - 0.1;
        typist.click();
        const clicked = typist.clock;
        const titleTimes = typeOut(title, titleStops, clicked + 0.1, [0.045, 0.085]);
        const nextLine = titleTimes.at(-1) + 0.22; // the Enter key, and a breath
        const subtitleTimes = typeOut(subtitle, subtitleStops, nextLine, [0.016, 0.034]);
        const finished = subtitleTimes.at(-1) + 0.45; // a blink at the end
        caret(title, titleStops, titleTimes, clicked, nextLine);
        caret(subtitle, subtitleStops, subtitleTimes, nextLine, finished);
        typist.hidden.push([titleTimes[0], finished]);
        typist.until(finished).wait(0.12);
        // Still over the words when it comes back, until it moves off them
        typist.beam.push([overText, typist.clock + 0.08]);
        until(finished);
        cursors.push(typist);
    }

    // The selection's right and bottom sides, which the mask cuts away, follow the tip as lines
    let navLayer = null;
    const addSides = (rect, tip, held, down, up) => {
        const side = (vertical) => {
            const line = document.createElement('div');
            line.className = 'build-edge';
            line.style.width = px(vertical ? FRAME : rect.width);
            line.style.height = px(vertical ? rect.height : FRAME);
            navLayer.append(line);
            tracks.push([
                line,
                {
                    opacity: (t) => (held(t) ? 1 : 0),
                    transform: (t) => {
                        const [x, y] = tip(clamp(t, down, up));
                        return vertical
                            ? `translate(${px(x - FRAME - origin[0])}, ${px(rect.top - origin[1])}) scaleY(${clamp((y - rect.top) / rect.height, 0, 1)})`
                            : `translate(${px(rect.left - origin[0])}, ${px(y - FRAME - origin[1])}) scaleX(${clamp((x - rect.left) / rect.width, 0, 1)})`;
                    },
                },
            ]);
        };
        side(true);
        side(false);
    };

    // 2. The chapters box, drawn open from corner to corner as a selection would be (or, calm,
    //    filled with a click where it stands).
    let drawer = null;
    // The chapters box is sticky: once the page is scrolled past it, it holds its place on the
    // screen. Its cursor and moving sides go in a layer that is kept on it as the page scrolls
    // (below), so they draw it wherever it is, and nothing jumps when the build ends.
    if (inView(nav)) {
        const rect = box.get(nav);
        drawer = makeCursor([rect.left + 40, height + 40], 0.09, 1.08, rand);
        navLayer = document.createElement('div');
        navLayer.className = 'build-layer';
        extras.push(navLayer);
        let up;
        if (calm) {
            // Already there as an empty frame: one click on it fills it
            drawer.moveTo([rect.left + 34 + rand() * 20, rect.top + 18]).click();
            up = drawer.clock;
            tracks.push([nav, { borderColor: frameUntil(up) }]);
            tracks.push([nav.querySelector('.card-header'), { opacity: from(up, 0, 1) }]);
        } else {
            drawer.moveTo([rect.left, rect.top]).aim().press();
            const down = drawer.clock;
            drawer.moveTo([rect.right - 1, rect.bottom - 1], { drag: true, exact: true });
            up = drawer.clock;
            drawer.release();
            const tip = (t) => drawer.at(t);
            const held = (t) => t >= down && t < up;
            mask(nav, 'build-wipe');
            tracks.push([
                nav,
                {
                    opacity: from(down - STEP, 0, 1),
                    borderColor: (t) => (held(t) ? GOLD : WHITE),
                    ...wipe((t) => {
                        if (t >= up) return null;
                        const [x, y] = tip(Math.max(t, down));
                        return [clamp(x - rect.left, FRAME, rect.width), clamp(y - rect.top, FRAME, rect.height)];
                    }),
                },
            ]);
            addSides(rect, tip, held, down, up);
        }
        // Then its lines come in, one after another
        navLines.forEach((line, i) => tracks.push([line, { opacity: from(up + (i + 1) * 2 * STEP, 0, 1) }]));
        until(up + (navLines.length + 1) * 2 * STEP);
        cursors.push(drawer);
    }

    // 3. The chapters on screen, each peeking in at the right edge, fetched by whichever cursor is
    //    free first and set down in its place (not the one that drew the chapters box, which
    //    keeps to it). Those further down are simply there.
    const fetcher = makeCursor([width + 40, (box.get(sections.find(inView)) ?? box.get(sections[0])).top + 120], 0.17, 0.94, rand);
    const GRAB = [24, 18]; // where a chapter is held, on its header strip
    sections.filter(inView).forEach((section) => {
        const rect = box.get(section);
        const free = [fetcher, typist].filter(Boolean).sort((a, b) => a.clock - b.clock);
        const hand = free[0];
        if (!cursors.includes(hand)) cursors.push(hand);
        const parts = [...section.querySelector('.about-section-body').children];
        if (calm) {
            // Already there as an empty frame: one click on its header strip fills it
            hand.moveTo([rect.left + GRAB[0] + 16 + rand() * 40, rect.top + GRAB[1]]).click();
            const filled = hand.clock;
            tracks.push([section, { borderColor: frameUntil(filled) }]);
            tracks.push([section.querySelector('.card-header'), { opacity: from(filled, 0, 1) }]);
            parts.forEach((part, i) => {
                mask(part, 'build-noise');
                tracks.push([part, noiseIn(filled + (i + 1) * 2 * STEP)]);
            });
            until(filled + (parts.length * 2 + NOISE_STEPS + 1) * STEP);
            return;
        }
        const peekLeft = width - 46;
        hand.moveTo([peekLeft + GRAB[0], rect.top + GRAB[1]]);
        const shown = hand.clock - 0.15;
        // Its edge is a big target: the grab follows the arrival with hardly a pause
        hand.wait(0.03 + rand() * 0.03).press();
        const down = hand.clock;
        hand.moveTo([rect.left + GRAB[0], rect.top + GRAB[1]], { drag: true });
        const up = hand.clock;
        hand.release();
        tracks.push([
            section,
            {
                opacity: from(shown, 0, 1),
                borderColor: (t) => (t >= down && t < up + STEP ? GOLD : WHITE),
                transform: (t) => {
                    if (t < down) return `translate(${px(peekLeft - rect.left)}, 0px)`;
                    if (t < up) {
                        // Held: it trails the tip by a step, lifted a little off the page
                        const [x, y] = hand.at(Math.max(down, t - STEP));
                        return `translate(${px(x - GRAB[0] - rect.left)}, ${px(y - GRAB[1] - rect.top - 3)})`;
                    }
                    // Set down: it drops a touch past its place and comes to rest
                    const after = Math.round((t - up) / STEP);
                    return `translate(0px, ${px([-3, 1][after] ?? 0)})`;
                },
            },
        ]);
        parts.forEach((part, i) => {
            mask(part, 'build-noise');
            tracks.push([part, noiseIn(up + (i + 1) * 2 * STEP)]);
        });
        until(up + (parts.length * 2 + NOISE_STEPS + 1) * STEP);
    });

    if (!tracks.length) return;
    cursors.forEach((cursor) => until(cursor.leave(width).clock));

    // The cursors themselves, on <body> (the page's <main> may carry a transform)
    for (const cursor of cursors) {
        const element = document.createElement('div');
        element.className = 'build-cursor';
        element.innerHTML = pixelSvg(ARROW, 'build-arrow') + (cursor.beam.length ? pixelSvg(BEAM, 'build-beam') : '');
        if (cursor === drawer) navLayer.append(element);
        else extras.push(element);
        tracks.push([element, { transform: (t) => cursor.transform(t, origin) }]);
        const [arrow, beam] = element.children;
        if (cursor.hidden.length || beam) tracks.push([arrow, { opacity: (t) => (cursor.isHidden(t) || cursor.isBeam(t) ? 0 : 1) }]);
        if (beam) tracks.push([beam, { opacity: (t) => (!cursor.isHidden(t) && cursor.isBeam(t) ? 1 : 0) }]);
    }
    document.body.append(...extras);

    // The stylesheet hid what is built until now; from here the animations hold it
    masked.forEach((className, element) => element.classList.add(className));
    main.classList.add('is-built');
    const animations = play(tracks, end + STEP);

    const done = new AbortController();
    const finish = () => animations.forEach((animation) => animation.finish());
    // Scrolling lets it carry on; a click, a key that isn't for scrolling, or a new window size
    // (which would move the boxes from under the cursors) finishes it at once.
    const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '];
    const options = { capture: true, passive: true, signal: done.signal };
    window.addEventListener('pointerdown', finish, options);
    window.addEventListener('keydown', (event) => SCROLL_KEYS.includes(event.key) || finish(), options);
    window.addEventListener('resize', finish, options);
    signal.addEventListener('abort', finish, { signal: done.signal });
    if (navLayer) {
        // How far the chapters box has moved on the page since the start: nothing until the page
        // is scrolled past it, then as far as it has been scrolled since
        const startTop = box.get(nav).top + window.scrollY;
        const follow = rafThrottle(() => {
            navLayer.style.transform = `translateY(${px(nav.getBoundingClientRect().top + window.scrollY - startTop)})`;
        });
        window.addEventListener('scroll', follow, { passive: true, signal: done.signal });
    }

    try {
        await Promise.all(animations.map((animation) => animation.finished));
    } catch {
        // Cancelled from outside: what follows tidies up either way
    } finally {
        done.abort();
        animations.forEach((animation) => animation.cancel());
        masked.forEach((className, element) => element.classList.remove(className));
        extras.forEach((element) => element.remove());
    }
}
