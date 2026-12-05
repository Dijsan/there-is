// Constellations in the empty sky either side of the philosophy page's column, on screens wide
// enough to leave room there (min-width 1600px, see .constellation in css/styles.css): a pair
// beside each stretch of the page, so the sky is never bare on the way down. Read from the top
// they tell the journey: setting out (sailboat, lighthouse), the way (mountain, compass) and what
// it is for (key, tree, beside the closing's "learn and grow"). Their stars show first, dim; when
// one comes into view its lines are traced from star to star in steps, each star lighting as a
// line reaches it. A finished one can be CHECKED (a 'check' event), as the watcher in the night
// scene can, and the dialogue names it. They are drawn in square pixels on the star field's grid.
// Each answers the scroll in its own way: it hangs at its own depth (parallax), and some tilt,
// turn or shine as the page goes by, in steps of whole pixels and whole degrees. With reduced
// motion they stay at rest.

import { NIGHT_TINTS, PIXEL } from './stars.js';
import { hash, rafThrottle, reducedMotionQuery, seeded, watchInView } from './utils.js';

// The stretches of the page the pairs stand beside, from the top of the first element to the foot of the second
const BANDS = [
    ['.hero', '.quotes-container'],
    ['.night-watch', '.night-watch'],
    ['.continuous-text-wrapper', '.closing'],
];

// Each figure is laid out on its own grid (`grid`: width, height). `bright` stars (a third value
// of true) flash a cross of pixels, as the field's biggest stars do. Each of `paths` is traced
// from star to star in the order given, the paths one after another.
// `place` puts the figure's centre at a share of its column's width (x) and of its band's height
// (y), at a share of the largest size that fits (size). `depth` is the share of the scroll it
// hangs back by (negative: it runs ahead). `tilt(scroll, offset)` turns it about `pivot` (a grid
// point, the centre by default), in degrees rounded to `tiltStep`; `scroll` is the page's scroll
// and `offset` how far the band's middle is below the middle of the screen, both in CSS px.
// `tiltRange` is the least and the most it ever turns, so it is kept inside its column at any turn.
// `beam` names a star that shines a beam to either side, turning with `beamTurn(scroll)`.
// `drift(scroll, offset)` carries it across its column from its place: 0 there, -1 as far left as
// it fits, 1 as far right. `sea` gives it a column that reaches into the gap beside the page.
// `lag` makes it follow its drift and depth on its own time, that many star-field pixels a step.
const FIGURES = [
    {
        id: 'sailboat',
        band: 0,
        grid: [10, 15],
        place: { x: 1, y: 0.28, size: 0.8 },
        depth: 0.15,
        pivot: [5, 15], // rocks on its keel
        tilt: (scroll) => 7 * Math.sin(scroll / 150),
        tiltStep: 2,
        tiltRange: [-7, 7],
        // Bow first (its bow is on the left) as the page is read, and back up again: from beside the
        // banner to the far side of its column. Its column reaches into the gap beside the page to
        // give it the room (.constellation-sea in css/styles.css).
        sea: true,
        drift: (scroll) => -scroll / 700,
        stars: {
            bow: [0, 12.5],
            deck: [5, 12.5],
            stern: [10, 12.5, true],
            keelAft: [8.5, 15],
            keelFore: [1.5, 15],
            top: [5, 0.5, true],
            jibHead: [5, 2.5],
            tack: [5, 10.5],
            clew: [9.5, 10.5],
            jibClew: [1, 10],
        },
        // The hull first, then the mast, then the sails
        paths: [
            ['bow', 'deck', 'stern', 'keelAft', 'keelFore', 'bow'],
            ['deck', 'tack', 'jibHead', 'top'],
            ['top', 'clew', 'tack'],
            ['jibHead', 'jibClew', 'tack'],
        ],
    },
    {
        id: 'lighthouse',
        band: 0,
        grid: [8, 20],
        place: { x: 0.62, y: 0.58, size: 0.78 },
        depth: -0.08, // nearer than the rest, so it moves a little faster than the page
        beam: 'light', // the star its turning beam shines from
        beamTurn: (scroll) => scroll / 120,
        stars: {
            baseLeft: [0.5, 19.5],
            baseRight: [7.5, 19.5],
            bandLeft: [1.25, 12],
            bandRight: [6.75, 12],
            galleryLeft: [2, 5],
            galleryRight: [6, 5],
            eaveLeft: [1.5, 2.5],
            eaveRight: [6.5, 2.5],
            roof: [4, 0.5],
            // The light itself: a star of its own, joined to nothing
            light: [4, 3.75, true],
        },
        // From the ground up
        paths: [
            ['baseLeft', 'baseRight'],
            ['baseLeft', 'bandLeft', 'galleryLeft', 'galleryRight', 'bandRight', 'baseRight'],
            ['bandLeft', 'bandRight'],
            ['galleryLeft', 'eaveLeft', 'roof', 'eaveRight', 'galleryRight'],
            ['eaveLeft', 'eaveRight'],
        ],
    },
    {
        id: 'mountain',
        band: 1,
        grid: [12, 14],
        place: { x: 0.45, y: 0.5, size: 1 },
        depth: 0.18, // far off, so it hangs back as the page goes by (more, and it sinks onto the key)
        // And slides by as scenery does on a journey: on the right while it is still ahead, on the
        // left once it is passed
        drift: (scroll, offset) => offset / 700,
        // On its own time, as something so far off would be: it follows the page a star-field pixel
        // a step, so it is still settling after the others have stopped
        lag: 1,
        stars: {
            footLeft: [0, 14],
            footRight: [12, 14],
            peak: [4, 4.5, true],
            saddle: [6.5, 8.5],
            lowPeak: [9, 6],
            poleMid: [4, 2.5],
            poleTop: [4, 0],
            flagTip: [6.5, 1.25],
        },
        // Up the slope to the summit, the flag on it, then the far side
        paths: [
            ['footLeft', 'peak', 'poleMid', 'poleTop', 'flagTip', 'poleMid'],
            ['peak', 'saddle', 'lowPeak', 'footRight', 'footLeft'],
        ],
    },
    {
        id: 'compass',
        band: 1,
        grid: [10, 10],
        place: { x: 0.55, y: 0.3, size: 0.6 },
        depth: 0.12,
        // It swings round as it comes up the screen and settles on north in the middle of it
        tilt: (scroll, offset) => offset * 0.3,
        tiltStep: 6,
        tiltRange: [-180, 180], // all the way round
        // The route meets it at its centre, which stays put as it spins, and stops short of its
        // points, so the compass turns inside the end of the line rather than through it
        ringed: true,
        stars: {
            north: [5, 0, true],
            east: [10, 5],
            south: [5, 10],
            west: [0, 5],
            centre: [5, 5, true],
            northEast: [6.3, 3.7],
            southEast: [6.3, 6.3],
            southWest: [3.7, 6.3],
            northWest: [3.7, 3.7],
        },
        paths: [
            ['north', 'centre', 'south'],
            ['west', 'centre', 'east'],
            ['north', 'northEast', 'east', 'southEast', 'south', 'southWest', 'west', 'northWest', 'north'],
        ],
    },
    {
        id: 'key',
        band: 2,
        grid: [6, 18],
        place: { x: 0.36, y: 0.52, size: 0.65 },
        depth: 0.2,
        pivot: [3, 3], // turns about its bow, as in a hand
        // Swung towards the page, and turning as if in a lock as it goes by; held short of the column's edge
        tilt: (scroll, offset) => Math.max(-30, Math.min(6, -12 + offset * 0.04)),
        tiltStep: 3,
        tiltRange: [-30, 6],
        // Swaying on its ring from side to side, as a key hung up does
        drift: (scroll) => 0.7 * Math.sin(scroll / 240),
        stars: {
            bowTop: [3, 0.5, true],
            bowUpperRight: [5.2, 1.8],
            bowLowerRight: [5.2, 4.2],
            bowFoot: [3, 5.5],
            bowLowerLeft: [0.8, 4.2],
            bowUpperLeft: [0.8, 1.8],
            bitTop: [3, 12.5],
            bitTopOut: [5.5, 12.5],
            bitTopIn: [5.5, 14.5],
            bitMid: [3, 14.5],
            bitFoot: [3, 16],
            bitFootOut: [5, 16],
            tipOut: [5, 17.5],
            tip: [3, 17.5],
        },
        // The bow, the shaft, then the teeth
        paths: [
            ['bowTop', 'bowUpperRight', 'bowLowerRight', 'bowFoot', 'bowLowerLeft', 'bowUpperLeft', 'bowTop'],
            ['bowFoot', 'bitTop', 'bitMid', 'bitFoot', 'tip'],
            ['bitTop', 'bitTopOut', 'bitTopIn', 'bitMid'],
            ['bitFoot', 'bitFootOut', 'tipOut', 'tip'],
        ],
    },
    {
        id: 'tree',
        band: 2,
        grid: [12, 20],
        place: { x: 0.6, y: 0.55, size: 0.95 },
        depth: 0.08,
        pivot: [6, 20], // sways from its roots
        tilt: (scroll) => 4 * Math.sin(scroll / 200),
        tiltStep: 2,
        tiltRange: [-4, 4],
        stars: {
            rootLeft: [2.5, 20],
            rootRight: [9.5, 20],
            trunkLeft: [5, 18],
            trunkRight: [7, 18],
            crownLeft: [5, 11],
            crownRight: [7, 11],
            lowLeft: [1.5, 9],
            lowRight: [10.5, 9],
            sideLeft: [0.5, 5],
            sideRight: [11.5, 5],
            highLeft: [2.5, 1.8],
            highRight: [9.5, 1.8],
            top: [6, 0.5, true],
            branchLeft: [3.5, 6],
            branchRight: [8.5, 5.5],
        },
        // As a tree grows: roots, trunk, branches, then the crown
        paths: [
            ['rootLeft', 'trunkLeft', 'crownLeft'],
            ['rootRight', 'trunkRight', 'crownRight'],
            ['crownLeft', 'branchLeft'],
            ['crownRight', 'branchRight'],
            ['crownLeft', 'lowLeft', 'sideLeft', 'highLeft', 'top', 'highRight', 'sideRight', 'lowRight', 'crownRight'],
        ],
    },
];

