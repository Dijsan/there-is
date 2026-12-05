// The closing scene: CONTINUE lit up over a city street at night, after a picture the owner gave
// (2026-10-24), with a tree at the kerb and a shop sign that says "To learn and grow". It is
// pixel art drawn in code, 172 x 58 pixels shown three screen pixels each, every colour from one
// palette (PALETTE), light and shade laid on in an ordered dither as in the other pixel scenes;
// the sign's words are written over it in the site's pixel face, at the screen's own sharpness.
// Then all of it is shown through an old television (js/crt.js), after a video the owner gave.
// The first time the scene comes into view the tree grows from its foot: up the trunk, out along
// the branches, then into the leaves. Then it lives through the year, over and over: wind runs
// through the leaves and now and then one drifts down; they turn, fall outermost first, the
// branches stand bare a while, and buds come back. Fireflies wander, stars twinkle, the
// reflections ripple, and a band of light passes over now and then, as over the ASCII art. The
// pointer carries a lantern, and a click in the leaves shakes a few down.

import { makeCrt } from './crt.js';
import { hash, reducedMotionQuery, seeded, threshold, watchInView } from './utils.js';

const WIDTH = 172; // pixels; MANUAL: the stylesheet's .street-scene is this many --px wide...
const HEIGHT = 58; // ...and this many high
const SCREEN_PIXELS = 3; // ...where --px is this many screen pixels
const FPS = 12; // sprite-like, and cheap

// One palette for everything, from the owner's picture: night blues and plums, the sign's
// oranges and greens, a wet street's pinks. LIGHTER and DARKER step each colour along it, for
// light and shade.
const HEX = [
    '#0e0d22', '#1b1a38', '#2c2d5c', '#4b2b54', '#6d3f6e', '#a596bd', '#c2305e', '#ef7b98', '#5a2a1e',
    '#8a4128', '#e5832f', '#f7b46a', '#ffe17c', '#fff3d9', '#13704b', '#2fb873', '#8be0a4',
];
const PALETTE = HEX.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
const [NIGHT, DUSK, SKYLINE, PLUM, PLUM_LIGHT, LILAC, MAGENTA, PINK, BROWN_DARK, BROWN, ORANGE, PEACH, YELLOW, CREAM] =
    PALETTE.keys();
const [GREEN_DARK, GREEN, GREEN_LIGHT] = [14, 15, 16];
const LIGHTER = [DUSK, SKYLINE, PLUM, PLUM_LIGHT, LILAC, CREAM, PINK, PEACH, BROWN, ORANGE, PEACH, YELLOW, CREAM, CREAM, GREEN, GREEN_LIGHT, CREAM];
const DARKER = [NIGHT, NIGHT, DUSK, DUSK, PLUM, PLUM_LIGHT, PLUM, MAGENTA, DUSK, BROWN_DARK, BROWN, ORANGE, PEACH, YELLOW, DUSK, GREEN_DARK, GREEN];
const TURNED = { [GREEN_DARK]: BROWN, [GREEN]: ORANGE, [GREEN_LIGHT]: YELLOW }; // a leaf in autumn
const isSky = (color) => color === NIGHT || color === DUSK;

