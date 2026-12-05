// The philosophy page's marquee, drawn as a strip of character cells with textmode.js
// (https://code.textmode.art): the sentence decodes out of noise on the right, drifts
// through a band of stardust, and crumbles away on the left.

import { hash, watchInView, whenNear } from './utils.js';

const TEXTMODE_URL = '/vendor/textmode.esm.js'; // served from this site (see vendor.mjs), fetched when the marquee starts

const ROWS = 5; // the sentence runs along the middle one
const SPEED = 5; // cells per second
const EDGE = 12; // cells over which the text decodes in and crumbles out, at most
const EDGE_SHARE = 0.18; // ...and no more than this share of the strip, so narrow screens keep readable text
const POINTER_RADIUS = 4; // cells around the cursor that fall back into noise
const SEPARATOR = '  *  '; // between two passes of the sentence
const KEY_WORDS = /wisdom|meaning|purpose/gi;

const NOISE_GLYPHS = '#%&$@=+*/\\<>';
const DUST_GLYPHS = '.:+*';

// The site's palette (see :root in css/styles.css)
const BLUE = [88, 166, 255];
const PALE = [165, 216, 255];
const TEXT = [201, 209, 217];
const WHITE = [255, 255, 255]; // the key words

const mixed = [0, 0, 0];
/** Blends two colours. The result is one shared array, overwritten by the next call, so a frame allocates nothing. */
function mix(from, to, amount) {
    for (let i = 0; i < 3; i++) mixed[i] = from[i] + (to[i] - from[i]) * amount;
    return mixed;
}
const pick = (glyphs, random) => glyphs[Math.floor(random * glyphs.length)];

/**
 * Draws `glyphs` side by side in the font of `element`, as a sheet textmode.js can use as its
 * character set. That way the marquee is set in exactly the font the rest of the page uses,
 * whichever one the visitor's system resolves it to.
 */
function createGlyphSheet(glyphs, element, density) {
    const { fontFamily, fontSize, fontWeight } = getComputedStyle(element);
    // Drawn in screen pixels, and each tile a whole number of them: the sheet must divide evenly
    // into its columns, which a fractional density (125%, 150% scaling) would otherwise break.
    const size = parseFloat(fontSize) * density;
    const font = `${fontWeight} ${size}px ${fontFamily}`;
    const sheet = document.createElement('canvas');
    const context = sheet.getContext('2d');
    context.font = font;
    const tileWidth = Math.ceil(context.measureText('M').width);
    const tileHeight = Math.round(size * 1.25);

    sheet.width = glyphs.length * tileWidth;
    sheet.height = tileHeight;
    context.font = font; // resizing the canvas reset it
    context.fillStyle = '#fff';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    [...glyphs].forEach((glyph, i) => context.fillText(glyph, (i + 0.5) * tileWidth, tileHeight / 2));
    return { source: sheet, columns: glyphs.length, rows: 1, map: [glyphs], fontSize: tileHeight };
}

/**
 * Replaces the CSS marquee inside `wrapper` with a textmode one until `signal` aborts.
 * The CSS marquee stays as it is when the library can't be loaded, WebGL2 is missing,
 * or the visitor prefers reduced motion.
 */
