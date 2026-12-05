// Makes a block-letter ASCII banner react to the mouse:
//   - a spotlight follows the pointer (drawn by the stylesheet from --mx / --my),
//   - the block letters near the pointer flicker between solid and shaded blocks,
//   - a click sends a ring of scrambled characters rippling outwards.
// By itself, while it is on screen, the stars in the art (its "*") twinkle: each one in turn
// shrinks to a "+" and a "." and grows back.
// Letters and punctuation are left alone under the pointer, so text inside the art stays readable.
// What it returns lets another script take the art over for a while (js/night-village.js).

import { artRows, watchInView } from './utils.js';

// The block-letter characters: these are the ones that flicker, and what they flicker into.
// All four come from the same Unicode block, so every swap has the same width.
const GLYPHS = '█▓▒░';
const SCRAMBLE_RADIUS = 90; // px around the pointer
const RIPPLE_SPEED = 550; // px per second
const RIPPLE_WIDTH = 28; // px
const TICK_MS = 50;
const STAR = '*';
const STAR_FRAMES = '+.+'; // what a star passes through when it twinkles
const STAR_FRAME_MS = 220;
const STAR_PERIOD_MS = 3600; // from one twinkle of a star to its next
const STAR_STAGGER_MS = 800; // how much later each row's star twinkles than the row above
const STAR_TICK_MS = 110; // how often the stars are looked at for a change of frame

/** The character a star on `row` shows at `now`: itself, except during its short twinkle. */
function starAt(row, now) {
    const sinceTwinkle = (now + row * STAR_STAGGER_MS) % STAR_PERIOD_MS;
    return STAR_FRAMES[Math.floor(sinceTwinkle / STAR_FRAME_MS)] ?? STAR;
}

const randomGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

/**
 * Runs until `signal` aborts. `pre` must contain only the art's text. Returns `{ cover, pause }`:
 * `cover(fn)` hands every cell to `fn(x, y, now)` first (its centre in px relative to the art),
 * which returns the character to show there or undefined to leave the cell as it would be;
 * `cover(null)` gives the art back. `pause()` stops all drawing until the next `cover`.
 * Returns nothing when the visitor prefers reduced motion.
 */
export function makeAsciiInteractive(pre, signal) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const lines = artRows(pre.textContent);
    const original = lines.join('\n');
    const columns = Math.max(...lines.map((line) => line.length));
    let pointer = null; // { x, y } in px relative to the art, while hovering
    let ripples = []; // [{ x, y, start }]
    let timer = null;
    let inView = false;
    const starRows = lines.flatMap((line, row) => (line.includes(STAR) ? [row] : []));
    let starsShown = ''; // the stars' frames as last drawn while nothing else moves
    let idle = false; // whether the timer waiting is only the stars' slow tick
    let cover = null; // see the comment above
    let paused = false;

    const render = () => {
        if (paused) return;
        const now = performance.now();
        if (ripples.length) {
            const farthest = Math.hypot(pre.clientWidth, pre.clientHeight);
            ripples = ripples.filter((ripple) => ((now - ripple.start) / 1000) * RIPPLE_SPEED < farthest);
        }

        if (!pointer && ripples.length === 0 && !cover) {
            if (!inView || starRows.length === 0) {
                pre.textContent = original;
                starsShown = '';
                timer = null;
                idle = false;
                return;
            }
            // Left alone, the stars are all that moves: nothing is redrawn until one changes its frame.
            const stars = starRows.map((row) => starAt(row, now)).join('');
            if (stars !== starsShown) {
                starsShown = stars;
                pre.textContent = lines.map((line, row) => line.replaceAll(STAR, starAt(row, now))).join('\n');
            }
            timer = setTimeout(render, STAR_TICK_MS);
            idle = true;
            return;
        }

        idle = false;
        starsShown = '';
        const cellWidth = pre.clientWidth / columns;
        const cellHeight = pre.clientHeight / lines.length;
        const scrambled = (char, x, y, row) => {
            const covered = cover?.(x, y, now);
            if (covered !== undefined) return covered;
            if (char === ' ') return char;
            if (char === STAR) char = starAt(row, now);
            const onRipple = ripples.some((ripple) => {
                const radius = ((now - ripple.start) / 1000) * RIPPLE_SPEED;
                return Math.abs(Math.hypot(x - ripple.x, y - ripple.y) - radius) < RIPPLE_WIDTH / 2;
            });
            if (onRipple) return randomGlyph();
            if (!pointer || !GLYPHS.includes(char)) return char;
            // More likely to flicker the closer it is to the pointer.
            const nearness = 1 - Math.hypot(x - pointer.x, y - pointer.y) / SCRAMBLE_RADIUS;
            return Math.random() < nearness ? randomGlyph() : char;
        };

        pre.textContent = lines
            .map((line, row) =>
                Array.from(line, (char, column) =>
                    scrambled(char, (column + 0.5) * cellWidth, (row + 0.5) * cellHeight, row),
                ).join(''),
            )
            .join('\n');
        timer = setTimeout(render, TICK_MS);
    };

    const start = () => {
        if (paused) return;
        // The stars' tick can be most of STAR_TICK_MS away; the pointer shouldn't wait for it.
        if (idle) clearTimeout(timer);
        else if (timer !== null) return;
        render();
    };

    const moveSpotlight = (x, y) => {
        pre.style.setProperty('--mx', `${x}px`);
        pre.style.setProperty('--my', `${y}px`);
    };

    pre.classList.add('is-interactive');
    watchInView(pre, signal, (visible) => {
        inView = visible;
        if (visible) start();
    });
    pre.addEventListener(
        'pointermove',
        (event) => {
            pointer = { x: event.offsetX, y: event.offsetY };
            moveSpotlight(pointer.x, pointer.y);
            start();
        },
        { signal },
    );
    pre.addEventListener(
        'pointerleave',
        () => {
            pointer = null;
            moveSpotlight(-999, -999);
        },
        { signal },
    );
    pre.addEventListener(
        'pointerdown',
        (event) => {
            ripples.push({ x: event.offsetX, y: event.offsetY, start: performance.now() });
            start();
        },
        { signal },
    );
    signal.addEventListener('abort', () => clearTimeout(timer));

    return {
        cover(fn) {
            cover = fn;
            paused = false;
            start();
        },
        pause() {
            paused = true;
            clearTimeout(timer);
            timer = null;
            idle = false;
        },
    };
}