const STREET = 44; // the kerb's row; the wet street runs below it to the frame
const WORD = { x: 5, y: 5, scale: 2 }; // CONTINUE, in pixels twice the font's
const SIGN = { x: 6, y: 26, width: 118, height: 13, stripes: 14, gap: 2 }; // the shop sign
// Its words, the "g" a tired tube that goes out three times every few seconds
const SIGN_WORDS = ['To learn and ', 'g', 'row'];
const SIGN_FONT_SIZE = 11; // px, on the page's scale
const TUBE_CYCLE = 72; // frames
const TUBE_OUT = [63, 65, 67]; // the frames of each cycle it is out
const TREE = { x: 150, top: 24, crownY: 15 };
// The crown: overlapping discs as [x, y, radius] from its middle
const CROWN = [
    [0, 0, 10],
    [-9, 4, 7],
    [9, 4, 8],
    [-5, -6, 7],
    [6, -5, 7],
    [0, -9, 5],
    [-13, 9, 4],
    [13, 9, 4],
];
// The letters of CONTINUE, '#' a pixel
const FONT = {
    C: ['.#####', '##...#', '##....', '##....', '##....', '##....', '##...#', '.#####'],
    O: ['.####.', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '.####.'],
    N: ['##...#', '###..#', '####.#', '##.###', '##..##', '##...#', '##...#', '##...#'],
    T: ['######', '######', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..'],
    I: ['####', '####', '.##.', '.##.', '.##.', '.##.', '####', '####'],
    U: ['##...#', '##...#', '##...#', '##...#', '##...#', '##...#', '##..##', '.####.'],
    E: ['######', '##....', '##....', '#####.', '##....', '##....', '##....', '######'],
};
const LETTER_GAP = 2; // font pixels between letters

// The year, in frames
const ARRIVE = 2; // frames a pixel takes to arrive: lit up, then itself
const LEAF_SCATTER = 3; // steps a leaf may come late by, so the crown doesn't fill in rings
const FULL_FRAMES = 360; // 30 s in leaf...
const TURN_FRAMES = 36; // ...3 s turning...
const FALL_FRAMES = 48; // ...4 s falling...
const BARE_FRAMES = 30; // ...and 2.5 s bare
const GUST_FRAMES = 60; // from one gust to the next
const GUST_WIDTH = 3;
const LEAF_CHANCE = 1 / 50; // per frame in leaf, of one drifting down
const AUTUMN_DROPS = 1 / 3; // the share of the falling leaves that are seen on their way down
const SWAY = [0, 1, 0, -1];
const REST_FRAMES = 60; // how long a fallen leaf lies on the street...
const AUTUMN_REST_FRAMES = 140; // ...and the autumn's, until the buds are back
const SHAKE_LEAVES = 3; // a click in the crown
const FIREFLIES = 4;
const FIREFLY_BLINK = 24; // frames in one blink, lit for the first...
const FIREFLY_LIT = 14;
const STARS = 26;
const SHINE_FRAMES = 96; // the band of light crosses every 8 s...
const SHINE_CROSS = 40; // ...taking this many frames to do it...
const SHINE_WIDTH = 6; // ...a band as wide as each step it takes, so it misses nothing
const LANTERN = [6, 11]; // px: the pointer's light, full and then dithered
const NEAR = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy])).filter(([dx, dy]) => dx || dy);

const inside = (x, y) => x > 0 && x < WIDTH - 1 && y > 0 && y < HEIGHT - 1;

/** The light on the street: the sign lights what is near it, the moon the top of the tree, and the left falls into the dark. Above 0 lit. */
function light(x, y) {
    const fromSign = Math.hypot((x - (SIGN.x + SIGN.width / 2)) / 1.8, y - (SIGN.y + SIGN.height / 2));
    const fromMoon = Math.hypot(x - WIDTH, y);
    const lit = 0.5 * Math.max(0, 1 - fromSign / 34) + 0.35 * Math.max(0, 1 - fromMoon / 40);
    return lit - 0.7 * Math.max(0, 1 - x / 50) ** 1.5;
}

/** Walks out from `sources` through touching pixels in `cells`, and gives each its distance. */
function walk(sources, cells, distance) {
    const queue = [...sources];
    for (let i = 0; i < queue.length; i++) {
        const cell = queue[i];
        for (const [dx, dy] of NEAR) {
            const next = cells.get(`${cell.x + dx},${cell.y + dy}`);
            if (!next || distance.has(next)) continue;
            distance.set(next, distance.get(cell) + 1);
            queue.push(next);
        }
    }
}

