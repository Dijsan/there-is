// A pixel-art night on the philosophy page: someone sits beside a tree on a hill, a lantern at
// their feet, watching the stars, and now and then one falls. It is drawn in code on a small
// canvas that the stylesheet scales up with hard edges, a few times a second like a sprite.
// Clicking the sky sends a star falling where you clicked, which flies out of the picture on the
// left and carries on as one of the page's own meteors (js/meteors.js); clicking the figure CHECKS them.

import { hash, random, reducedMotionQuery, rollingCurve, seeded, threshold, watchInView, whenNear } from './utils.js';

const FPS = 15; // sprite-like, and cheap
const STAR_AREA = 95; // px² of sky for each star
const FALL_EVERY_S = [3.5, 8]; // a star falls by itself this often
const FIREFLIES = 5;
const EXIT = 0.08; // share of the scene's width from the left, past the edge's fade-in, where a clicked star becomes one of the page's meteors
const CLEARANCE = 2; // px a clicked star keeps above the land on its way out
const FLATTEST = 0.15; // radians below level; a star that would need a flatter path falls as the others do

// The site's blues for the night, its RPG gold for what is lit by hand
const SKY_DEEP = '#16284a';
const SKY_GLOW = '#24406e';
const SKY_HORIZON = '#35598f';
// The lantern's light on the air around it: rings of warm light, fainter outwards, as old
// sprites drew a glow. [outer radius in px, colour], innermost first.
const LAMPLIGHT = [
    [2.5, 'rgba(255, 214, 102, 0.34)'],
    [4.5, 'rgba(255, 214, 102, 0.18)'],
    [6.5, 'rgba(255, 214, 102, 0.08)'],
];
const LAMPLIT = '#8a6a22'; // the lantern's light on the figure's front
const LAMP_REACH = 7; // px the lantern's light reaches on the figure, one more when the flame flares
const STAR_COLORS = ['#ffffff', '#e6f2ff', '#a5d8ff', '#58a6ff'];
const MOON = '#e6f2ff';
const MOON_SHADE = '#a5d8ff';
const FAR_HILLS = '#131d31';
const NEAR_HILLS = '#0d1524';
const GROUND = '#070b12';
const SHADOW = '#04060a'; // the tree and the figure
const RIM = '#1c3558'; // moonlight catching an edge
const RIM_BRIGHT = '#5b8fd0';
const GOLD = '#ffe45c';
const GOLD_DIM = '#b8962e';

// The figure, seen from the side and facing the open sky on the left: head tipped back, knees
// drawn up, arms round them. '#' is shadow, 'o' an edge the moon catches, 's' the scarf and 'S'
// its shaded side. The face is in profile against the sky, tipped back: brow, nose, lips and chin
// catch the moon down its left edge, and the scarf is wound round the neck and knotted behind. Only a
// narrow gap under the knees, down to the ground, shows the sky through it, so the shape reads
// as one person sitting rather than a frame with a hole in it.
const FIGURE = [
    '......o###......',
    '....oo#####.....',
    '.....o#####.....',
    '....o######.....',
    '......####......',
    '.....SSsssS.....',
    '.....####sss....',
    '....o#####sS....',
    '....o######.....',
    '....#######.....',
    '...o#######.....',
    '.o##########....',
    'o###########....',
    '###.########....',
    '##...#######....',
    '##...#######....',
    '##...#######....',
    '##...########...',
    '##..##########..',
    '##..##########..',
];
const SCARF_KNOT = { x: 11, y: 6 }; // where the loose end of the scarf starts, in the figure's own pixels
const SCARF_LENGTH = 6; // px of loose end

const LANTERN = ['.#.', 'ggg', 'gGg', 'ggg', '###']; // 'g' glass, 'G' flame

// The tree's crown: overlapping discs as [x, y, radius], measured from the top of the trunk
// for a trunk 30 pixels tall.
const CROWN = [
    [0, -6, 11],
    [-10, -1, 8],
    [10, -2, 9],
    [-5, -12, 8],
    [7, -11, 8],
    [-15, 5, 5],
    [15, 4, 6],
    [1, -17, 6],
];