// The way from one constellation to the next, down the page: a quiet line, bending softly at each
// turn (BEND), leaves `from` at its star `out`, runs down the open sky beside the page, crosses
// the page through the gap between two of its blocks (`gap`: the block above and the one below)
// and comes up or down the other side into `to` at its star `in`. It never crosses anything on
// the page. A leg with no `gap` joins two figures in the same column, straight down the sky
// between them. The compass, the last thing that points a way, sends the line down to the top of
// the tree; it leaves the tree by its roots, runs under the closing ("learn and grow") and ends
// in the key, which points back up the path to the village in the banner (see `key` in js/rpg.js).
const ROUTE = [
    { from: 'sailboat', out: 'stern', to: 'lighthouse', in: 'bandLeft', gap: ['.hero', '.quotes-container'] },
    { from: 'lighthouse', out: 'baseLeft', to: 'mountain', in: 'lowPeak', gap: ['.quotes-container', '.night-watch'] },
    { from: 'mountain', out: 'footRight', to: 'compass', in: 'centre', gap: ['.night-watch', '.continuous-text-wrapper'] },
    { from: 'compass', out: 'centre', to: 'tree', in: 'top' },
    { from: 'tree', out: 'rootLeft', to: 'key', in: 'tipOut', gap: ['.closing', '.timestamp-footer'] },
];
// CSS px from the page's edge of the two lanes the route runs down beside it: a line comes into a
// figure down the inner lane and leaves it down the outer one, so the two never run over each other.
// A figure nothing came into down a lane (the sailboat, the tree) leaves down the inner one; the
// sailboat's sea reaches over the outer one anyway.
const LANES = { in: 12, out: 26 };
// CSS px each turn of the route is rounded over, so it bends softly rather than turns. The bends
// sit in the corner of a lane and a gap, away from the blocks, so they stay clear of them
const BEND = 32;
const ROUTE_ALPHA = 0.55; // quieter than the constellations' own lines
// Star-field pixels of the route drawn (or taken back) per step of the trace (STEP_MS), however
// fast the page is scrolled: about 290 CSS px a second, a few seconds to cross the page
const ROUTE_PACE = 8;
const ROUTE_GAP = 9; // CSS px of sky the route leaves round the stars it joins
// The route's ripple (see ripple), in CSS px: the most it reaches to either side on a level run
// and on an upright one, the shortest and longest a wave of it is drawn (each leg's hand picks its
// own between them), and how far from a star it settles. The gaps it crosses the page in leave
// about 24px to the page's blocks; the two lanes it runs down beside the page are only 14px apart
// (LANES), so it reaches less far there, and two lines side by side never touch
const WAKE = { across: 11, down: 6, shortest: 96, longest: 150, ease: 48 };
// The small knot the pen leaves in each bend (see ripple), in CSS px: how far its loops reach at
// most (about two star-field pixels), how long one loop is along the line, how much rounder than
// flat they are (past about 1.6 they cross themselves, a loop rather than a wiggle), and how far
// into the turn it starts (0 to 1, of the way from running straight to half across, half down)
const KNOT = { size: 5.5, length: 12, round: 1.4, from: 0.1 };

/**
 * Points every CSS px along the way through `corners`, each corner rounded off into a curve of up
 * to BEND px (half the shorter of its two sides at most).
 */