/** Draws what never moves: the frame, the sky, the skyline, the sign, CONTINUE and the street. */
function paintStill(rand) {
    const still = new Uint8Array(WIDTH * HEIGHT);
    const set = (x, y, color) => inside(x, y) && (still[y * WIDTH + x] = color);
    for (let y = 0; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
            const t = threshold(x, y);
            let color = y / STREET > 0.35 + t * 0.6 ? DUSK : NIGHT; // the sky lightens towards the street
            if (y === STREET) color = PLUM_LIGHT; // the kerb
            else if (y > STREET) {
                // Wet: plum in the dark, magenta where the sign's light falls on it
                const wet = t < 0.25 + ((y - STREET) / (HEIGHT - STREET)) * 0.3;
                color = light(x, y) > t * 0.5 ? (wet ? MAGENTA : PLUM) : wet ? PLUM : DUSK;
            }
            still[y * WIDTH + x] = inside(x, y) ? color : LILAC;
        }
    }

    // The city behind: a far row of buildings and a lower near one, a few windows lit
    for (const [color, low, high] of [
        [SKYLINE, 24, 32],
        [PLUM, 31, 38],
    ]) {
        for (let x = 1; x < WIDTH - 1; ) {
            const wide = 6 + Math.floor(rand() * 11);
            const top = low + Math.floor(rand() * (high - low));
            for (let bx = x; bx < x + wide; bx++) {
                for (let y = top; y < STREET; y++) {
                    const window = (bx - x) % 3 === 1 && (y - top) % 3 === 2 && bx < x + wide - 1;
                    const lit = window && rand() < 0.3;
                    set(bx, y, lit ? [PEACH, ORANGE, YELLOW][Math.floor(rand() * 3)] : color);
                }
            }
            x += wide + Math.floor(rand() * 3);
        }
    }

    // The shop sign: striped panels either side of a lit plate, its top edge dithered and a green
    // band along its foot (its words are written over it later, sharper than its pixels)
    const plate = { x: SIGN.x + SIGN.stripes + SIGN.gap, width: SIGN.width - 2 * (SIGN.stripes + SIGN.gap) };
    for (let y = SIGN.y; y < SIGN.y + SIGN.height; y++) {
        const row = y - SIGN.y;
        for (let x = SIGN.x; x < SIGN.x + SIGN.width; x++) {
            const inPlate = x >= plate.x && x < plate.x + plate.width;
            const inStripes = x < SIGN.x + SIGN.stripes || x >= SIGN.x + SIGN.width - SIGN.stripes;
            if (inStripes) set(x, y, row % 3 < 2 ? GREEN : CREAM);
            else if (!inPlate) continue;
            else if (row === 0) set(x, y, (x - plate.x) % 2 ? PEACH : ORANGE);
            else if (row >= SIGN.height - 2) set(x, y, GREEN_DARK);
            else set(x, y, PEACH);
        }
    }

    // CONTINUE, its letters cream with a peach lower edge, and a magenta shadow down to the right
    const word = new Set();
    let left = WORD.x;
    for (const letter of 'CONTINUE') {
        FONT[letter].forEach((line, fy) =>
            [...line].forEach((pixel, fx) => {
                if (pixel !== '#') return;
                for (let sy = 0; sy < WORD.scale; sy++) {
                    for (let sx = 0; sx < WORD.scale; sx++) word.add(`${left + fx * WORD.scale + sx},${WORD.y + fy * WORD.scale + sy}`);
                }
            }),
        );
        left += (FONT[letter][0].length + LETTER_GAP) * WORD.scale;
    }
    for (const key of word) {
        const [x, y] = key.split(',').map(Number);
        if (!word.has(`${x + 2},${y + 2}`)) set(x + 2, y + 2, MAGENTA);
    }
    for (const key of word) {
        const [x, y] = key.split(',').map(Number);
        set(x, y, word.has(`${x},${y + 1}`) && word.has(`${x + 1},${y}`) ? CREAM : PEACH);
    }

    // Stars in the open sky
    const stars = [];
    for (let tries = 0; stars.length < STARS && tries < 500; tries++) {
        const x = 1 + Math.floor(rand() * (WIDTH - 2));
        const y = 1 + Math.floor(rand() * 22);
        if (still[y * WIDTH + x] !== NIGHT) continue;
        set(x, y, [CREAM, PEACH, LILAC][Math.floor(rand() * 3)]);
        stars.push(y * WIDTH + x);
    }
    return { still, stars };
}