/** Works out where everything stands in a scene of `width` x `height` pixels. */
function layOut(width, height) {
    const rand = seeded(11);
    const horizon = height - Math.max(14, Math.round(height * 0.2));
    const treeX = Math.round(width * 0.64);
    const hillTop = Math.min(13, Math.round(height * 0.11));
    // The ground rises into a low hill under the tree
    const ground = Array.from(
        { length: width },
        (_, x) => horizon - Math.round(hillTop * Math.exp(-(((x - (treeX - 8)) / (width * 0.3)) ** 2))),
    );

    const farCurve = rollingCurve(rand, 6);
    const nearCurve = rollingCurve(rand, 4);
    const far = Array.from({ length: width }, (_, x) => horizon - Math.round((0.25 + 0.75 * farCurve((x / width) * 6)) * height * 0.13));
    const near = Array.from({ length: width }, (_, x) => horizon - Math.round((0.2 + 0.8 * nearCurve((x / width) * 4)) * height * 0.05));

    const moon = { x: Math.round(width * 0.17), y: Math.round(height * 0.2), radius: Math.max(5, Math.min(9, Math.round(height * 0.07))) };

    const stars = [];
    for (let i = Math.round((width * horizon) / STAR_AREA); i > 0; i--) {
        const star = {
            x: Math.floor(rand() * width),
            y: Math.floor(rand() ** 1.3 * (horizon - 4)), // more of them higher up, where the sky is darker
            color: STAR_COLORS[Math.floor(rand() ** 0.7 * STAR_COLORS.length)],
            big: rand() < 0.08,
            pace: 0.5 + rand() * 2,
            phase: rand() * Math.PI * 2,
        };
        if (Math.hypot(star.x - moon.x, star.y - moon.y) > moon.radius + 4) stars.push(star);
    }

    const trunkHeight = Math.max(22, Math.min(40, Math.round(height * 0.3)));
    const crownScale = trunkHeight / 30;
    const tree = {
        x: treeX,
        base: ground[treeX],
        trunkHeight,
        crown: CROWN.map(([x, y, radius]) => ({ x: Math.round(x * crownScale), y: Math.round(y * crownScale), radius: Math.max(3, Math.round(radius * crownScale)) })),
    };

    const figureX = treeX - 27;
    const figure = { x: figureX, y: ground[figureX + 8] - FIGURE.length + 1 };
    const lanternX = figureX - 7;
    const lantern = { x: lanternX, y: ground[lanternX + 1] - LANTERN.length };

    const blades = [];
    for (let x = 1 + Math.floor(rand() * 4); x < width - 1; x += 2 + Math.floor(rand() * 5)) {
        blades.push({ x, height: 1 + Math.floor(rand() * 2.4), lit: rand() < 0.35, phase: rand() * Math.PI * 2 });
    }

    const fireflies = Array.from({ length: FIREFLIES }, () => ({
        x: figureX - 8 - rand() * width * 0.3,
        lift: 4 + rand() * 14,
        reach: 3 + rand() * 6,
        pace: 0.25 + rand() * 0.4,
        blink: 0.6 + rand() * 0.9,
        phase: rand() * Math.PI * 2,
    }));

    return { width, height, horizon, ground, far, near, moon, stars, tree, figure, lantern, blades, fireflies };
}