function softPath(corners) {
    const points = corners.filter((p, i) => i === 0 || p[0] !== corners[i - 1][0] || p[1] !== corners[i - 1][1]);
    const length = ([x0, y0], [x1, y1]) => Math.hypot(x1 - x0, y1 - y0);
    const toward = (from, to, distance) => {
        const share = distance / length(from, to);
        return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
    };
    const samples = [];
    const straight = (from, to) => {
        const steps = Math.ceil(length(from, to));
        for (let i = 0; i < steps; i++) samples.push(toward(from, to, i));
    };
    let start = points[0];
    for (let i = 1; i < points.length - 1; i++) {
        const [before, corner, after] = [points[i - 1], points[i], points[i + 1]];
        const radius = Math.min(BEND, length(before, corner) / 2, length(corner, after) / 2);
        const [enter, leave] = [toward(corner, before, radius), toward(corner, after, radius)];
        straight(start, enter);
        // The bend: a curve from `enter` to `leave` drawn towards the corner
        const steps = Math.ceil(radius * 2);
        for (let s = 0; s < steps; s++) {
            const t = s / steps;
            const [a, b, c] = [(1 - t) ** 2, 2 * (1 - t) * t, t ** 2];
            samples.push([a * enter[0] + b * corner[0] + c * leave[0], a * enter[1] + b * corner[1] + c * leave[1]]);
        }
        start = leave;
    }
    straight(start, points.at(-1));
    return samples;
}

/**
 * A hand drawing a wave: how far to one side (as a share of the most it may) it has strayed at `u` CSS px along
 * the page. Not one even sine but the way a pen goes: its waves come a little longer or shorter as
 * it goes, swell and calm almost to a straight line, lean a touch to one side (a crest that isn't
 * the trough turned over), and the whole line wanders slowly off the true. All of it from `seed`,
 * so each hand draws its own line, and the same one every time the page is laid out.
 */
function hand(seed) {
    const next = seeded(seed);
    const turn = () => next() * 2 * Math.PI;
    const length = WAKE.shortest + next() * (WAKE.longest - WAKE.shortest);
    // The slower changes, each over a few waves, at lengths that never fall into step with them
    const [wander, swell, drift] = [2.6 + next(), 3.8 + next() * 1.6, 6 + next() * 2.5].map((waves) => waves * length);
    const [start, wanderAt, swellAt, leanAt, driftAt] = [turn(), turn(), turn(), turn(), turn()];
    const lean = 0.12 + next() * 0.16;
    // How far the calms fall from the fullest waves (0 would draw them straight). Not far: the
    // wave is only two star-field pixels each way, and much less than that reads as a shaky line
    const lift = 0.75 + next() * 0.15;
    return (u) => {
        const wave = (2 * Math.PI * u) / length + 1.1 * Math.sin((2 * Math.PI * u) / wander + wanderAt) + start;
        const strength = lift + (1 - lift) * (0.5 + 0.5 * Math.sin((2 * Math.PI * u) / swell + swellAt));
        const stroke = (Math.sin(wave) + lean * Math.sin(2 * wave + leanAt)) / (1 + lean);
        return 0.88 * strength * stroke + 0.12 * Math.sin((2 * Math.PI * u) / drift + driftAt);
    };
}

/**
 * The same points rippled to either side of the way they run, like a boat's wake drawn by hand: a
 * gentle, uneven wave of up to WAKE.across or WAKE.down CSS px each way (see hand), every leg of the route in a
 * hand of its own, `leg`, smoothed away where the line leaves and reaches a star (WAKE.ease px), so
 * it meets the constellations straight.
 */
function ripple(points, leg) {
    const along = [0];
    for (let i = 1; i < points.length; i++) {
        along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    }
    const total = along.at(-1);
    // One hand for the level runs and another for the upright ones, so the two halves of a leg
    // don't repeat each other either
    const [across, down] = [hand(Math.floor(hash(leg + 1, 1, 7) * 2 ** 31)), hand(Math.floor(hash(leg + 1, 2, 7) * 2 ** 31))];
    // The way it runs, from a few points either side, so it turns as smoothly as the bends do
    const SPAN = 4;
    let bend = -1; // which of the leg's bends the line is in, counted from 0
    let bendFrom = -1; // how far along the leg that bend began; -1 out of a bend
    return points.map(([x, y], i) => {
        const [before, after] = [points[Math.max(0, i - SPAN)], points[Math.min(points.length - 1, i + SPAN)]];
        const [dx, dy] = [after[0] - before[0], after[1] - before[1]];
        const length = Math.hypot(dx, dy) || 1;
        const ease = Math.min(1, along[i] / WAKE.ease, (total - along[i]) / WAKE.ease);
        // The waves are counted from fixed places on the page (across on a level run, down on an
        // upright one), not from where the leg begins: a figure moving a little lengthens or
        // shortens its end of the leg, or lifts the level run into it, and the waves stay exactly
        // where they were. Through a bend the one hand hands over to the other as the line turns;
        // counting both from one place there would sweep through a hundred waves in a few px
        const level = Math.abs(dx) / (Math.abs(dx) + Math.abs(dy) || 1);
        const swell = ease * (level * WAKE.across * across(x) + (1 - level) * WAKE.down * down(y));
        // In a bend the pen slows and goes round on itself a few times, a little knot in the turn
        // (see KNOT): fullest where the line runs half across and half down, gone on the straight
        const turning = 4 * level * (1 - level);
        if (turning > KNOT.from && bendFrom < 0) [bend, bendFrom] = [bend + 1, along[i]];
        if (turning <= KNOT.from) bendFrom = -1;
        let [side, on] = [0, 0];
        if (bendFrom >= 0) {
            // Counted from where the bend begins, so a figure moving the bend moves its knot whole;
            // each bend's knot its own size and its own start
            const size = KNOT.size * (0.7 + 0.6 * hash(leg + 1, bend + 1, 11)) * ease * turning ** 2;
            const loop = (2 * Math.PI * (along[i] - bendFrom)) / KNOT.length + 2 * Math.PI * hash(leg + 1, bend + 1, 13);
            [side, on] = [size * Math.sin(loop), KNOT.round * size * Math.cos(loop)];
        }
        // Sideways to the way it runs, and the knot's loops back and forth along it
        const [tx, ty] = [dx / length, dy / length];
        return [x - ty * (swell + side) + tx * on, y + tx * (swell + side) + ty * on];
    });
}

/**
 * The star-field pixels a run of points passes through, in order, one pixel wide: where a step
 * goes both across and down, the pixel at the elbow is left out, so the line never doubles up.
 */
function pixelLine(points, originX) {
    const cells = [];
    for (const [x, y] of points) {
        const cell = [Math.floor((x - originX) / PIXEL), Math.floor(y / PIXEL)];
        const last = cells.at(-1);
        if (!last || last[0] !== cell[0] || last[1] !== cell[1]) cells.push(cell);
    }
    return cells.filter((cell, i) => {
        const [before, after] = [cells[i - 1], cells[i + 1]];
        if (!before || !after) return true;
        const elbow = (before[0] === cell[0] || before[1] === cell[1]) && (after[0] === cell[0] || after[1] === cell[1]);
        return !(elbow && before[0] !== after[0] && before[1] !== after[1]);
    });
}