/** Works out the tree: its wood and its leaves, each with its colour and how far it grows from the foot. */
function layOutTree() {
    const wood = new Map(); // "x,y" -> { x, y, color }
    const leaves = new Map();
    const put = (map, x, y, color) => inside(x, y) && y < STREET && map.set(`${x},${y}`, { x, y, color });

    for (let y = STREET - 1; y >= TREE.top; y--) {
        put(wood, TREE.x - 1, y, BROWN_DARK);
        put(wood, TREE.x, y, BROWN);
        put(wood, TREE.x + 1, y, BROWN);
    }
    for (let dx = -4; dx <= 4; dx++) put(wood, TREE.x + dx, STREET - 1, Math.abs(dx) > 2 ? BROWN_DARK : BROWN);
    for (let dx = -3; dx <= 3; dx++) put(wood, TREE.x + dx, STREET - 2, Math.abs(dx) > 1 ? BROWN_DARK : BROWN);
    // Branches from the top of the trunk out to the middle of each disc of the crown
    for (const [cx, cy] of CROWN) {
        const [x0, y0, x1, y1] = [TREE.x, TREE.top, TREE.x + cx, TREE.crownY + cy];
        const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        for (let i = 0; i <= steps; i++) {
            put(wood, Math.round(x0 + ((x1 - x0) * i) / steps), Math.round(y0 + ((y1 - y0) * i) / steps), BROWN);
        }
    }

    const inCrown = (x, y) => CROWN.some(([cx, cy, r]) => Math.hypot(x - TREE.x - cx, y - TREE.crownY - cy) <= r);
    for (let y = 1; y < STREET; y++) {
        for (let x = 1; x < WIDTH - 1; x++) {
            if (!inCrown(x, y)) continue;
            const edge = NEAR.some(([dx, dy]) => !inCrown(x + dx, y + dy));
            if (edge && hash(x, y, 1) < 0.3) continue; // a ragged edge
            if (wood.has(`${x},${y}`) && hash(x, y, 2) < 0.18) continue; // a branch showing through
            // Lit from the moon, up to the right; darker underneath
            let shade = ((x - TREE.x) / 18) * 0.45 - ((y - TREE.crownY) / 14) * 0.55 + (threshold(x, y) - 0.5) * 0.45;
            if (!inCrown(x, y + 1)) shade -= 0.25;
            put(leaves, x, y, shade > 0.35 ? GREEN_LIGHT : shade > -0.2 ? GREEN : GREEN_DARK);
        }
    }
    return { wood, leaves };
}

