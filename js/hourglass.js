// The hourglass on the philosophy page, drawn and run by code. The glass is given as its width
// at every height, and each wall character is picked from how steeply that line crosses its
// row, the way a hand drawing ASCII would: | upright, ( ) where it bows, / \ on a slope, and
// .-' where it runs nearly flat. The sand is a falling-sand simulation: each
// character holds two grains, one above the other, and a grain falls when it can, rolls off
// to either side when it can't, and slides along the glass. The sinking sand above, the
// stream through the neck and the heap below all come from that, nothing is scripted.
//
// MANUAL: assets/ascii/hourglass.txt is the first frame written out, so the page shows it before this
// runs, and as the still picture for reduced motion. After changing the drawing, write it out again:
//   node -e "globalThis.window={matchMedia:()=>({})};import('./js/hourglass.js').then(m=>process.stdout.write(m.firstFrame()+'\n'))" > assets/ascii/hourglass.txt

import { reducedMotionQuery, seeded, watchInView } from './utils.js';

const COLS = 29;
const ROWS = 21;
const MIDDLE = 14; // the column the glass is mirrored about
const GLASS_TOP = 3; // the first row of glass, under the top rail
const GLASS_BOTTOM = 18; // the bottom rail, the row after the last of the glass
const NECK = (GLASS_TOP + GLASS_BOTTOM) / 2; // the height of the neck, in the middle of its row
const NECK_ROW = Math.floor(NECK);

// The shape, as half-widths in columns. Each wall runs from its corner of the frame to the neck,
// one column for every row: a wall that stood upright under the frame first read as a kink
// there, and at this size a bulb rounder than this can't reach the corners without one.
const RIM = 8.1; // the half-width where the glass meets the frame's corners
const NECK_WIDTH = 0.6;

const SEED = 7;
const FILL = 0.75; // how much of the bottom bulb the sand would fill, packed tight
const START_STEPS = 100; // the first frame is this far into a run: the sand sunk a little above, a heap begun below
const NECK_EVERY = 3; // the neck lets a grain through on every third step: the top empties in about 35 s
const TICK_MS = 120;
const REST_TICKS = 14; // how long the glass sits run out before it turns over
const FLIP_MS = 1100;

/** The glass's half-width at height y, in rows from the top of the art. */
function halfWidth(y) {
    const a = Math.min(1, Math.abs(y - NECK) / (NECK - GLASS_TOP)); // 0 at the neck, 1 at a cap
    return NECK_WIDTH + (RIM - NECK_WIDTH) * a;
}

/** The caps, rails and turned posts, as rows of characters. */
function drawFrame() {
    const grid = [
        ' ___________________________ ',
        '(___________________________)',
        ' [_] ._________________. [_] ',
    ].map((row) => [...row]);
    const turned = ['|', '=', '|', 'o'];
    for (let row = GLASS_TOP; row < GLASS_BOTTOM; row++) {
        const post = turned[(row - GLASS_TOP) % turned.length];
        grid.push([...`  ${post}  |                 |  ${post}  `]);
    }
    grid.push(
        ...[" [_] '-----------------' [_] ", ' _|_______________________|_ ', '(___________________________)'].map((row) => [
            ...row,
        ]),
    );
    return grid;
}

/** Draws the left wall row by row, then mirrors it for the right, so the glass is exactly symmetric. */
function drawGlass(grid) {
    const centre = MIDDLE + 0.5;
    for (let row = GLASS_TOP; row < GLASS_BOTTOM; row++) {
        const top = centre - halfWidth(row);
        const mid = centre - halfWidth(row + 0.5);
        const foot = centre - halfWidth(row + 1);
        const run = foot - top; // columns the wall moves across this row
        const bow = (top + foot) / 2 - mid; // above 0 where the wall bows outwards
        if (Math.abs(run) < 0.45) grid[row][Math.floor(mid)] = Math.abs(bow) < 0.05 ? '|' : bow > 0 ? '(' : ')';
        else if (Math.abs(run) < 1.6) grid[row][Math.floor(mid)] = run > 0 ? '\\' : '/';
        else {
            // Nearly flat: the wall runs along the row, at its foot where it leaves and its top where it arrives.
            const [from, to] = run > 0 ? [top, foot] : [foot, top];
            for (let col = Math.floor(from); col <= Math.floor(to - 0.01); col++) {
                const along = (col + 0.5 - from) / (to - from);
                const height = run > 0 ? along : 1 - along;
                grid[row][col] = height < 0.33 ? "'" : height < 0.66 ? '-' : '.';
            }
        }
    }
    const mirror = { '/': '\\', '\\': '/', '(': ')', ')': '(' };
    for (let row = GLASS_TOP; row < GLASS_BOTTOM; row++) {
        for (let col = 0; col < MIDDLE; col++) {
            const ch = grid[row][col];
            if (col > 5 && ch !== ' ') grid[row][2 * MIDDLE - col] = mirror[ch] ?? ch;
        }
    }
}

