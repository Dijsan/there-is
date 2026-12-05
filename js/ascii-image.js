// Turns the picture beside the hourglass into ASCII art while it is hovered: a soft beam of
// light glides down it, the characters just behind it still scrambling as they settle, leaving
// the image redrawn in shimmering characters of its own colours over a soft glow of the
// picture, and glides back up when the pointer leaves. When the pointer's star (js/cursor-star.js)
// dives into it, it waits for the star to land and turns from there instead: two beams spreading
// up and down from where it went in, which close back on that place when the pointer leaves.

import { hash, reducedMotionQuery } from './utils.js';

const RAMP = ' .:-=+*#%@'; // darkest to brightest
const CELL_WIDTH = 5; // px; a character of the font below is about this wide
const CELL_HEIGHT = 8;
const FONT = `bold ${CELL_HEIGHT}px "Courier New", monospace`;
const SWEEP_MS = 900;
const SHIMMER_MS = 90; // how often the characters flicker
const SHIMMER = 0.14; // how far a cell's brightness wobbles, as a share of the ramp
const BACKDROP = '#0b0f16';
const GLOW = 0.75; // how strongly the picture glows through behind the characters
const HALO = 5; // px of light around each character
// A soft bloom over the characters, the owner's choice (2026-11-05): the drawn characters laid
// over themselves blurred this many px, this strongly, so the bright parts of the picture glow
const BLOOM = { radius: 7, strength: 0.35 };
const MAX_DENSITY = 2;
const DECODE_ROWS = 2.5; // rows behind the beam whose characters are still scrambling
const BEAM = '#e6f2ff'; // the beam's core, the site's near-white blue
const BEAM_GLOW = 'rgba(165, 216, 255, '; // its light, completed with an alpha (the site's pale blue)
const BEAM_TRAIL = 14; // px of light the beam leaves behind it
const STAR_WAIT_MS = 1200; // the longest it waits for a star that said it would dive in

const easeInOut = (t) => t * t * (3 - 2 * t);