export async function initTextmodeMarquee(wrapper, signal) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // Starting textmode.js means fetching it and setting up WebGL, which is the heaviest thing
    // this page does. The marquee is below the fold, so that waits until it is a quarter of a
    // screen away (on a phone it starts out closer than a whole screen, which would mean at once).
    await whenNear(wrapper, signal, '25%');
    if (signal.aborted) return;

    const sentence = wrapper.querySelector('.continuous-text span').textContent.trim();
    const text = sentence + SEPARATOR;
    const isKeyWord = new Array(text.length).fill(false);
    for (const match of sentence.matchAll(KEY_WORDS)) {
        isKeyWord.fill(true, match.index, match.index + match[0].length);
    }

    const pixelDensity = Math.min(2, window.devicePixelRatio || 1);
    const glyphs = [...new Set(text + NOISE_GLYPHS + DUST_GLYPHS)].join('');

    let t;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    try {
        const { textmode } = await import(TEXTMODE_URL);
        if (signal.aborted) return;
        wrapper.querySelector('.continuous-text').append(canvas);
        t = textmode.create({ canvas, pixelDensity });
    } catch (error) {
        console.warn('Textmode marquee unavailable, keeping the plain one:', error);
        canvas.remove();
        return;
    }

    let cellWidth = 0; // in CSS pixels
    /** Fits the canvas to the wrapper, one cell wider so it can slide by a fraction of a cell. */
    const resize = () => {
        if (!t.grid) return;
        // The grid measures its cells in device pixels, the canvas is sized in CSS pixels.
        cellWidth = t.grid.cellWidth / pixelDensity;
        const cols = Math.ceil(wrapper.clientWidth / cellWidth) + 1;
        t.resizeCanvas(cols * cellWidth, (ROWS * t.grid.cellHeight) / pixelDensity);
    };

    // Grid coordinates are centred; this draws one glyph at a column and row counted from the top left.
    const put = (col, row, glyph, color, alpha = 1) => {
        t.push();
        t.translate(col - Math.floor(t.grid.cols / 2), row - Math.floor(t.grid.rows / 2));
        t.char(glyph);
        t.charColor(color[0], color[1], color[2], alpha * 255);
        t.cellColor(0, 0, 0, 0); // let the page's starfield show through
        t.point();
        t.pop();
    };

    let pointerCol = null;
    wrapper.addEventListener(
        'pointermove',
        (event) => (pointerCol = (event.clientX - canvas.getBoundingClientRect().left) / cellWidth),
        { signal },
    );
    wrapper.addEventListener('pointerleave', () => (pointerCol = null), { signal });

    t.draw(() => {
        t.clear();
        const { cols, rows } = t.grid;
        const time = performance.now() / 1000;
        const scroll = time * SPEED;
        const scrolled = Math.floor(scroll);
        const tick = Math.floor(time * 14); // how often the noise changes
        const textRow = Math.floor(rows / 2);
        const edge = Math.min(EDGE, Math.floor(cols * EDGE_SHARE));
        // The grid moves a whole cell at a time; sliding the canvas covers the fraction in between.
        canvas.style.transform = `translateX(${-(scroll - scrolled) * cellWidth}px)`;

        for (let col = 0; col < cols; col++) {
            const place = scrolled + col; // this column's position along the endless strip
            const index = place % text.length;
            const decode = Math.max(0, 1 - (cols - 1 - col) / edge); // 1 at the right edge
            const crumble = Math.max(0, 1 - col / edge); // 1 at the left edge
            const nearPointer = pointerCol !== null && Math.abs(col - pointerCol) < POINTER_RADIUS;

            // Stardust above and below, thinning out away from the sentence
            for (let row = 0; row < rows; row++) {
                if (row === textRow) continue;
                const distance = Math.abs(row - textRow);
                const speck = hash(place, row + 11); // fixed for this cell, so the dust travels with the text
                const density = t.noise(place * 0.07, row * 0.8, time * 0.3) * 0.9 - 0.2 - distance * 0.1;
                if (speck > density) continue;
                const twinkle = 0.5 + 0.5 * Math.sin(time * 2.4 + speck * 60);
                const glyph = DUST_GLYPHS[Math.floor(twinkle * (DUST_GLYPHS.length - 0.01))];
                put(col, row, glyph, mix(BLUE, PALE, twinkle), 0.2 + twinkle * 0.5);
            }

            // Every character has its own point along the way where it resolves, and where it turns to dust
            const resolveAt = hash(place, 2);
            let glyph = text[index];
            let color = isKeyWord[index] ? WHITE : mix(BLUE, TEXT, 0.5 + 0.5 * Math.sin(place * 0.16 - time * 1.8));
            let alpha = 1;
            if (resolveAt < decode || (nearPointer && hash(place, tick) < 0.7)) {
                glyph = pick(NOISE_GLYPHS, hash(place + 7, tick));
                color = mix(BLUE, PALE, hash(place, tick + 3));
                alpha = 0.85 - decode * 0.5;
            } else if (resolveAt < crumble) {
                glyph = glyph === ' ' ? ' ' : crumble - resolveAt < 0.25 ? ':' : '.';
                color = BLUE;
                alpha = 0.7 - crumble * 0.4;
            }
            if (glyph !== ' ') put(col, textRow, glyph, color, alpha);
        }
    });

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(wrapper);
    // No need to draw while the marquee is off screen.
    watchInView(wrapper, signal, (visible) => {
        if (t.isDisposed) return; // torn down early, when the context was lost
        if (visible) t.loop();
        else t.noLoop();
    });

    const teardown = () => {
        if (t.isDisposed) return;
        resizeObserver.disconnect();
        canvas.remove();
        wrapper.classList.remove('is-textmode');
        t.destroy();
    };
    signal.addEventListener('abort', teardown);
    // The browser can take the WebGL context away (GPU reset, too many contexts), which would leave
    // the last frame standing still; the plain marquee takes over again instead.
    canvas.addEventListener('webglcontextlost', teardown);

    // The canvas stays hidden (see css/styles.css) until `is-textmode` is set, so a marquee that
    // never gets this far leaves the plain one untouched.
    t.setup(async () => {
        try {
            await t.loadTileset(createGlyphSheet(glyphs, wrapper, pixelDensity));
            resize();
            wrapper.classList.add('is-textmode');
        } catch (error) {
            console.warn('Textmode marquee unavailable, keeping the plain one:', error);
            teardown();
        }
    });
}