/** Runs the scene in `container` (which holds its canvas) until `signal` aborts. */
export function initNightWatch(container, signal) {
    const canvas = container.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const sky = document.createElement('canvas'); // what never moves, behind the stars...
    const land = document.createElement('canvas'); // ...and in front of them
    let scene = null;
    let falling = []; // [{ x, y, vx, vy, age, life, out }] in pixels and seconds; `out` for a clicked star on its way out
    let nextFall = random(1, 3);
    let seconds = 0;
    let inView = true;
    let near = false; // whether the scene has come within a screen of view yet; it is built then, not before
    let frameId = null;
    let lastFrame = 0;

    const dot = (target, x, y, color) => {
        target.fillStyle = color;
        target.fillRect(Math.round(x), Math.round(y), 1, 1);
    };

    /** Fits the canvas to the container in whole screen pixels per art pixel, and draws what stays still. */
    const resize = () => {
        const { clientWidth, clientHeight } = container;
        if (!near || !clientWidth || !clientHeight) return;
        const scale = clientWidth >= 900 ? 5 : clientWidth >= 560 ? 4 : 3;
        const width = Math.floor(clientWidth / scale);
        const height = Math.floor(clientHeight / scale);
        if (scene?.width === width && scene.height === height) return;

        scene = layOut(width, height);
        // Where the side mask's fade ends, in the scene's pixels (the canvas is centred in the container)
        scene.exit = Math.max(0, (clientWidth * EXIT - (clientWidth - width * scale) / 2) / scale);
        scene.scale = scale;
        for (const layer of [canvas, sky, land]) {
            layer.width = width;
            layer.height = height;
        }
        canvas.style.width = `${width * scale}px`;
        canvas.style.height = `${height * scale}px`;
        paintSky(sky.getContext('2d'));
        paintLand(land.getContext('2d'));
        draw();
    };

    /** The night itself: nothing at the top, so the page's own stars show, thickening to a glow at the horizon. */
    const paintSky = (target) => {
        const { width, horizon, moon } = scene;
        for (let y = 0; y < horizon; y++) {
            const depth = y / horizon;
            for (let x = 0; x < width; x++) {
                // Thinner towards the sides as well, so the glow is a dome and not a box
                const dome = 1 - 0.6 * ((x - width / 2) / (width / 2)) ** 2;
                // Part pattern, part scatter: all pattern, the thin upper sky shows as a grid of dots
                const pattern = threshold(x, y) * 0.55 + hash(x + 1, y + 1) * 0.45;
                if ((depth - 0.86) * 2.4 * dome > pattern) dot(target, x, y, SKY_HORIZON);
                else if ((depth - 0.62) * 1.7 * dome > pattern) dot(target, x, y, SKY_GLOW);
                else if (depth ** 1.6 * 0.95 * dome > pattern) dot(target, x, y, SKY_DEEP);
            }
        }
        // A crescent: the disc, less a second disc set off to one side
        const { x: cx, y: cy, radius } = moon;
        for (let y = -radius; y <= radius; y++) {
            for (let x = -radius; x <= radius; x++) {
                const distance = Math.hypot(x, y);
                const lit = distance <= radius && Math.hypot(x - radius * 0.55, y + radius * 0.25) > radius * 0.95;
                if (lit) dot(target, cx + x, cy + y, distance > radius - 1.2 || (x + y) % 3 ? MOON : MOON_SHADE);
            }
        }
    };

    /** Two ranges of hills and the ground, which thins out into the page at the bottom. */
    const paintLand = (target) => {
        const { width, height, far, near, ground } = scene;
        for (let x = 0; x < width; x++) {
            target.fillStyle = FAR_HILLS;
            target.fillRect(x, far[x], 1, height - far[x]);
            target.fillStyle = NEAR_HILLS;
            target.fillRect(x, near[x], 1, height - near[x]);
            for (let y = ground[x]; y < height; y++) {
                const fade = (y - (height - 7)) / 7;
                if (fade > threshold(x, y)) target.clearRect(x, y, 1, 1);
                else dot(target, x, y, y === ground[x] ? RIM : GROUND);
            }
        }
    };

    const paintStars = () => {
        for (const star of scene.stars) {
            const shine = Math.sin(seconds * star.pace + star.phase);
            if (shine < -0.55) continue; // blinked out
            dot(ctx, star.x, star.y, star.color);
            if (star.big && shine > 0.2) {
                for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) dot(ctx, star.x + x, star.y + y, STAR_COLORS[3]);
            }
        }
    };

    const paintFalling = () => {
        for (const star of falling) {
            const speed = Math.hypot(star.vx, star.vy);
            // The tail shortens as the star burns out
            const tail = Math.round(12 * Math.min(1, (star.life - star.age) / 0.35, star.age / 0.12));
            for (let i = tail; i >= 0; i--) {
                const x = star.x - (star.vx / speed) * i;
                const y = star.y - (star.vy / speed) * i;
                if (i > 6 && threshold(Math.round(x), Math.round(y)) < 0.5) continue; // the far end breaks up
                dot(ctx, x, y, i === 0 ? STAR_COLORS[0] : i < 3 ? STAR_COLORS[1] : i < 7 ? STAR_COLORS[2] : STAR_COLORS[3]);
            }
        }
    };

    const paintTree = () => {
        const { x: treeX, base, trunkHeight, crown } = scene.tree;
        // Trunk: flared at the roots, leaning a little away from the hill's edge
        for (let up = 0; up <= trunkHeight; up++) {
            const girth = up < 3 ? 8 - up * 1.5 : up < trunkHeight * 0.6 ? 4 : 3;
            const lean = Math.round(-2 * (up / trunkHeight));
            ctx.fillStyle = SHADOW;
            ctx.fillRect(Math.round(treeX + lean - girth / 2), base - up, Math.round(girth), 1);
            if (up > 4 && up < trunkHeight * 0.75 && up % 3) dot(ctx, Math.round(treeX + lean - girth / 2), base - up, RIM);
        }
        const topX = treeX - 2;
        const topY = base - trunkHeight;
        // Each part of the crown shifts a pixel now and then, as if a light wind moved through it
        const swayed = crown.map((disc, i) => ({ ...disc, x: topX + disc.x + Math.round(Math.sin(seconds * 0.5 + i * 1.9) * 0.62), y: topY + disc.y }));
        ctx.fillStyle = SHADOW;
        for (const disc of swayed) {
            for (let y = -disc.radius; y <= disc.radius; y++) {
                const half = Math.round(Math.sqrt(disc.radius ** 2 - y ** 2));
                ctx.fillRect(disc.x - half, disc.y + y, half * 2 + 1, 1);
            }
        }
        // Moonlight on the crown's upper left edges, where no other part of the crown covers them
        for (const disc of swayed) {
            for (let angle = 185; angle <= 285; angle += 180 / (Math.PI * disc.radius)) {
                const x = disc.x + Math.round(Math.cos((angle * Math.PI) / 180) * disc.radius);
                const y = disc.y + Math.round(Math.sin((angle * Math.PI) / 180) * disc.radius);
                const covered = swayed.some((other) => other !== disc && Math.hypot(x - other.x, y - other.y) < other.radius - 0.5);
                if (!covered) dot(ctx, x, y, angle > 215 && angle < 255 ? RIM_BRIGHT : RIM);
            }
        }
    };

    const paintGrass = () => {
        for (const blade of scene.blades) {
            const top = scene.ground[blade.x];
            const bend = Math.round(Math.sin(seconds * 1.1 + blade.phase) * 0.6);
            for (let up = 1; up <= blade.height; up++) {
                dot(ctx, blade.x + (up === blade.height ? bend : 0), top - up, blade.lit && up === blade.height ? RIM : GROUND);
            }
        }
    };

    const paintSprite = (rows, left, top, colors) => {
        rows.forEach((row, y) => {
            [...row].forEach((cell, x) => {
                if (colors[cell]) dot(ctx, left + x, top + y, colors[cell]);
            });
        });
    };

    /** 1 while the lantern's flame flares up, 0 otherwise. */
    const flare = () => (Math.sin(seconds * 9) + Math.sin(seconds * 5.3) > 0.9 ? 1 : 0);

    const paintLantern = () => {
        const { x, y } = scene.lantern;
        const flicker = flare();
        // Its light: rings that grow a pixel when the flame flares. (A stippled pool read as a
        // square of dots at this size.)
        const outer = LAMPLIGHT.at(-1)[0] + flicker;
        for (let dy = -Math.ceil(outer); dy <= outer; dy++) {
            for (let dx = -Math.ceil(outer); dx <= outer; dx++) {
                const distance = Math.hypot(dx, dy);
                const ring = LAMPLIGHT.find(([radius]) => distance <= radius + flicker);
                if (ring) dot(ctx, x + 1 + dx, y + 2 + dy, ring[1]);
            }
        }
        paintSprite(LANTERN, x, y, { '#': SHADOW, g: GOLD_DIM, G: flicker ? '#fff6c2' : GOLD });
    };

    const paintFigure = () => {
        const { x, y } = scene.figure;
        paintSprite(FIGURE, x, y, { '#': SHADOW, o: RIM_BRIGHT, s: GOLD, S: GOLD_DIM });
        // The lantern catches the edges of the figure that face it, so its front has a shape.
        const flame = { x: scene.lantern.x + 1, y: scene.lantern.y + 2 };
        const reach = LAMP_REACH + 4 + flare();
        FIGURE.forEach((row, dy) => {
            [...row].forEach((cell, dx) => {
                if (cell !== '#' && cell !== 'o') return;
                if (dx > 0 && row[dx - 1] !== '.') return; // only the left-hand edge
                if (Math.hypot(x + dx - flame.x, y + dy - flame.y) <= reach) dot(ctx, x + dx, y + dy, LAMPLIT);
            });
        });
        // The loose end of the scarf: a ribbon two pixels deep at the knot, thinning to one, that
        // hangs down and back in the same light wind as the tree. A gentle wave runs down it,
        // wider towards the tip.
        for (let i = 0; i < SCARF_LENGTH; i++) {
            const wave = Math.sin(seconds * 2.2 - i * 0.7) * (0.15 + i * 0.17);
            const px = x + SCARF_KNOT.x + 1 + i;
            const py = Math.round(y + SCARF_KNOT.y + 0.5 + i * 0.55 + wave); // it hangs as it goes
            dot(ctx, px, py, i < SCARF_LENGTH - 2 ? GOLD : GOLD_DIM);
            if (i < 3) dot(ctx, px, py + 1, GOLD_DIM); // its underside, near the knot
        }
    };

    const paintFireflies = () => {
        for (const fly of scene.fireflies) {
            if (Math.sin(seconds * fly.blink + fly.phase) < 0.1) continue; // dark between glows
            const x = Math.round(fly.x + Math.sin(seconds * fly.pace + fly.phase) * fly.reach);
            if (x < 1 || x >= scene.width - 1) continue;
            const y = scene.ground[x] - fly.lift + Math.sin(seconds * fly.pace * 1.7 + fly.phase * 2) * 3;
            dot(ctx, x, y, GOLD);
        }
    };

    function draw() {
        ctx.clearRect(0, 0, scene.width, scene.height);
        ctx.drawImage(sky, 0, 0);
        paintStars();
        paintFalling();
        ctx.drawImage(land, 0, 0);
        paintTree();
        paintGrass();
        paintLantern();
        paintFigure();
        paintFireflies();
    }

    /**
     * Starts a star falling from (`x`, `y`), or from somewhere in the upper sky. With `out` (a click)
     * it falls no steeper than clears the land all the way to the scene's left edge, and lives until
     * it turns into one of the page's meteors there.
     */
    const fall = (x = random(scene.width * 0.3, scene.width), y = random(1, scene.horizon * 0.3), out = false) => {
        const speed = random(55, 80);
        let slant = random(0.45, 0.75); // radians below level, towards the moon's side
        if (out) {
            const { far, near, ground } = scene;
            for (let at = 0; at < x; at++) {
                const land = Math.min(far[at], near[at], ground[at]) - CLEARANCE;
                slant = Math.min(slant, Math.atan2(land - y, x - at));
            }
            out = slant >= FLATTEST;
            if (!out) slant = random(0.45, 0.75);
        }
        falling.push({ x, y, vx: -Math.cos(slant) * speed, vy: Math.sin(slant) * speed, age: 0, life: out ? Infinity : random(0.8, 1.4), out });
    };

    /**
     * Turns a clicked star into one of the page's meteors where it stands, in screen pixels
     * (js/pages/philosophy.js passes it on to js/meteors.js), and lets this scene's copy go out.
     */
    const handOver = (star) => {
        const box = canvas.getBoundingClientRect();
        const { scale } = scene;
        const detail = {
            x: box.left + (star.x + 0.5) * scale,
            y: box.top + (star.y + 0.5) * scale,
            vx: star.vx * scale,
            vy: star.vy * scale,
            travelled: Math.hypot(star.vx, star.vy) * star.age * scale,
        };
        container.dispatchEvent(new CustomEvent('fall', { detail }));
        star.life = 0;
    };

    const frame = (time) => {
        frameId = requestAnimationFrame(frame);
        const elapsed = (time - lastFrame) / 1000;
        if (elapsed < 1 / FPS) return;
        lastFrame = time;
        if (!inView || !scene) return;

        const step = Math.min(elapsed, 0.2); // after a pause, pick up where it left off
        seconds += step;
        nextFall -= step;
        if (nextFall <= 0) {
            fall();
            nextFall = random(...FALL_EVERY_S);
        }
        for (const star of falling) {
            star.x += star.vx * step;
            star.y += star.vy * step;
            star.age += step;
            if (star.out && star.x <= scene.exit) handOver(star);
        }
        falling = falling.filter((star) => star.age < star.life && star.y < scene.horizon && star.x > -12);
        draw();
    };

    // Laying the scene out paints every pixel of it once. It sits below the fold, so that waits
    // until the visitor is about a screen away instead of taking time from the page's start.
    whenNear(container, signal, '100%').then(() => {
        near = true;
        resize();
    });
    const sizeObserver = new ResizeObserver(resize);
    sizeObserver.observe(container);
    // No need to draw while the scene is off screen.
    watchInView(container, signal, (visible) => (inView = visible));
    signal.addEventListener('abort', () => {
        cancelAnimationFrame(frameId);
        sizeObserver.disconnect();
    });

    /** Where a pointer event is in the scene's own pixels, and whether that is on the figure (lantern included). */
    const locate = (event) => {
        const box = canvas.getBoundingClientRect();
        const x = ((event.clientX - box.left) / box.width) * scene.width;
        const y = ((event.clientY - box.top) / box.height) * scene.height;
        const { figure, lantern } = scene;
        const onFigure = x >= lantern.x - 2 && x <= figure.x + FIGURE[0].length + 4 && y >= figure.y - 3 && y <= figure.y + FIGURE.length + 2;
        return { x, y, onFigure };
    };
    container.addEventListener(
        'pointermove',
        (event) => {
            if (scene) container.style.cursor = locate(event).onFigure ? 'pointer' : '';
        },
        { signal },
    );
    container.addEventListener(
        'click',
        (event) => {
            if (!scene) return; // not laid out yet
            const { x, y, onFigure } = locate(event);
            // The figure can be CHECKED (js/pages/philosophy.js listens for this); the sky sends a star falling
            if (onFigure) container.dispatchEvent(new CustomEvent('check'));
            else if (y < scene.horizon - 6 && !reducedMotionQuery.matches) fall(x, y, true);
        },
        { signal },
    );
    // Without a pointer, the figure is checked by tabbing to the scene and pressing Enter or Space
    container.tabIndex = 0;
    container.addEventListener(
        'keydown',
        (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault(); // Space would otherwise scroll the page
            event.stopPropagation(); // ...and either key would also move the tour's dialogue on (js/rpg.js)
            container.dispatchEvent(new CustomEvent('check'));
        },
        { signal },
    );
    if (reducedMotionQuery.matches) return; // the still picture is enough

    frameId = requestAnimationFrame(frame);
}