/** Runs on the image inside `container` until `signal` aborts. */
export function makeImageAscii(container, signal) {
    const image = container.querySelector('img');
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    container.append(canvas);
    const ctx = canvas.getContext('2d');

    let cells = []; // [{ brightness, colour }] row by row
    let glow = null; // the picture at one pixel per character; stretched back up it becomes a soft glow
    let cols = 0;
    let rows = 0;
    let sampledWidth = 0; // the picture's width when it was last read
    let swept = 0; // 0 = the picture, 1 = all characters
    let target = 0;
    let origin = 0; // where the turn spreads from, as a share of the height: the top, unless a star dove in there
    let waiting = null; // the timer while a star is on its way in
    let frameId = null;
    let lastTime = 0;
    let drawn = ''; // what the canvas currently shows, to skip identical frames
    const bloom = document.createElement('canvas'); // a copy of the characters, to blur back over them (BLOOM)
    const bloomCtx = bloom.getContext('2d');
    let density = 1;

    /** Reads the picture at one sample per character. False if it isn't ready or can't be read. */
    const sample = () => {
        const width = image.clientWidth;
        const height = image.clientHeight;
        if (!image.complete || !width || !height) return false;
        if (width === sampledWidth) return true; // still the size it was sampled at

        cols = Math.ceil(width / CELL_WIDTH);
        rows = Math.ceil(height / CELL_HEIGHT);
        const small = (glow = document.createElement('canvas'));
        small.width = cols;
        small.height = rows;
        const smallCtx = small.getContext('2d', { willReadFrequently: true });
        smallCtx.drawImage(image, 0, 0, cols, rows);
        let pixels;
        try {
            pixels = smallCtx.getImageData(0, 0, cols, rows).data;
        } catch {
            return false; // an image from elsewhere that doesn't allow reading
        }

        cells = [];
        for (let i = 0; i < pixels.length; i += 4) {
            const [red, green, blue] = [pixels[i], pixels[i + 1], pixels[i + 2]];
            const brightest = Math.max(red, green, blue, 1);
            // Characters cover less of a cell than pixels do, so their colour is lifted to keep the picture's glow.
            const lift = Math.min(3, 255 / brightest);
            cells.push({
                brightness: (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255,
                colour: `rgb(${Math.round(red * lift)}, ${Math.round(green * lift)}, ${Math.round(blue * lift)})`,
            });
        }

        density = Math.min(MAX_DENSITY, window.devicePixelRatio || 1);
        canvas.width = bloom.width = width * density;
        canvas.height = bloom.height = height * density;
        ctx.scale(density, density);
        drawn = '';
        sampledWidth = width;
        return true;
    };

    const draw = (time) => {
        const tick = Math.floor(time / SHIMMER_MS);
        // The rows between these have turned (from the top, top is always 0); the beams glide,
        // easing in and out. An edge at the picture's own edge has no beam.
        const reach = easeInOut(swept) * Math.max(origin, 1 - origin) * rows;
        const top = Math.max(0, origin * rows - reach);
        const bottom = Math.min(rows, origin * rows + reach);
        const state = `${top}|${bottom}|${tick}`;
        if (state === drawn) return;
        drawn = state;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (bottom <= top) return;
        const width = canvas.clientWidth;
        const topY = top * CELL_HEIGHT; // where the beams are, to the pixel, not the row
        const bottomY = bottom * CELL_HEIGHT;
        // Everything between the beams has turned; nothing outside them has.
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, width, bottomY - topY);
        ctx.clip();
        ctx.shadowBlur = 0;
        ctx.fillStyle = BACKDROP;
        ctx.fillRect(0, topY, width, bottomY - topY);
        ctx.globalAlpha = GLOW;
        ctx.drawImage(glow, 0, 0, width, canvas.clientHeight);
        ctx.globalAlpha = 1;

        ctx.shadowBlur = HALO;
        ctx.font = FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const moving = swept > 0 && swept < 1;
        for (let row = Math.floor(top); row < bottom; row++) {
            // Just behind a moving beam the characters are still being decoded: any glyph, in a
            // colour between the beam's and their own, settling the further the beam has gone.
            const behind = Math.min(top > 0 ? row + 0.5 - top : Infinity, bottom < rows ? bottom - (row + 0.5) : Infinity);
            const decoding = moving && behind < DECODE_ROWS ? 1 - behind / DECODE_ROWS : 0;
            for (let col = 0; col < cols; col++) {
                const cell = cells[row * cols + col];
                const wobble = (hash(col + 1, row + 1, tick + 1) - 0.5) * SHIMMER;
                const level = Math.min(0.999, Math.max(0, cell.brightness * 1.7 + wobble));
                let glyph = RAMP[Math.floor(level * RAMP.length)];
                if (decoding && hash(col + 7, row + 3, tick) < decoding) glyph = RAMP[1 + Math.floor(hash(col, row, tick + 9) * (RAMP.length - 1))];
                if (glyph === ' ') continue;
                ctx.fillStyle = ctx.shadowColor = decoding > 0.8 ? BEAM : cell.colour; // only the nearest are white
                ctx.fillText(glyph, (col + 0.5) * CELL_WIDTH, (row + 0.5) * CELL_HEIGHT);
            }
        }

        // The bloom: what has turned so far, blurred and added back over itself as light. Still
        // inside the clip, so it never spills below the beam
        bloomCtx.clearRect(0, 0, bloom.width, bloom.height);
        bloomCtx.drawImage(canvas, 0, 0);
        ctx.setTransform(1, 0, 0, 1, 0, 0); // the copy is in the canvas's own pixels
        ctx.shadowBlur = 0;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = BLOOM.strength;
        ctx.filter = `blur(${BLOOM.radius * density}px)`;
        ctx.drawImage(bloom, 0, 0);
        ctx.restore();
        // Each beam: a hairline of light with a soft trail behind it (on the turned side while it
        // spreads, on the picture's side while it closes back), only while it moves.
        if (moving) {
            const beam = (y, outwards) => {
                const back = (target > swept ? -BEAM_TRAIL : BEAM_TRAIL) * outwards;
                const trail = ctx.createLinearGradient(0, y + back, 0, y);
                trail.addColorStop(0, `${BEAM_GLOW}0)`);
                trail.addColorStop(1, `${BEAM_GLOW}0.35)`);
                ctx.shadowBlur = 0;
                ctx.fillStyle = trail;
                ctx.fillRect(0, Math.min(y, y + back), width, BEAM_TRAIL);
                ctx.shadowColor = BEAM_GLOW + '0.9)';
                ctx.shadowBlur = 8;
                ctx.fillStyle = BEAM;
                ctx.fillRect(0, y - 1, width, 1.5);
                ctx.shadowBlur = 0;
            };
            if (top > 0) beam(topY, -1);
            if (bottom < rows) beam(bottomY, 1);
        }
    };

    const frame = (time) => {
        const elapsed = lastTime ? time - lastTime : 0;
        lastTime = time;
        const still = reducedMotionQuery.matches; // then it switches at once and doesn't shimmer
        // Spreading both ways from the middle, each beam has half as far to go, and goes a little quicker
        const step = still ? 1 : elapsed / (SWEEP_MS * Math.max(0.6, origin, 1 - origin));
        swept = target > swept ? Math.min(target, swept + step) : Math.max(target, swept - step);
        draw(still ? 0 : time);
        // Keeps running while the characters are up, for the shimmer; stops once the picture is back.
        frameId = swept !== target || (swept > 0 && !still) ? requestAnimationFrame(frame) : null;
    };

    const sweepTo = (value) => {
        if (!sample()) return;
        target = value;
        if (frameId !== null) return;
        lastTime = 0;
        frameId = requestAnimationFrame(frame);
    };

    const stopWaiting = () => {
        clearTimeout(waiting);
        waiting = null;
    };

    // On the way in it asks whether the pointer's star will dive in (the star says yes by cancelling
    // the event; without one, as with reduced motion or on touch, nothing does). If so it waits for
    // it to land, though not for ever; if not it turns from the top, as it always did. A picture
    // still partly turned keeps the place it was turning from, so nothing jumps.
    container.addEventListener('pointerenter', () => {
        stopWaiting();
        const diving = !container.dispatchEvent(new CustomEvent('star-dive', { bubbles: true, cancelable: true }));
        if (!diving) {
            if (swept === 0) origin = 0;
            sweepTo(1);
            return;
        }
        waiting = setTimeout(() => {
            waiting = null;
            sweepTo(1);
        }, STAR_WAIT_MS);
    }, { signal });
    container.addEventListener('star-landed', (event) => {
        if (waiting === null) return;
        stopWaiting();
        if (swept === 0) origin = event.detail.y;
        sweepTo(1);
    }, { signal });
    container.addEventListener('pointerleave', () => {
        stopWaiting();
        sweepTo(0);
    }, { signal });
    signal.addEventListener('abort', () => {
        stopWaiting();
        cancelAnimationFrame(frameId);
        canvas.remove();
    });
}