const LINE = '#24508a'; // a dim night blue, quieter than any star
let gold = ''; // --rpg-gold, read from the stylesheet: what the pointer is on
const DIM = 0.45; // an unlit star, as the field's furthest (LEVELS in js/stars.js)
const STEP_MS = 1000 / 12; // the trace moves on in steps, not smoothly
const PIXELS_PER_STEP = 3; // a figure takes a few seconds
const STAGGER_MS = 1500; // the right of a pair starts this much after the left
const GROWN_AT = 0.35; // share of the way down the screen a figure grown by scrolling is whole at
const BEAM_LENGTH = 28; // art pixels, when the beam points straight to one side
const MARGIN = 3; // art pixels a figure keeps from its column's edges
const REACH = 3; // art pixels round its lines and stars at which the pointer is on a figure
// The light that runs along a figure asking to be checked (see beckon): how many of its line's
// pixels are lit at once, how many it moves on each step, and how many steps it rests between runs
const SHINE = { width: 8, pace: 2, rest: 18 };
// The widest column a figure is sized by, in CSS px: the column of a screen about 1620px wide. On
// wider screens the figures stay that size and the sky round them grows (the owner's choice,
// 2026-10-25: smaller figures read as stars in a sky, not as pictures beside the page).
// MANUAL: it follows the column's width in css/styles.css (.constellation); change it with that.
const SIZING_WIDTH = 110;

/** Pixels of a line from `a` to `b` on the grid, leaving a pixel of sky round each star. */
function linePixels([x0, y0], [x1, y1]) {
    const pixels = [];
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let error = dx + dy;
    let [x, y] = [x0, y0];
    for (;;) {
        const nearStar = Math.max(Math.abs(x - x0), Math.abs(y - y0)) <= 1 || Math.max(Math.abs(x - x1), Math.abs(y - y1)) <= 1;
        if (!nearStar) pixels.push([x, y]);
        if (x === x1 && y === y1) return pixels;
        const twice = 2 * error;
        if (twice >= dy) {
            error += dy;
            x += sx;
        }
        if (twice <= dx) {
            error += dx;
            y += sy;
        }
    }
}

/** `value` held between `low` and `high`; `low` if there is no room between them. */
const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));

/** How far down `element` sits in `main`, leaving out any transform an animation has put on the way. */
function topIn(element, main) {
    let top = 0;
    for (let node = element; node && node !== main; node = node.offsetParent) top += node.offsetTop;
    return top;
}