/** The hourglass with its sand, `steps` simulation steps after it was turned over. */
function makeHourglass(steps = 0) {
    const art = drawFrame();
    drawGlass(art);

    // The sand lives on half-rows: index = subRow * COLS + col, two sub-rows to a character row.
    const subRows = ROWS * 2;
    const glass = new Uint8Array(subRows * COLS); // 1 where a grain can be
    const sand = new Uint8Array(subRows * COLS);
    const inside = []; // the character cells inside the glass, as [row, col]
    for (let row = GLASS_TOP; row < GLASS_BOTTOM; row++) {
        let left = 6;
        while (left < MIDDLE && art[row][left] === ' ') left++;
        for (let col = left + 1; col < 2 * MIDDLE - left; col++) {
            if (art[row][col] !== ' ') continue;
            inside.push([row, col]);
            glass[row * 2 * COLS + col] = glass[(row * 2 + 1) * COLS + col] = 1;
        }
    }
    const open = (sub, col) => glass[sub * COLS + col] && !sand[sub * COLS + col];
    const neckSub = NECK_ROW * 2; // the first sub-row of the neck

    // Fill the top bulb from the neck upwards, in whole sub-rows so the surface lies level.
    const top = [];
    let below = 0;
    for (let sub = 0; sub < subRows; sub++) {
        for (let col = 0; col < COLS; col++) {
            if (!glass[sub * COLS + col]) continue;
            if (sub < neckSub) top.push([sub, col]);
            else if (sub > neckSub + 1) below++;
        }
    }
    top.sort((a, b) => b[0] - a[0]);
    const surface = top[Math.min(top.length, Math.round(below * FILL)) - 1][0];
    top.filter(([sub]) => sub >= surface).forEach(([sub, col]) => (sand[sub * COLS + col] = 1));

    const random = seeded(SEED);
    const moved = new Uint8Array(subRows * COLS); // grains already moved in this step
    let tick = 0;
    let topCount = top.filter(([sub, col]) => sand[sub * COLS + col]).length;

    let moves = 0;
    const move = (from, to) => {
        sand[from] = 0;
        sand[to] = 1;
        moved[to] = 1;
        moves++;
    };

    /** Moves every grain that can move, and says how many did. */
    const step = () => {
        tick++;
        moves = 0;
        moved.fill(0);
        // From the bottom up, so a grain falls into room made by the one under it in the same step.
        for (let sub = subRows - 2; sub >= 0; sub--) {
            const rightwards = random() < 0.5;
            for (let i = 0; i < COLS; i++) {
                const col = rightwards ? i : COLS - 1 - i;
                const here = sub * COLS + col;
                if (!sand[here] || moved[here]) continue;
                if (sub === neckSub - 1 && tick % NECK_EVERY) continue; // waiting its turn at the neck
                if (open(sub + 1, col)) {
                    move(here, here + COLS);
                } else {
                    const side = random() < 0.5 ? -1 : 1;
                    const roll = [side, -side].find((d) => open(sub + 1, col + d) && open(sub, col + d));
                    if (roll) move(here, here + COLS + roll);
                    else {
                        // Glass is slippery: a grain lying on the wall slides along it towards the middle.
                        const inward = Math.sign(MIDDLE - col);
                        if (inward && !glass[here + COLS] && open(sub, col + inward)) move(here, here + inward);
                        continue;
                    }
                }
                if (sub === neckSub - 1) topCount--;
            }
        }
        return moves;
    };

    /** Turns the sand over with the glass: the heap below becomes the sand above, upside down. */
    const turnOver = () => {
        const last = (GLASS_TOP + GLASS_BOTTOM) * 2 - 1; // a sub-row and its mirror add up to this
        const turned = new Uint8Array(sand.length);
        for (let sub = 0; sub < subRows; sub++) {
            for (let col = 0; col < COLS; col++) {
                if (sand[sub * COLS + col]) turned[(last - sub) * COLS + (2 * MIDDLE - col)] = 1;
            }
        }
        sand.set(turned);
        topCount = top.filter(([sub, col]) => sand[sub * COLS + col]).length;
    };

    const render = () => {
        const grid = art.map((row) => [...row]);
        for (const [row, col] of inside) {
            const upper = sand[row * 2 * COLS + col];
            const lower = sand[(row * 2 + 1) * COLS + col];
            grid[row][col] = upper && lower ? ':' : upper ? "'" : lower ? '.' : ' ';
        }
        return grid.map((cells) => cells.join('')).join('\n');
    };

    for (let i = 0; i < steps; i++) step();
    return { step, turnOver, render, isRunOut: () => topCount === 0 };
}

/** The picture in assets/ascii/hourglass.txt. */
export const firstFrame = () => makeHourglass(START_STEPS).render();

/** Runs until `signal` aborts. */
export function animateHourglass(pre, signal) {
    if (reducedMotionQuery.matches) return;

    const hourglass = makeHourglass(START_STEPS);
    let rest = 0;
    let turning = false;
    let inView = true;

    /** The art spins half a turn, then is redrawn upright with the sand turned over with it. */
    const turnOver = () => {
        turning = true;
        const spin = pre.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(180deg)' }], {
            duration: FLIP_MS,
            easing: 'ease-in-out',
        });
        spin.finished.then(
            () => {
                hourglass.turnOver();
                rest = 0;
                turning = false;
                pre.textContent = hourglass.render();
            },
            () => {}, // cancelled because the page was left
        );
        signal.addEventListener('abort', () => spin.cancel(), { once: true });
    };

    const tick = () => {
        if (turning || !inView || document.hidden) return;
        const moving = hourglass.step();
        pre.textContent = hourglass.render();
        // Once the top is empty and the heap has settled, it sits a moment, then turns over.
        if (!moving && hourglass.isRunOut() && ++rest > REST_TICKS) turnOver();
    };

    pre.textContent = hourglass.render();
    const timer = setInterval(tick, TICK_MS);
    // No need to animate while the hourglass is off screen.
    watchInView(pre, signal, (visible) => (inView = visible));
    signal.addEventListener('abort', () => clearInterval(timer));
}