/** Runs the scene in `container` (which holds its canvas) until `signal` aborts. */
export function initStreetScene(container, signal) {
    const canvas = container.querySelector('canvas');
    // Each scene pixel takes whole device pixels, so the picture under the television stays crisp
    const scale = SCREEN_PIXELS * Math.max(1, Math.round(window.devicePixelRatio || 1));
    canvas.width = WIDTH * scale;
    canvas.height = HEIGHT * scale;
    const pixels = document.createElement('canvas'); // the scene at one pixel a pixel...
    pixels.width = WIDTH;
    pixels.height = HEIGHT;
    const pixelsCtx = pixels.getContext('2d');
    const image = pixelsCtx.createImageData(WIDTH, HEIGHT);
    // ...scaled up, with the sign's words, onto the screen: the television's picture, or the
    // canvas itself where there is no television
    const crt = makeCrt(canvas);
    const screen = crt ? document.createElement('canvas') : canvas;
    screen.width = canvas.width;
    screen.height = canvas.height;
    const screenCtx = screen.getContext('2d');
    screenCtx.imageSmoothingEnabled = false;
    const font = `${SIGN_FONT_SIZE * (scale / SCREEN_PIXELS)}px ${getComputedStyle(document.documentElement).getPropertyValue('--font-pixel')}`;
    const rand = seeded(19);
    const { still, stars } = paintStill(rand);
    const frame = new Uint8Array(WIDTH * HEIGHT);
    const moving = !reducedMotionQuery.matches;

    // Light and shade, worked out once: +1 a step lighter, -1 a step darker
    const shading = new Int8Array(WIDTH * HEIGHT);
    for (let y = 1; y < HEIGHT - 1; y++) {
        for (let x = 1; x < WIDTH - 1; x++) {
            const amount = light(x, y);
            const t = threshold(x, y);
            shading[y * WIDTH + x] = amount > t ? 1 : -amount > t ? -1 : 0;
        }
    }

    // The tree: wood grows from the foot first, then the leaves from the wood
    const { wood, leaves } = layOutTree();
    const depth = new Map();
    const foot = wood.get(`${TREE.x},${STREET - 1}`);
    depth.set(foot, 0);
    walk([foot], wood, depth);
    const woodDepth = Math.max(...depth.values());
    const leafSteps = new Map([...wood.values()].map((cell) => [cell, 0]));
    walk([...wood.values()], new Map([...wood, ...leaves]), leafSteps);
    const woodCells = [...wood.values()];
    const leafCells = [...leaves.values()];
    leafCells.forEach((cell) => {
        cell.distance = (leafSteps.get(cell) ?? 0) + Math.floor(rand() * LEAF_SCATTER);
        cell.turnAt = Math.floor(hash(cell.x, cell.y, 3) * TURN_FRAMES);
    });
    woodCells.forEach((cell) => (cell.distance = depth.get(cell) ?? woodDepth));
    const maxDistance = Math.max(0, ...leafCells.map((cell) => cell.distance));
    const outermostFirst = [...leafCells].sort((a, b) => b.distance - a.distance);
    const crownLeft = Math.min(...leafCells.map((cell) => cell.x));
    const pick = (list) => list[Math.floor(rand() * list.length)];

    const fireflies = Array.from({ length: FIREFLIES }, (_, i) => ({
        x: crownLeft - 4 + Math.floor(rand() * (WIDTH - crownLeft)),
        y: 4 + Math.floor(rand() * (STREET - 6)),
        phase: Math.floor((i * FIREFLY_BLINK) / FIREFLIES),
    }));

    let phase = moving ? 'seed' : 'full'; // seed, grow, full, turn, fall, bare, buds
    let since = 0; // frames into the phase
    let tick = 0;
    let falling = []; // [{ x, y, color, steps, rest }]
    let fallen = []; // [{ x, y, color, until }]
    let pointer = null; // { x, y } in the scene's pixels
    const go = (next) => {
        phase = next;
        since = 0;
    };
    const arriving = (color, age) => (age < 0 ? null : age < ARRIVE ? LIGHTER[LIGHTER[color]] : age < 2 * ARRIVE ? LIGHTER[color] : color);

    /** The colour a leaf shows now, or null while it isn't there. */
    const leafColor = (cell) => {
        if (phase === 'seed') return null;
        if (phase === 'grow') return arriving(cell.color, since - woodDepth - cell.distance);
        if (phase === 'bare' || (phase === 'fall' && cell.gone)) return null;
        if (phase === 'buds') return arriving(cell.color, since - cell.distance);
        if (phase === 'turn' || phase === 'fall') return since >= cell.turnAt || phase === 'fall' ? TURNED[cell.color] : cell.color;
        const front = crownLeft + (since % GUST_FRAMES);
        const stirred = cell.x <= front && cell.x > front - GUST_WIDTH;
        return stirred ? LIGHTER[cell.color] : cell.color;
    };
    const woodColor = (cell) => {
        if (phase === 'seed') return null;
        return phase === 'grow' ? arriving(cell.color, since - cell.distance) : cell.color;
    };

    const drop = (cell, color, rest) => falling.push({ x: cell.x, y: cell.y, color, steps: 0, rest });

    const advance = () => {
        since++;
        tick++;
        if (phase === 'seed') go('grow');
        else if (phase === 'grow' && since > woodDepth + maxDistance + 2 * ARRIVE) go('full');
        else if (phase === 'full') {
            if (rand() < LEAF_CHANCE) {
                const cell = pick(leafCells);
                drop(cell, cell.color, REST_FRAMES);
            }
            if (since >= FULL_FRAMES) go('turn');
        } else if (phase === 'turn' && since >= TURN_FRAMES) {
            leafCells.forEach((cell) => (cell.gone = false));
            go('fall');
        } else if (phase === 'fall') {
            const goneBy = Math.ceil((since / FALL_FRAMES) * outermostFirst.length);
            outermostFirst.slice(0, goneBy).forEach((cell) => {
                if (cell.gone) return;
                cell.gone = true;
                if (rand() < AUTUMN_DROPS) drop(cell, TURNED[cell.color], AUTUMN_REST_FRAMES);
            });
            if (since >= FALL_FRAMES) go('bare');
        } else if (phase === 'bare' && since >= BARE_FRAMES) go('buds');
        else if (phase === 'buds' && since > maxDistance + 2 * ARRIVE) go('full');

        // Falling leaves drift down a pixel every other frame and come to rest on the street
        falling = falling.filter((leaf) => {
            if (++leaf.steps % 2) return true;
            if (leaf.y >= STREET) {
                fallen.push({ x: leaf.x, y: leaf.y, color: leaf.color, until: tick + leaf.rest });
                return false;
            }
            leaf.y++;
            leaf.x = Math.min(WIDTH - 2, Math.max(1, leaf.x + SWAY[(leaf.steps / 2) % SWAY.length]));
            return true;
        });
        fallen = fallen.filter((leaf) => leaf.until > tick);

        if (tick % 4 === 0) {
            fireflies.forEach((fly) => {
                const [dx, dy] = pick(NEAR);
                const [x, y] = [fly.x + dx, fly.y + dy];
                if (x >= crownLeft - 6 && x < WIDTH - 1 && y > 2 && y < STREET - 1) Object.assign(fly, { x, y });
            });
        }
    };

    const draw = () => {
        frame.set(still);
        const at = (x, y) => y * WIDTH + x;
        if (moving) {
            // A star now and then goes out for a moment
            for (const star of stars) if (hash(star, Math.floor(tick / 5), 4) < 0.1) frame[star] = DUSK;
        }
        for (const cell of woodCells) {
            const color = woodColor(cell);
            if (color !== null) frame[at(cell.x, cell.y)] = color;
        }
        for (const cell of leafCells) {
            const color = leafColor(cell);
            if (color !== null) frame[at(cell.x, cell.y)] = color;
        }
        for (const leaf of [...fallen, ...falling]) frame[at(leaf.x, leaf.y)] = leaf.color;
        if (moving) {
            for (const fly of fireflies) if ((tick + fly.phase) % FIREFLY_BLINK < FIREFLY_LIT) frame[at(fly.x, fly.y)] = YELLOW;
        }

        // The wet street: what stands above it, upside down and squashed, broken up by the dither
        // and fading away from the kerb, its rows rippling a pixel this way and that
        for (let y = STREET + 1; y < HEIGHT - 1; y++) {
            const away = y - STREET;
            const from = STREET + 1 - 2 * away;
            const ripple = moving ? SWAY[(y + Math.floor(tick / 3)) % SWAY.length] : 0;
            for (let x = 1; x < WIDTH - 1; x++) {
                const source = frame[at(Math.min(WIDTH - 2, Math.max(1, x + ripple)), from)];
                if (isSky(source) || threshold(x, y) > 0.62 - away * 0.035) continue;
                // The dark buildings come back pink where the sign lights the wet
                const dull = source === SKYLINE || source === PLUM;
                frame[at(x, y)] = dull && light(x, y) > 0.1 ? MAGENTA : DARKER[source];
            }
        }

        // Light and shade; the light only on what stands there, not the empty sky
        for (let i = 0; i < frame.length; i++) {
            if (shading[i] > 0 && !isSky(frame[i])) frame[i] = LIGHTER[frame[i]];
            else if (shading[i] < 0) frame[i] = DARKER[frame[i]];
        }

        if (moving) {
            // The band of light, stepping across now and then, as over the site's ASCII art
            const crossing = tick % SHINE_FRAMES;
            if (crossing < SHINE_CROSS) {
                // The band runs down to the left (x + y = front), so to leave by the bottom right
                // corner its front goes all the way to the width and the height together.
                const front = Math.floor((crossing / (SHINE_CROSS - 1)) * (WIDTH + HEIGHT));
                for (let y = 1; y < HEIGHT - 1; y++) {
                    for (let x = Math.max(1, front - y); x < Math.min(WIDTH - 1, front - y + SHINE_WIDTH); x++) {
                        if (!isSky(frame[at(x, y)])) frame[at(x, y)] = LIGHTER[frame[at(x, y)]];
                    }
                }
            }
            // The pointer's lantern, in two hard rings
            if (pointer) {
                for (let y = 1; y < HEIGHT - 1; y++) {
                    for (let x = 1; x < WIDTH - 1; x++) {
                        const reach = Math.hypot(x - pointer.x, y - pointer.y);
                        if (reach < LANTERN[0] || (reach < LANTERN[1] && threshold(x, y) < 0.5)) {
                            frame[at(x, y)] = LIGHTER[frame[at(x, y)]];
                        }
                    }
                }
            }
        }

        for (let i = 0; i < frame.length; i++) {
            const [r, g, b] = PALETTE[frame[i]];
            image.data[i * 4] = r;
            image.data[i * 4 + 1] = g;
            image.data[i * 4 + 2] = b;
            image.data[i * 4 + 3] = 255;
        }
        pixelsCtx.putImageData(image, 0, 0);
        screenCtx.drawImage(pixels, 0, 0, screen.width, screen.height);
        writeSign();
        // A dark line every three device pixels, as fine as the screen allows
        crt?.draw(screen, moving ? performance.now() / 1000 : 0, moving, canvas.height / 3);
    };

    /** Writes the sign's words on its plate, above the band at its foot; the tube may be out. */
    const writeSign = () => {
        const plateX = (SIGN.x + SIGN.stripes + SIGN.gap) * scale;
        const plateWidth = (SIGN.width - 2 * (SIGN.stripes + SIGN.gap)) * scale;
        const tubeLit = !moving || !TUBE_OUT.includes(tick % TUBE_CYCLE);
        screenCtx.font = font;
        screenCtx.textBaseline = 'middle';
        screenCtx.fillStyle = HEX[GREEN_DARK];
        const widths = SIGN_WORDS.map((words) => screenCtx.measureText(words).width);
        let x = plateX + (plateWidth - widths.reduce((sum, width) => sum + width, 0)) / 2;
        SIGN_WORDS.forEach((words, i) => {
            screenCtx.globalAlpha = words === 'g' && !tubeLit ? 0.15 : 1;
            screenCtx.fillText(words, Math.round(x), Math.round((SIGN.y + (SIGN.height - 2) / 2) * scale));
            x += widths[i];
        });
        screenCtx.globalAlpha = 1;
    };

    draw(); // until it is first seen, only the ground is there for the tree to grow from
    // The sign's face may still be on its way; once it is in, the words are written in it.
    document.fonts.load(font).then(() => !signal.aborted && draw(), () => {});
    if (!moving) return;

    let frameId = 0;
    let last = 0;
    const loop = (now) => {
        frameId = requestAnimationFrame(loop);
        if (now - last < 1000 / FPS) return;
        last = now;
        advance();
        draw();
    };
    watchInView(container, signal, (visible) => {
        cancelAnimationFrame(frameId);
        if (visible) frameId = requestAnimationFrame(loop);
    });

    const toScene = (event) => {
        const box = canvas.getBoundingClientRect();
        return { x: ((event.clientX - box.left) / box.width) * WIDTH, y: ((event.clientY - box.top) / box.height) * HEIGHT };
    };
    canvas.addEventListener('pointermove', (event) => (pointer = toScene(event)), { signal });
    canvas.addEventListener('pointerleave', () => (pointer = null), { signal });
    // A click in the leaves shakes a few of the nearest down
    canvas.addEventListener(
        'pointerdown',
        (event) => {
            if (phase !== 'full') return;
            const at = toScene(event);
            const near = leafCells.filter((cell) => Math.hypot(cell.x - at.x, cell.y - at.y) < 6);
            for (let i = 0; i < Math.min(SHAKE_LEAVES, near.length); i++) {
                const cell = pick(near);
                drop(cell, cell.color, REST_FRAMES);
            }
        },
        { signal },
    );
    signal.addEventListener('abort', () => cancelAnimationFrame(frameId));
}