/** Adds the constellations to `main`, a pair beside each of the BANDS. */
export function initConstellations(main, signal) {
    gold = getComputedStyle(document.documentElement).getPropertyValue('--rpg-gold').trim();
    const figures = FIGURES.map((figure, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `constellation constellation-${index % 2 ? 'right' : 'left'}${figure.sea ? ' constellation-sea' : ''}`;
        button.dataset.figure = figure.id;
        button.setAttribute('aria-label', `A constellation: the ${figure.id}`);
        const canvas = document.createElement('canvas');
        button.append(canvas);
        main.append(button);
        // Brought up to date as it comes into view or is laid out again too: a jump (the End key, a
        // restored scroll) may bring no scroll event after it, and the route needs its new place
        const { move, anchor, beckon } = drawFigure(button, canvas, figure, (index % 2) * STAGGER_MS, signal, () => follow());
        return { button, move, anchor, beckon, left: 0, top: 0 };
    });
    const byId = Object.fromEntries(FIGURES.map(({ id }, index) => [id, figures[index]]));

    // The route between them (see ROUTE), on a canvas of its own behind the page's blocks, and the
    // traveller at its head on a canvas of three star-field pixels square, moved along it, so
    // moving the traveller never means repainting the route
    const route = document.createElement('canvas');
    route.className = 'constellation-route';
    route.setAttribute('aria-hidden', 'true');
    const traveller = document.createElement('canvas');
    traveller.className = 'constellation-traveller';
    traveller.setAttribute('aria-hidden', 'true');
    traveller.width = traveller.height = 3;
    main.prepend(route, traveller);
    const routeCtx = route.getContext('2d');
    const travellerCtx = traveller.getContext('2d');
    let placed = false; // whether `place` has measured the page yet; nothing is drawn before
    let routeLeft = 0; // where the route's canvas starts in `main`, in CSS px
    let mainWidth = 0;
    const gaps = ROUTE.map(() => 0); // the height in `main` each leg crosses the page at
    // Each leg's pixels and what they were worked out from, so a leg is only worked out again
    // when one of its ends or its gap has moved (see drawRoute)
    const legs = ROUTE.map(() => ({ from: '', pixels: [] }));

    // Where each band's middle sits in `main`, kept up to date as the page's height changes
    const middles = BANDS.map(() => 0);
    const place = () => {
        BANDS.forEach(([from, to], band) => {
            const first = main.querySelector(from);
            const last = main.querySelector(to);
            const top = topIn(first, main);
            const height = topIn(last, main) + last.offsetHeight - top;
            middles[band] = top + height / 2;
            figures.forEach((entry, index) => {
                if (FIGURES[index].band !== band) return;
                entry.button.style.top = `${top}px`;
                entry.button.style.height = `${height}px`;
                entry.top = top;
            });
        });
        // Read here, not as the page scrolls: none of it moves with the scroll
        figures.forEach((entry) => (entry.left = entry.button.offsetLeft));
        mainWidth = main.clientWidth;
        ROUTE.forEach(({ gap }, leg) => {
            if (!gap) return;
            const [upper, lower] = gap.map((selector) => main.querySelector(selector));
            gaps[leg] = (topIn(upper, main) + upper.offsetHeight + topIn(lower, main)) / 2;
        });
        route.style.height = `${main.offsetHeight}px`;
        // Only when its size has changed: setting it clears and remakes the whole canvas
        if (route.width !== route.clientWidth || route.height !== main.offsetHeight) {
            route.width = route.clientWidth;
            route.height = main.offsetHeight;
            painted = 0;
        }
        routeLeft = route.offsetLeft;
        weights = null; // the page's blocks may have moved: each leg's share is measured again
        placed = true;
        follow();
    };

    const readView = () => ({
        scroll: window.scrollY,
        height: window.innerHeight,
        room: document.documentElement.scrollHeight - window.innerHeight, // how far the page scrolls
    });

    /**
     * Draws the route as far down as the page has been read: none of it at the top, all of it at
     * the end, so it is drawn going down and taken back going up. All of it with reduced motion
     * (`view` null), and none where the constellations aren't shown.
     */
    function drawRoute(view) {
        if (!placed || !route.width) return;
        // The star-field pixels of the whole route, in order, on the route's canvas
        const pixels = [];
        let reshaped = false;
        let laidOut = 0;
        for (const [leg, link] of ROUTE.entries()) {
            const from = byId[link.from];
            const to = byId[link.to];
            const start = from.anchor(link.out);
            const end = to.anchor(link.in);
            if (!start || !end) break; // the rest of the way isn't laid out yet
            laidOut = leg + 1;
            const [ax, ay] = [from.left + start[0], from.top + start[1]];
            const [bx, by] = [to.left + end[0], to.top + end[1]];
            const workedFrom = [ax, ay, start[2], bx, by, end[2], gaps[leg], mainWidth, routeLeft].join();
            if (legs[leg].from === workedFrom) {
                pixels.push(...legs[leg].pixels);
                continue;
            }
            reshaped = true;
            let corners;
            if (link.gap) {
                // Each lane beside the page, on the side of the figure it serves
                const lane = (x, distance) => (x < 0 ? -distance : mainWidth + distance);
                const cameDownALane = leg > 0 && ROUTE[leg - 1].gap;
                const outLane = lane(ax, cameDownALane ? LANES.out : LANES.in);
                const inLane = lane(bx, LANES.in);
                corners = [
                    [ax, ay],
                    [outLane, ay],
                    [outLane, gaps[leg]],
                    [inLane, gaps[leg]],
                    [inLane, by],
                    [bx, by],
                ];
            } else {
                // Down the column, stepping across halfway if the two stars don't stand one over the other
                const middle = (ay + by) / 2;
                corners = [
                    [ax, ay],
                    [ax, middle],
                    [bx, middle],
                    [bx, by],
                ];
            }
            // Softly bent, rippled like a wake, and leaving some sky round each star it joins
            const clear = ([x, y], [sx, sy], room) => Math.hypot(x - sx, y - sy) >= room;
            const points = ripple(softPath(corners), leg).filter(
                (point) => clear(point, [ax, ay], start[2]) && clear(point, [bx, by], end[2]),
            );
            legs[leg] = { from: workedFrom, pixels: pixelLine(points, routeLeft) };
            pixels.push(...legs[leg].pixels);
        }
        if (reshaped || pixels.length !== routePixels.length) painted = 0; // the old line is no guide to the new
        routePixels = pixels;
        legsLaidOut = laidOut;
        // Each leg's share of the way, fixed once the whole route is first laid out after the page
        // is measured, so the line's ends moving with their figures never changes it
        if (!weights && legsLaidOut === ROUTE.length) weights = legs.map(({ pixels: legPixels }) => legPixels.length);
        const total = legs.slice(0, legsLaidOut).reduce((sum, _, leg) => sum + weightOf(leg), 0);
        // Once the line has reached the key it stays, all the way, for the rest of the visit
        const share = view && !reachedKey ? clamp(view.scroll / Math.max(1, view.room), 0, 1) : 1;
        routeTarget = share * total;
        if (!view) routeShown = routeTarget; // with reduced motion it is simply there
        paintRoute();
        if (routeShown !== routeTarget && !routeFrame) chaseRoute();
    }

    let routePixels = []; // the route's pixels, in order (see drawRoute)
    let legsLaidOut = 0; // how many of ROUTE's legs `routePixels` holds
    let weights = null; // each leg's share of the way (see drawRoute); null until the route is whole
    // How far along the route the line is drawn, and how far the scroll asks for, counted in the
    // legs' shares of the way rather than in pixels: a leg whose ends move with their figures
    // grows or shrinks, but the line drawn along the rest of the route stays where it is
    let routeShown = 0;
    let routeTarget = 0;
    let routeFrame = 0;
    let painted = 0; // how many of the line's pixels are on the canvas now (0 after it has been reshaped)
    let reachedKey = false; // the line has come all the way to the key on this visit: it stays

    const weightOf = (leg) => weights?.[leg] || legs[leg].pixels.length || 1;

    /** How many of the line's pixels are drawn when it is `along` the way (see routeShown). */
    function pixelsAt(along) {
        let count = 0;
        for (let leg = 0; leg < legsLaidOut; leg++) {
            const [length, weight] = [legs[leg].pixels.length, weightOf(leg)];
            if (along >= weight) {
                count += length;
                along -= weight;
            } else return count + Math.round((along / weight) * length);
        }
        return count;
    }

    /**
     * Brings the canvas to as much of the line as `routeShown` asks for. While the line keeps its
     * shape only the pixels drawn on or taken back since last time are touched; a reshaped line is
     * drawn afresh.
     */
    function paintRoute() {
        const shown = Math.min(pixelsAt(routeShown), routePixels.length);
        if (!painted) routeCtx.clearRect(0, 0, route.width, route.height);
        routeCtx.fillStyle = LINE;
        routeCtx.globalAlpha = ROUTE_ALPHA;
        for (let i = painted; i < shown; i++) {
            const [x, y] = routePixels[i];
            routeCtx.fillRect(x * PIXEL, y * PIXEL, PIXEL, PIXEL);
        }
        routeCtx.globalAlpha = 1;
        for (let i = shown; i < painted; i++) {
            const [x, y] = routePixels[i];
            routeCtx.clearRect(x * PIXEL, y * PIXEL, PIXEL, PIXEL);
        }
        painted = shown;
        paintTraveller(shown);
        // Once the line has come all the way to the key it stays there for the visit, and the key
        // asks to be checked: it is the end of the way, and it points back up the path to the
        // village (see `key` in js/rpg.js)
        reachedKey ||= legsLaidOut === ROUTE.length && shown === routePixels.length && routeShown === routeTarget;
        byId[ROUTE.at(-1).to].beckon(reachedKey);
    }

    /**
     * The traveller at the head of the line, as the sailboat leads its own voyage: a star that
     * flashes its cross while the line is drawn on or taken back, and rests as a single pixel
     * where the line stops (at the key, once it is whole). Not there before the line begins.
     */
    function paintTraveller(shown) {
        traveller.style.visibility = shown ? 'visible' : 'hidden';
        if (!shown) return;
        const [x, y] = routePixels[shown - 1];
        traveller.style.transform = `translate(${routeLeft + (x - 1) * PIXEL}px, ${(y - 1) * PIXEL}px)`;
        travellerCtx.clearRect(0, 0, 3, 3);
        travellerCtx.fillStyle = NIGHT_TINTS[2];
        if (routeShown !== routeTarget) {
            travellerCtx.fillRect(0, 1, 3, 1);
            travellerCtx.fillRect(1, 0, 1, 3);
        } else travellerCtx.fillRect(1, 1, 1, 1);
    }

    /**
     * Draws the route on, or takes it back, towards what the scroll asks for at its own unhurried
     * pace (ROUTE_PACE), in the trace's steps: a quick scroll doesn't send the line racing across
     * the page; it follows on behind. Only where it can be seen, though: while its head is off the
     * screen it goes straight on to where it comes into view (or to where the scroll asks, if that
     * comes first), so a long scroll never leaves it crawling towards the reader out of sight.
     */
    function chaseRoute() {
        let last = performance.now();
        const onePace = (along) => {
            const behind = routeTarget - along;
            return Math.abs(behind) <= ROUTE_PACE ? routeTarget : along + Math.sign(behind) * ROUTE_PACE;
        };
        routeFrame = requestAnimationFrame(function step(now) {
            if (now - last >= STEP_MS) {
                last = now;
                // Where the screen is on the route's canvas, which starts at the top of `main`
                const top = window.scrollY - main.offsetTop;
                const onScreen = (along) => {
                    const [, y] = routePixels[Math.max(0, Math.min(pixelsAt(along), routePixels.length) - 1)] || [];
                    return y !== undefined && y * PIXEL >= top && y * PIXEL < top + window.innerHeight;
                };
                let next = onePace(routeShown);
                while (next !== routeTarget && !onScreen(next)) next = onePace(next);
                routeShown = next;
                paintRoute(); // once it has caught up, this paints the traveller at rest
            }
            routeFrame = routeShown === routeTarget ? 0 : requestAnimationFrame(step);
        });
    }
    signal.addEventListener('abort', () => cancelAnimationFrame(routeFrame));

    // Each figure follows the scroll by its own rule; with reduced motion they stay at rest, and
    // below the width they show at there is nothing to move.
    const follow = rafThrottle(() => {
        if (!figures[0].button.offsetWidth) return;
        if (reducedMotionQuery.matches) return drawRoute(null);
        // Everything the figures need from the page's layout, read once before any of them moves,
        // so their moves don't make the browser lay the page out again for each
        const view = readView();
        const mainTop = main.offsetTop; // main is not inside a positioned box, so this is its place on the page
        figures.forEach(({ move }, index) => {
            move(view, mainTop + middles[FIGURES[index].band] - view.scroll - view.height / 2);
        });
        drawRoute(view);
    });
    window.addEventListener('scroll', follow, { passive: true, signal });
    // A wider or narrower screen moves the columns beside `main` without resizing `main` itself
    window.addEventListener('resize', rafThrottle(place), { signal });

    const resizes = new ResizeObserver(place);
    resizes.observe(main);
    signal.addEventListener('abort', () => resizes.disconnect());
}

