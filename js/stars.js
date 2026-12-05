import { hash, random, reducedMotionQuery, threshold } from './utils.js';

const AREA_PER_STAR = 12000; // px² of screen for each star
const MIN_STARS = 25;
const MAX_STARS = 140;
const MAX_DENSITY = 2; // sharper than this isn't worth the pixels
// The stars are drawn in square pixels this many CSS px wide, on a grid of them, as the night
// scene's are (js/night-watch.js draws its art pixels 3 to 5 px wide).
export const PIXEL = 3;
// px off screen a star travels before it comes back in on the other side. More than a star's own
// drift (driftY), so only scrolling ever carries one round, never its drift near an edge.
const WRAP_MARGIN = 90;
// Each star's tint is one of three, by share: most the first, some the second, a few the third.
const SHARES = [0.6, 0.3, 0.1];
// On the philosophy page, the night scene's star colours: blue, paler, near white.
export const NIGHT_TINTS = ['#58a6ff', '#a5d8ff', '#e6f2ff'];
// On the home and about pages, whose sky is deeper and nearly black (--bg-deep in css/styles.css),
// quieter stars as a dark sky has them: grey-blue, pale, white, and a little dimmer.
const DEEP_TINTS = ['#7f90ad', '#b9c6dc', '#f2f5fa'];
const DEEP_DIM = 0.8;
const BIG_SHARE = 0.08; // stars that flash a cross of pixels at their brightest
// Nearer stars are brighter, in three steps rather than a smooth range, as a pixel palette would have it
const LEVELS = [0.45, 0.7, 1];
// The sky behind the stars, from the foot of the screen up: bands of the pixel scenes' night
// colours (js/night-watch.js), lighter towards the top, meeting in the 4x4 dither the scenes shade
// with. It is the pixel answer to a smooth gradient. The first colour is the page's own (--bg-deep,
// --bg in css/styles.css), so the foot of the screen is unchanged.
const DEEP_SKY = ['#06080f', '#070b12', '#0a1120', '#0d1524'];
const NIGHT_SKY = ['#0a1020', '#0d1524'];
const SEAM = 0.3; // share of the way from one band to the next that is dithered
// A still grain over it: this share of its pixels is one colour lighter or darker
const GRAIN = 0.04;

let parallax = 0; // share of the page's scroll that the nearest stars move by (see setStarParallax)
let night = false; // whether the sky is the night scene's (see setStarNight)
let redrawStill = null; // with reduced motion the stars are drawn once; this draws them again
let repaintSky = null; // paints the sky again in the other night's colours (see setStarNight)
let paused = false; // see setStarsPaused

/**
 * Makes the stars move with the page's scroll, the nearer ones further, by up to `strength` of
 * the distance scrolled. 0 keeps them where they are.
 */
export function setStarParallax(strength) {
    parallax = strength;
}

/**
 * Colours the stars as the philosophy page's night scene does (true), or as the deeper, quieter
 * sky of the other pages (false).
 */
/** Stops drawing the field while something covers the whole screen (the journey), and starts again. */
export function setStarsPaused(on) {
    paused = on;
}

export function setStarNight(on) {
    night = on;
    repaintSky?.();
    redrawStill?.();
}

const rgb = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));

/**
 * Paints the banded sky onto `canvas`, one canvas pixel to an art pixel. It stays still, so it is
 * painted only when the screen or the night changes, never per frame.
 */
function paintSky(canvas) {
    const { width, height } = canvas;
    // A page opened where it has no size yet (a tab opened in the background, a hidden frame) has
    // no sky to paint; the resize that gives it one paints it.
    if (!width || !height) return;
    const colors = (night ? NIGHT_SKY : DEEP_SKY).map(rgb);
    const last = colors.length - 1;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(width, height);
    for (let y = 0; y < height; y++) {
        // How far up the screen, in bands: the middle of each band is a whole number
        const rise = (1 - y / Math.max(1, height - 1)) * last;
        const band = Math.floor(rise);
        const across = Math.min(1, Math.max(0, (rise - band - 0.5) / SEAM + 0.5));
        for (let x = 0; x < width; x++) {
            let i = Math.min(last, across > threshold(x, y) ? band + 1 : band);
            const grain = hash(x, y, 7);
            if (grain < GRAIN / 2) i = i > 0 ? i - 1 : 1;
            else if (grain > 1 - GRAIN / 2) i = i < last ? i + 1 : i - 1;
            const [r, g, b] = colors[i];
            const at = (y * width + x) * 4;
            image.data[at] = r;
            image.data[at + 1] = g;
            image.data[at + 2] = b;
            image.data[at + 3] = 255;
        }
    }
    ctx.putImageData(image, 0, 0);
}

function createStar() {
    let pick = Math.random();
    const tint = SHARES.findIndex((share) => (pick -= share) < 0);
    const nearness = Math.random() ** 2.5; // many far ones, a few near
    return {
        // Where it rests, as a share of the screen, so the field keeps its shape when the window changes
        x: Math.random(),
        y: Math.random(),
        depth: 0.25 + 0.75 * nearness, // how near it seems, 0-1: near stars move further on scroll
        tint: Math.max(0, tint),
        level: LEVELS[Math.min(LEVELS.length - 1, Math.floor(nearness * LEVELS.length))],
        big: Math.random() < BIG_SHARE,
        // It wanders off to one side and back, slowly...
        driftX: random(-70, 70),
        driftY: random(-70, 70),
        driftPeriod: random(30, 60),
        // ...and twinkles, each at its own pace.
        twinkle: random(0.4, 1.6),
        phase: random(0, Math.PI * 2),
    };
}

/**
 * Draws the drifting, twinkling star field behind every page. Call once.
 * With reduced motion the stars are drawn where they rest and stay still.
 */
export function initStars() {
    const canvas = document.createElement('canvas');
    canvas.className = 'stars';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
    const sky = document.createElement('canvas');
    sky.className = 'sky';
    sky.setAttribute('aria-hidden', 'true');
    document.body.prepend(sky);
    repaintSky = () => paintSky(sky);

    const ctx = canvas.getContext('2d');
    let stars = [];
    let width = 0;
    let height = 0;
    let density = 0; // device pixels per CSS pixel the canvas was last sized for

    /**
     * One art pixel, snapped to the grid: a star moves a whole pixel at a time, as a sprite does.
     * The grid is counted in screen pixels, so at a scaling such as 125% every art pixel is the same
     * whole number of screen pixels and keeps hard edges. (dx, dy) steps that many art pixels across.
     */
    const dot = (x, y, dx = 0, dy = 0) => {
        const size = Math.max(1, Math.round(PIXEL * density)); // screen pixels per art pixel
        const gx = Math.round((x * density) / size) + dx;
        const gy = Math.round((y * density) / size) + dy;
        ctx.fillRect((gx * size) / density, (gy * size) / density, size / density, size / density);
    };

    const draw = (seconds) => {
        ctx.clearRect(0, 0, width, height);
        const scrolled = parallax ? window.scrollY * parallax : 0;
        const span = height + WRAP_MARGIN * 2;
        const tints = night ? NIGHT_TINTS : DEEP_TINTS;
        const dim = night ? 1 : DEEP_DIM;
        for (const star of stars) {
            const drift = 0.5 - 0.5 * Math.cos(((seconds / star.driftPeriod) * 2 + star.phase) * Math.PI);
            const x = star.x * width + star.driftX * drift;
            // Scrolled up out of view, it comes back in at the bottom, so the sky never runs out.
            const lifted = star.y * height + star.driftY * drift - scrolled * star.depth + WRAP_MARGIN;
            const y = (((lifted % span) + span) % span) - WRAP_MARGIN;
            // It twinkles as the night scene's stars do: now and then it blinks out, and a big one
            // flashes a cross of pixels at its brightest. Still (reduced motion), every star is lit.
            const shine = seconds ? Math.sin(seconds * star.twinkle + star.phase) : 0;
            if (shine < -0.75) continue;
            ctx.globalAlpha = star.level * dim;
            ctx.fillStyle = tints[star.tint];
            dot(x, y);
            if (star.big && shine > 0.5) {
                ctx.globalAlpha = star.level * dim * 0.6;
                for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) dot(x, y, dx, dy);
            }
        }
    };

    /** Fits the canvas to the window and keeps the number of stars in step with its area. */
    const resize = () => {
        // The canvas is as tall as the screen with the browser's bars hidden (see css/styles.css), so a
        // phone's address bar sliding away while scrolling changes nothing here and the stars stay put.
        // A window moved to a screen of another density is the same size but needs sizing again.
        const wanted = Math.min(MAX_DENSITY, window.devicePixelRatio || 1);
        if (canvas.clientWidth === width && canvas.clientHeight === height && wanted === density) return;
        density = wanted;
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        canvas.width = width * density;
        canvas.height = height * density;
        ctx.scale(density, density);

        // The sky's art pixels are the stars' size, a whole number of screen pixels each, so they
        // keep hard edges at any scaling; the canvas is stretched to that without smoothing.
        const size = Math.max(1, Math.round(PIXEL * density));
        sky.width = Math.ceil((width * density) / size);
        sky.height = Math.ceil((height * density) / size);
        sky.style.width = `${(sky.width * size) / density}px`;
        sky.style.height = `${(sky.height * size) / density}px`;
        paintSky(sky);

        const count = Math.round(Math.min(MAX_STARS, Math.max(MIN_STARS, (width * height) / AREA_PER_STAR)));
        while (stars.length < count) stars.push(createStar());
        stars.length = count;
        if (reducedMotionQuery.matches) draw(0);
    };

    resize();
    window.addEventListener('resize', resize);
    if (reducedMotionQuery.matches) {
        redrawStill = () => draw(0);
        return;
    }

    // The browser stops calling this while the tab is hidden, so the field costs nothing then.
    // The stars keep their own clock, which only runs while they are drawn: on the page's clock,
    // a tab hidden for a minute, a computer woken from sleep or the journey's pause would bring
    // every star back at once, jumped to wherever its drift had got to in the meantime. A frame
    // counts for at most MAX_STEP_S, so after a gap the field carries on from where it was.
    const MAX_STEP_S = 0.1;
    let clock = 0;
    let last = 0;
    requestAnimationFrame(function frame(time) {
        if (!paused) {
            clock += last ? Math.min(MAX_STEP_S, Math.max(0, (time - last) / 1000)) : 0;
            draw(clock || 0.001); // 0 is the still field (reduced motion), so never quite 0
        }
        last = time;
        requestAnimationFrame(frame);
    });
}