/**
 * Draws `figure` in `button`'s canvas and traces it once it is in view. Returns `move(view,
 * offset)`, which moves it with the page (see FIGURES; `view` is the page's scroll, the screen's
 * height and how far the page scrolls), and `anchor(id)`, where one of its stars is (see ROUTE).
 * Calls `onChange` each time it comes into view or is laid out.
 */
function drawFigure(button, canvas, figure, delay, signal, onChange) {
    const ctx = canvas.getContext('2d');
    const [gridWidth, gridHeight] = figure.grid;
    const [pivotX, pivotY] = figure.pivot ?? [gridWidth / 2, gridHeight / 2];
    let placement = null; // where the figure sits in the canvas: [centre x, centre y, scale]
    let stars = []; // [x, y, bright]
    let pixels = []; // the lines' pixels, in the order they are traced
    let lights = []; // the number of traced pixels at which each star lights
    let traced = 0; // share of the pixels traced, kept as a share so a resize keeps the drawing's progress
    let whole = false; // drawn in full, and so can be checked
    let pointed = false; // the pointer is on the figure (see isOnFigure), not just its column
    let onFigure = new Uint8Array(0); // per canvas pixel, 1 where the figure is (see shape)
    let focused = false;
    let boxHeight = 0; // the column's height in CSS px, read when it is laid out
    let angle = 0; // degrees, already rounded to the figure's step
    let beam = 0; // the beam's turn, as the cosine of its angle: 1 pointing right, -1 left
    let drifted = 0; // how far across it has drifted (see `drift`)
    let driftRoom = [0, 0]; // art pixels it can drift from its place, to the left and to the right
    let home = 0; // its centre's place before it drifts
    let shift = 0; // CSS px it hangs back by (see `depth`)
    const settled = { x: 0, shift: 0 }; // where the page puts it, which a `lag` gets to in time
    let settleFrame = 0;
    let unseen = false; // it moved out of view and its canvas hasn't caught up yet (see `move`)
    let pointer = null; // where the pointer last was over its column, while it is there
    let beckoning = false; // asking to be checked (see beckon)
    let answered = false; // it has been checked on this visit, so it no longer asks
    let shine = -1; // the head of the beckoning light, as an index into `pixels`; -1 between runs
    let steady = false; // with reduced motion, the beckoning light lights it all, still
    let shineFrame = 0;

    // Where a grid point lands on the canvas, turned by the current angle about the pivot
    const project = ([x, y]) => {
        const [centreX, centreY, scale] = placement;
        const turn = (angle * Math.PI) / 180;
        const [dx, dy] = [x - pivotX, y - pivotY];
        const [rx, ry] = [dx * Math.cos(turn) - dy * Math.sin(turn), dx * Math.sin(turn) + dy * Math.cos(turn)];
        return [
            Math.round(centreX + (pivotX - gridWidth / 2 + rx) * scale),
            Math.round(centreY + (pivotY - gridHeight / 2 + ry) * scale),
        ];
    };

    // Lays out the stars and lines at the current angle
    const shape = () => {
        const at = {};
        for (const [id, [x, y, bright]] of Object.entries(figure.stars)) at[id] = [...project([x, y]), bright];
        const order = Object.keys(at);
        stars = order.map((id) => at[id]);
        pixels = [];
        lights = order.map(() => Infinity);
        const lightAt = (id, count) => {
            const i = order.indexOf(id);
            lights[i] = Math.min(lights[i], count);
        };
        for (const path of figure.paths) {
            lightAt(path[0], pixels.length);
            for (let i = 1; i < path.length; i++) {
                pixels.push(...linePixels(at[path[i - 1]], at[path[i]]));
                lightAt(path[i], pixels.length);
            }
        }
        // Which pixels of the canvas are on the figure: its lines and stars, and REACH round them
        const { width, height } = canvas;
        onFigure = new Uint8Array(width * height);
        const box = [Infinity, Infinity, -Infinity, -Infinity]; // left, top, right, bottom
        for (const [px, py] of [...pixels, ...stars]) {
            for (let y = Math.max(0, py - REACH); y <= Math.min(height - 1, py + REACH); y++) {
                onFigure.fill(1, y * width + Math.max(0, px - REACH), y * width + Math.min(width, px + REACH + 1));
            }
            [box[0], box[1], box[2], box[3]] = [Math.min(box[0], px), Math.min(box[1], py), Math.max(box[2], px), Math.max(box[3], py)];
        }
        // The keyboard's focus frame goes round the figure, where it can be checked, not round its
        // whole column (css/styles.css, .constellation:focus-visible::after)
        const style = button.style;
        style.setProperty('--figure-left', `${(box[0] - REACH) * PIXEL}px`);
        style.setProperty('--figure-top', `${(box[1] - REACH) * PIXEL}px`);
        style.setProperty('--figure-width', `${(box[2] - box[0] + 1 + 2 * REACH) * PIXEL}px`);
        style.setProperty('--figure-height', `${(box[3] - box[1] + 1 + 2 * REACH) * PIXEL}px`);
    };

    /** Whether a pointer event is on the figure itself, rather than the sky of its column. */
    const isOnFigure = (event) => {
        const bounds = canvas.getBoundingClientRect();
        const x = Math.floor((event.clientX - bounds.left) / PIXEL);
        const y = Math.floor((event.clientY - bounds.top) / PIXEL);
        return x >= 0 && y >= 0 && x < canvas.width && y < canvas.height && onFigure[y * canvas.width + x] === 1;
    };

    // Sizes the canvas to the column and finds the figure's place in it
    const layout = () => {
        boxHeight = button.clientHeight;
        const width = Math.floor(button.clientWidth / PIXEL);
        const height = Math.floor(boxHeight / PIXEL);
        canvas.width = width;
        canvas.height = height;
        const { x, y, size } = figure.place;
        // Sized by an ordinary column, the same for every figure, however far its own reaches
        // beyond one (--constellation-reach, see `sea`), and no wider than SIZING_WIDTH
        const reach = parseFloat(getComputedStyle(button).getPropertyValue('--constellation-reach')) || 0;
        const column = Math.floor(Math.min(button.clientWidth - reach, SIZING_WIDTH) / PIXEL);
        const room = [column - 2 * MARGIN, height - 2 * MARGIN];
        const scale = size * Math.min(room[0] / gridWidth, room[1] / gridHeight);
        const halfHeight = (gridHeight * scale) / 2;
        // At its share of the column, as far as it fits however it is turned or drifted
        const [left, right] = reachAcross(scale);
        const [lowest, highest] = [MARGIN + left, width - 1 - MARGIN - right];
        const centreX = clamp(x * width, lowest, highest);
        const centreY = clamp(y * height, MARGIN + halfHeight, height - MARGIN - halfHeight);
        // How far it can drift each way from there (see `drift`)
        driftRoom = figure.drift ? [Math.max(0, centreX - lowest), Math.max(0, highest - centreX)] : [0, 0];
        home = centreX;
        placement = [driftedX(), centreY, scale];
        shape();
    };

    /**
     * How far its stars reach to the left and the right of its centre, in art pixels, at the
     * widest of every turn in its tiltRange (the steps it turns in, each way), crosses included.
     */
    function reachAcross(scale) {
        const [least, most] = figure.tiltRange ?? [0, 0];
        const step = figure.tiltStep ?? 1;
        let [left, right] = [0, 0];
        for (let turnBy = Math.floor(least / step) * step; turnBy <= Math.ceil(most / step) * step; turnBy += step) {
            const turn = (turnBy * Math.PI) / 180;
            for (const [x, y] of Object.values(figure.stars)) {
                const across = (pivotX - gridWidth / 2 + (x - pivotX) * Math.cos(turn) - (y - pivotY) * Math.sin(turn)) * scale;
                [left, right] = [Math.max(left, -across), Math.max(right, across)];
            }
        }
        return [Math.ceil(left) + 1, Math.ceil(right) + 1];
    }

    /** Where its centre is across the column, drifted as far as `drifted` says. */
    function driftedX() {
        return home + Math.round(drifted * driftRoom[drifted < 0 ? 0 : 1]);
    }

    const draw = () => {
        if (!placement) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const count = Math.round(traced * pixels.length);
        const golden = whole && (pointed || focused); // gold only for what can be checked
        for (let i = 0; i < count; i++) {
            // Where the beckoning light is passing (see beckon), the line is lit
            const shining = steady || (i <= shine && i > shine - SHINE.width);
            ctx.fillStyle = golden ? gold : shining && beckoning ? NIGHT_TINTS[2] : LINE;
            ctx.fillRect(pixels[i][0], pixels[i][1], 1, 1);
        }
        const order = Object.keys(figure.stars);
        stars.forEach(([x, y, bright], i) => {
            // A star joined to nothing (the lighthouse's light) lights with the finished figure
            const lit = count >= lights[i] || traced === 1;
            ctx.globalAlpha = lit ? 1 : DIM;
            ctx.fillStyle = bright ? NIGHT_TINTS[2] : NIGHT_TINTS[1];
            ctx.fillRect(x, y, 1, 1);
            if (bright && lit) {
                // Facing the beam head on, its star flares wider
                const flare = order[i] === figure.beam && Math.abs(beam) < 0.3 ? 2 : 1;
                ctx.fillRect(x - flare, y, 2 * flare + 1, 1);
                ctx.fillRect(x, y - flare, 1, 2 * flare + 1);
            }
        });
        // The beam, every other pixel, once the figure is finished: as long as it points to the side
        if (figure.beam && traced === 1) {
            const [x, y] = stars[order.indexOf(figure.beam)];
            const length = Math.round(Math.abs(beam) * BEAM_LENGTH);
            const way = Math.sign(beam);
            ctx.fillStyle = golden ? gold : NIGHT_TINTS[1];
            for (let step = 3; step <= length; step += 2) {
                ctx.globalAlpha = step < length / 2 ? 0.8 : 0.4; // two steps of light, not a smooth fade
                ctx.fillRect(x + way * step, y, 1, 1);
            }
        }
        ctx.globalAlpha = 1;
    };

    // Not `disabled`: that would drop the keyboard's focus from a figure being undrawn under it.
    // A figure that isn't whole is only taken out of the tab order and ignores presses.
    const setWhole = (on) => {
        whole = on;
        button.setAttribute('aria-disabled', String(!on));
        button.tabIndex = on ? 0 : -1;
    };
    setWhole(false); // until it is drawn

    const finish = () => {
        traced = 1;
        setWhole(true);
        draw();
    };

    const resizes = new ResizeObserver(() => {
        if (!button.clientWidth) return; // hidden below the width it shows at
        layout();
        draw();
        onChange();
    });
    resizes.observe(button);

    // Traced once, the first time it is on screen; with reduced motion it is there already drawn.
    let frame = 0;
    let timer = 0;
    const trace = () => {
        let last = performance.now();
        frame = requestAnimationFrame(function step(now) {
            if (now - last >= STEP_MS) {
                last = now;
                traced = Math.min(1, traced + PIXELS_PER_STEP / Math.max(1, pixels.length));
                if (traced === 1) return finish();
                draw();
            }
            frame = requestAnimationFrame(step);
        });
    };
    // The first pair, on screen as the page opens, is traced by the clock; the rest grow with the
    // scroll as they are neared (see the end of this function).
    const byScroll = figure.band > 0;
    let visible = false;
    let watched = false;
    watchInView(button, signal, (inView) => {
        visible = inView;
        if (inView) onChange();
        if (!inView || !button.clientWidth || watched) return;
        watched = true;
        if (reducedMotionQuery.matches) finish();
        else if (!byScroll) timer = setTimeout(trace, delay);
    });

    // Where the pointer and the focus are is kept whether or not the figure is whole, so it turns
    // gold the moment it is, under a pointer that was already resting on it. The column is the
    // button, but only the figure in it answers the pointer: the sky round it is just sky.
    const point = (on) => {
        if (on === pointed) return;
        pointed = on;
        button.classList.toggle('is-pointed', on);
        draw();
    };
    const track = (type, set) => button.addEventListener(type, () => (set(), draw()), { signal });
    const followPointer = (event) => {
        pointer = { clientX: event.clientX, clientY: event.clientY };
        point(isOnFigure(pointer));
    };
    // A press on the sky round the figure is no press on it, so it doesn't take the focus either
    button.addEventListener('mousedown', (event) => !isOnFigure(event) && event.preventDefault(), { signal });
    button.addEventListener('pointerenter', followPointer, { signal });
    button.addEventListener('pointermove', followPointer, { signal });
    button.addEventListener(
        'pointerleave',
        () => {
            pointer = null;
            point(false);
        },
        { signal },
    );
    // Only the keyboard's focus lights it: a click focuses the button too, and that focus mustn't
    // keep it gold once the pointer has gone
    track('focus', () => (focused = button.matches(':focus-visible')));
    track('blur', () => (focused = false));
    button.addEventListener(
        'click',
        (event) => {
            // A press from the keyboard (Enter, Space) has no place on screen: it is for the figure
            const fromKeyboard = event.detail === 0;
            if (!whole || (!fromKeyboard && !isOnFigure(event))) return;
            answered = true; // it has been heard: it stops beckoning (see beckon)
            beckon(false);
            button.dispatchEvent(new CustomEvent('check'));
        },
        { signal },
    );

    /**
     * Asks to be checked, or stops asking: a short band of light runs along its lines in the order
     * they were traced, rests, and runs again, in the trace's steps, until it is checked once. With
     * reduced motion its lines are simply lit, still.
     */
    function beckon(on) {
        on = on && !answered;
        if (on === beckoning) return;
        beckoning = on;
        cancelAnimationFrame(shineFrame);
        shine = -1;
        steady = on && reducedMotionQuery.matches;
        if (on && !steady) {
            let [last, resting] = [performance.now(), 0];
            shineFrame = requestAnimationFrame(function step(now) {
                if (now - last >= STEP_MS) {
                    last = now;
                    if (shine - SHINE.width > pixels.length) {
                        // Past the end: it rests a while before it runs again
                        if (++resting >= SHINE.rest) [shine, resting] = [-1, 0];
                    } else shine += SHINE.pace;
                    if (visible) draw();
                }
                shineFrame = requestAnimationFrame(step);
            });
        }
        draw();
    }
    signal.addEventListener('abort', () => cancelAnimationFrame(shineFrame));
    // Enter and Space press the button; they mustn't also move the tour's dialogue on (js/rpg.js)
    button.addEventListener(
        'keydown',
        (event) => {
            if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
        },
        { signal },
    );

    signal.addEventListener('abort', () => {
        resizes.disconnect();
        cancelAnimationFrame(frame);
        clearTimeout(timer);
    });

    const move = (view, offset) => {
        const { scroll } = view;
        // Hanging back by its depth, in whole star-field pixels
        settled.shift = Math.round((-offset * (figure.depth ?? 0)) / PIXEL) * PIXEL;
        if (!figure.lag) setShift(settled.shift);
        if (!placement) return;
        // Its turn and drift are kept up to date out of view too, for the route that runs to it;
        // only drawing it, and growing it, wait until it is seen
        const step = figure.tiltStep ?? 1;
        const nextAngle = figure.tilt ? Math.round(figure.tilt(scroll, offset) / step) * step : 0;
        // In steps too, so the beam's length changes a few pixels at a time
        const nextBeam = figure.beam ? Math.round(Math.cos(figure.beamTurn(scroll)) * 8) / 8 : 0;
        // In whole art pixels across the column
        drifted = figure.drift ? clamp(figure.drift(scroll, offset), -1, 1) : 0;
        settled.x = driftedX();
        // A figure with a `lag` gets there on its own time (see settle); the rest go at once
        const nextX = figure.lag ? placement[0] : settled.x;
        if (figure.lag) settle();
        const moved = nextAngle !== angle || nextX !== placement[0];
        angle = nextAngle;
        placement[0] = nextX;
        if (moved) shape();
        unseen ||= moved; // drawn as it was, not as it is now
        if (!visible) return;
        // The page or the figure has moved under a pointer that may not have: no pointer event
        // says so, so where it is is checked again (only while it is over this column)
        if (pointer) point(isOnFigure(pointer));
        const grown = byScroll && grow(view, offset);
        if (!unseen && nextBeam === beam && !grown) return;
        beam = nextBeam;
        unseen = false;
        draw();
    };

    function setShift(to) {
        shift = to;
        button.style.transform = shift ? `translateY(${shift}px)` : '';
    }

    /**
     * Moves a figure with a `lag` towards where the page has put it (`settled`), `lag` star-field
     * pixels a step across and as many down or up, in the trace's steps, until it is there.
     */
    function settle() {
        if (settleFrame || !placement) return;
        let last = performance.now();
        settleFrame = requestAnimationFrame(function step(now) {
            if (now - last >= STEP_MS) {
                last = now;
                const toward = (from, to, most) => from + Math.sign(to - from) * Math.min(Math.abs(to - from), most);
                setShift(toward(shift, settled.shift, figure.lag * PIXEL));
                placement[0] = toward(placement[0], settled.x, figure.lag);
                shape();
                if (visible) draw();
                else unseen = true;
                onChange(); // the route runs to it, and has to follow
            }
            const there = shift === settled.shift && placement[0] === settled.x;
            settleFrame = there ? 0 : requestAnimationFrame(step);
        });
    }
    signal.addEventListener('abort', () => cancelAnimationFrame(settleFrame));

    /**
     * Where the middle of star `id` is in the column, in CSS px, as it is now drawn, and how much
     * sky the route leaves round it (more for a `ringed` figure: past its farthest star); null
     * before it is laid out.
     */
    const anchor = (id) => {
        if (!placement) return null;
        const [x, y] = stars[Object.keys(figure.stars).indexOf(id)];
        let clearance = ROUTE_GAP;
        if (figure.ringed) {
            const [gx, gy] = figure.stars[id];
            const farthest = Math.max(...Object.values(figure.stars).map(([sx, sy]) => Math.hypot(sx - gx, sy - gy)));
            clearance += farthest * placement[2] * PIXEL;
        }
        return [x * PIXEL + PIXEL / 2, y * PIXEL + PIXEL / 2 + shift, clearance];
    };

    return { move, anchor, beckon };

    /**
     * Grows the figure as it is scrolled towards: from nothing as its middle rises over the foot of
     * the screen, to whole by the time it is a third of the way down (or wherever it stands with
     * the page scrolled to the end, if it never gets that high). Scrolled back, it is undrawn the
     * same way, and can't be checked until it is whole again. Returns whether it changed.
     */
    function grow({ scroll, height, room }, offset) {
        const depth = figure.depth ?? 0;
        // How far the figure's middle is below the middle of the screen, where it is drawn
        const middle = offset * (1 - depth) + placement[1] * PIXEL - boxHeight / 2;
        const lowest = middle - (room - scroll) * (1 - depth); // with the page scrolled to the end
        const from = height / 2;
        const to = Math.max(GROWN_AT * height - height / 2, lowest + 1);
        const reach = to >= from ? 1 : clamp((from - middle) / (from - to), 0, 1);
        // In whole steps of the trace, as the clock draws it
        const stepShare = PIXELS_PER_STEP / Math.max(1, pixels.length);
        const next = reach === 1 ? 1 : Math.floor(reach / stepShare) * stepShare;
        if (next === traced) return false;
        traced = next;
        if (traced === 1) finish();
        else if (whole) setWhole(false);
        return true;
    }
}
