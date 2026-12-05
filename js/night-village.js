// The banner's secret. Clicked quickly five times, "THE JOURNEY of LIFE" breaks up into a
// pixel-art town at night, seen from the hill above it, and some seconds later it turns back
// into letters. A wave runs out from the last click: the letters it reaches scramble, then give
// way to blocks of the town's colours, one block for each character; the blocks then sharpen,
// in steps, into the picture. The way back is the same in reverse, from the middle outwards.
// The town is drawn in code on a small canvas in the night watch's manner (js/night-watch.js):
// the site's blues for the night, its RPG gold for what is lit by hand.

import { artRows, hash, random, reducedMotionQuery, rollingCurve, seeded, threshold, watchInView } from './utils.js';

const CLICKS = 5; // presses in a row that call the town up...
const CLICK_GAP_MS = 400; // ...each within this long of the one before
const STAY_MS = 15000; // how long the town stays (while it is on screen) before the letters come back
const SCALE = 3; // screen pixels per pixel of the town
const FPS = 12; // the town's own movement, sprite-like
const STEP_MS = 50; // the wave moves in steps this long, the banner's own tick (js/ascii-interactive.js)
const WAVE_MS = 900; // how long the wave takes to cross the banner
const BAND = 30; // px: the width of the wave's band of scrambled letters
const SHARPEN_MS = 130; // how long each step of the sharpening holds
const GLYPHS = '█▓▒░';
const LABEL = 'Pixel art: a town at night, seen from the hill above it';

// The night, as in the night watch
const SKY_DEEP = '#16284a';
const SKY_GLOW = '#24406e';
const SKY_HORIZON = '#35598f';
const STAR_COLORS = ['#ffffff', '#e6f2ff', '#a5d8ff', '#58a6ff'];
const MOON = '#e6f2ff';
const MOON_SHADE = '#a5d8ff';
const FAR_RIDGE = '#1a2944';
const FAR_RIDGE_LIT = '#2b4268';
const NEAR_RIDGE = '#121c30';
const VALLEY = '#0e1626';
const FIELD = '#132038';
const WATER = '#1c3558';
const WATER_LIT = '#35598f';
const BANK = '#0a1120';
const ROAD = '#26324d';
const ROAD_EDGE = '#182235';
const ROAD_LIT = '#33415f';
const PARAPET = '#3a5482';
const POST = '#0a0f1a';
const GROUND = '#070b12';
const SHADOW = '#04060a';
const RIM = '#1c3558';
const RIM_BRIGHT = '#5b8fd0';
const SMOKE = '#566e92';
const GOLD = '#ffe45c';
const GOLD_DIM = '#b8962e';
const FLAME = '#fff6c2';
const SPILL = '#8a6a22'; // a lit window's light on the wall under it
const WINDOW_DARK = '#0b1220';
const TIMBER = '#0c1220';
// A lamp's light on the air around it, innermost ring first; radii are shares of the lamp's reach
const LAMPLIGHT = [
    [0.4, 'rgba(255, 214, 102, 0.34)'],
    [0.7, 'rgba(255, 214, 102, 0.18)'],
    [1, 'rgba(255, 214, 102, 0.08)'],
];

// The houses are lighter and bluer the farther off they are, as if seen through the night air
const FAR_HOUSE = { wall: '#26395c', wallLit: '#30486f', roof: '#1a2a47', roofLit: '#3b5a8a' };
const NEAR_HOUSE = { wall: '#1e2a42', wallLit: '#3a5482', roof: '#121a2b', roofLit: RIM_BRIGHT };
// The rows of houses down the valley, from the far bank to the foot of the hill: where their
// ground line is (a share of the height) and how big they are
const ROWS = [
    { base: 0.47, size: 0.42 },
    { base: 0.545, size: 0.58 },
    { base: 0.72, size: 0.8 },
    { base: 0.82, size: 1.08 },
];
const CHURCH_ROW = 2;

// What each pixel of the still picture belongs to, so that what moves is only drawn where it
// can be seen: a lit window on its own house, a star in the open sky.
const SKY = 0;
const MOON_ID = 1;
const RIDGE = 2;
const RIVER = 4;
const FIRST_ITEM = 10; // houses, the church, the lamps

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => {
    const [ca, cb] = [rgb(a), rgb(b)];
    return `#${ca.map((value, i) => Math.round(value + (cb[i] - value) * t).toString(16).padStart(2, '0')).join('')}`;
};
const lerp = (a, b, t) => a + (b - a) * t;

/** Works out where everything in a town of `width` x `height` pixels stands. */
function layOut(width, height) {
    const rand = seeded(23);
    const u = width / 156; // drawn for 156 x 120; it stretches to other sizes
    const horizon = Math.round(height * 0.36);
    const moon = { x: Math.round(width * 0.8), y: Math.round(height * 0.15), radius: Math.max(5, Math.round(height * 0.055)) };

    const farCurve = rollingCurve(rand, 5);
    const nearCurve = rollingCurve(rand, 7);
    const far = Array.from({ length: width }, (_, x) => horizon - Math.round((0.3 + 0.7 * farCurve((x / width) * 5)) * height * 0.12));
    const near = Array.from({ length: width }, (_, x) => horizon + 3 - Math.round((0.2 + 0.8 * nearCurve((x / width) * 7)) * height * 0.06));
    // The brow of the hill the town is seen from: low in the middle, where the road goes down
    const brow = Array.from({ length: width }, (_, x) => {
        const side = (x - width / 2) / (width / 2);
        return Math.round(height * (0.93 - 0.09 * side ** 2) + Math.sin(x * 0.21) * 0.8);
    });
    const river = Array.from({ length: width }, (_, x) => Math.round(height * 0.575 + Math.sin((x / width) * Math.PI * 2 + 0.6) * height * 0.018 + (x / width) * height * 0.015));
    const riverDepth = (x) => Math.max(2, Math.round((1.6 + (x / width) * 1.6) * u));

    // The road, from the foot of the picture (t = 0) down into the town (t = 1)
    const road = (t) => ({
        x: width * 0.53 + Math.sin(t * Math.PI * 1.7 + 0.3) * width * 0.13 * (1 - 0.6 * t),
        y: lerp(height + 1, height * 0.47, t ** 0.8),
        half: lerp(6.5, 0.6, t) * u,
    });
    const roadAtY = []; // the road's middle and half-width on each row it crosses
    for (let t = 0; t <= 1; t += 0.002) {
        const point = road(t);
        roadAtY[Math.round(point.y)] ??= point;
    }
    const crossesRoad = (left, right, y) => {
        const point = roadAtY[y];
        return point && right > point.x - point.half - 1.5 && left < point.x + point.half + 1.5;
    };

    let id = FIRST_ITEM;
    const items = []; // whatever stands in the valley, drawn from the back to the front
    const windows = [];
    const chimneys = [];

    const church = { kind: 'church', id: id++, x: Math.round(width * 0.24), base: Math.round(height * ROWS[CHURCH_ROW].base), u };
    church.tower = Math.round(5 * u) + 1;
    church.nave = Math.round(15 * u);
    items.push(church);

    ROWS.forEach(({ base: baseShare, size }, row) => {
        const s = size * u;
        const nearness = row / (ROWS.length - 1);
        const colors = Object.fromEntries(Object.keys(FAR_HOUSE).map((key) => [key, mix(FAR_HOUSE[key], NEAR_HOUSE[key], nearness)]));
        for (let x = -2 - Math.floor(rand() * 4); x < width + 2; ) {
            const wide = Math.round((6 + rand() * 7) * s) + 2;
            const wall = Math.round((4 + rand() * 4) * s) + 1;
            const base = Math.round(height * baseShare + Math.sin((x / width) * Math.PI * 2 + row) * 1.5 * s + (rand() - 0.5) * 2 * s);
            const kind = rand();
            if (crossesRoad(x, x + wide, base)) {
                x += 2;
                continue;
            }
            if (row === CHURCH_ROW && x + wide > church.x - 1 && x < church.x + church.tower + church.nave + 1) {
                x = church.x + church.tower + church.nave + 2;
                continue;
            }
            const house = { kind: 'house', id: id++, x, wide, wall, base, s, colors, row };
            house.roof = kind < 0.6 ? 'gable' : kind < 0.85 ? 'hip' : 'steep';
            house.roofHeight = Math.max(2, Math.round(wide * (house.roof === 'gable' ? 0.48 : house.roof === 'hip' ? 0.32 : 0.68)));
            if (rand() < 0.45 && wide >= 4) {
                const thick = s >= 0.75 ? 2 : 1;
                const cx = x + Math.round(wide * (0.2 + rand() * 0.5));
                const top = base - wall - Math.round(house.roofHeight * 0.75) - Math.max(1, Math.round((1.5 + rand() * 1.5) * s));
                house.chimney = { x: cx, width: thick, top };
                if (row > 0 && rand() < 0.65) {
                    chimneys.push({ x: cx + thick / 2, top: top - 1, depth: base, s, speed: 0.12 + rand() * 0.08, phase: rand() });
                }
            }
            placeWindows(house, rand, () => id++, windows);
            items.push(house);
            x += wide + Math.round((rand() * 3 - 0.8) * Math.max(1, s));
        }
    });

    // Street lamps along the road, on alternate sides
    const front = height + 100; // how far off the hill is: nearer than anything
    const lamps = [0.08, 0.2, 0.33, 0.47, 0.63].map((t, i) => {
        const point = road(t);
        const side = i % 2 ? 1 : -1;
        const x = Math.round(point.x + side * (point.half + 1.5));
        const base = Math.round(point.y);
        const onHill = base >= brow[Math.max(0, Math.min(width - 1, x))] - 1;
        return {
            kind: 'lamp',
            id: id++,
            x,
            base,
            onHill,
            depth: onHill ? front : base,
            post: Math.max(2, Math.round(lerp(6, 2, t) * u)),
            reach: lerp(4.2, 1.8, t) * u,
            phase: rand() * Math.PI * 2,
        };
    });
    items.push(...lamps);
    items.sort((a, b) => a.base - b.base);

    const stars = [];
    for (let i = Math.round((width * horizon) / 80); i > 0; i--) {
        const star = {
            x: Math.floor(rand() * width),
            y: Math.floor(rand() ** 1.3 * horizon),
            color: STAR_COLORS[Math.floor(rand() ** 0.7 * STAR_COLORS.length)],
            big: rand() < 0.07,
            pace: 0.5 + rand() * 2,
            phase: rand() * Math.PI * 2,
        };
        if (Math.hypot(star.x - moon.x, star.y - moon.y) > moon.radius + 4) stars.push(star);
    }
    // Farms on the far side of the valley
    const farLights = Array.from({ length: 7 }, () => {
        const x = Math.floor(rand() * width);
        return { x, y: near[x] + 1 + Math.floor(rand() * 3), pace: 0.3 + rand() * 0.6, phase: rand() * Math.PI * 2 };
    });
    // The fence along the brow on the left, and the grass along all of it
    const posts = [];
    for (let x = Math.round(3 * u); x < width * 0.3; x += Math.round(7 * u)) posts.push({ x, top: brow[x] - Math.round(5 * u) });
    const blades = [];
    for (let x = 1 + Math.floor(rand() * 3); x < width - 1; x += 2 + Math.floor(rand() * 4)) {
        blades.push({ x, height: 1 + Math.floor(rand() * 2.6 * u), lit: rand() < 0.35, phase: rand() * Math.PI * 2 });
    }

    return { width, height, u, front, horizon, moon, far, near, brow, river, riverDepth, road, roadAtY, items, windows, chimneys, lamps, stars, farLights, posts, blades };
}

/** Puts windows in a house's front, larger and fewer the nearer it is, and a door on the nearest row. */
function placeWindows(house, rand, nextId, windows) {
    const { x, wide, wall, base, s } = house;
    const top = base - wall + 1;
    const [w, h, gap] = s < 0.5 ? [1, 1, 2] : s < 0.75 ? [1, 1, 2] : s < 1 ? [1, 2, 3] : [2, 2, 4];
    const floors = [s < 0.5 ? base - Math.floor(wall / 2) : top + 1];
    if (wall >= h * 2 + 3 && s >= 0.5) floors.push(floors[0] + h + (s >= 1 ? 2 : 1));
    house.door = s >= 1 && wide >= 7 ? { x: x + 1 + Math.floor(rand() * (wide - 4)), w: 2, h: Math.min(3, wall - 1) } : null;
    for (const y of floors) {
        if (y + h - 1 > base) continue;
        for (let left = x + 1; left + w <= x + wide - 1; left += gap) {
            const onDoor = house.door && y + h > base - house.door.h && left + w > house.door.x && left < house.door.x + house.door.w;
            if (onDoor || rand() < 0.25) continue;
            windows.push({ house: house.id, x: left, y, w, h, near: s >= 0.75, id: nextId(), period: 5 + rand() * 14, phase: rand() * 20, chance: 0.45 + rand() * 0.35 });
        }
    }
}

/** A window is lit or dark for a while, then may change, each one on its own time. */
const isLit = (pane, seconds) => hash(pane.id, Math.floor((seconds + pane.phase) / pane.period), 7) < pane.chance;

/**
 * Paints what never moves into an ImageData, noting for every pixel what it belongs to and how
 * far off that is (its ground line; the open sky is farthest), for the moving parts to respect.
 */
function paintStill(scene) {
    const { width, height, u, front: FRONT, horizon, moon, far, near, brow, river, riverDepth, road, items, lamps, posts } = scene;
    const image = new ImageData(width, height);
    const owner = new Int32Array(width * height).fill(SKY);
    const depth = new Float32Array(width * height).fill(-2);
    const colors = new Map();
    const set = (x, y, color, d, who) => {
        x = Math.round(x);
        y = Math.round(y);
        if (x < 0 || y < 0 || x >= width || y >= height) return;
        if (!colors.has(color)) colors.set(color, rgb(color));
        const [r, g, b] = colors.get(color);
        const i = y * width + x;
        image.data.set([r, g, b, 255], i * 4);
        owner[i] = who;
        depth[i] = d;
    };

    // The sky: nothing at the top, so the page's own stars show, thickening to a glow at the horizon
    const skyBottom = horizon + 4;
    for (let y = 0; y < skyBottom; y++) {
        const fall = y / skyBottom;
        for (let x = 0; x < width; x++) {
            const dome = 1 - 0.5 * ((x - width / 2) / (width / 2)) ** 2;
            const pattern = threshold(x, y) * 0.55 + hash(x + 1, y + 1) * 0.45;
            if ((fall - 0.8) * 2.4 * dome > pattern) set(x, y, SKY_HORIZON, -2, SKY);
            else if ((fall - 0.55) * 1.7 * dome > pattern) set(x, y, SKY_GLOW, -2, SKY);
            else if (fall ** 1.6 * 0.95 * dome > pattern) set(x, y, SKY_DEEP, -2, SKY);
        }
    }
    // A full moon with its seas, and a thin halo
    for (let y = -moon.radius - 3; y <= moon.radius + 3; y++) {
        for (let x = -moon.radius - 3; x <= moon.radius + 3; x++) {
            const distance = Math.hypot(x, y);
            if (distance <= moon.radius) {
                const sea = Math.hypot(x + moon.radius * 0.3, y + moon.radius * 0.2) < moon.radius * 0.38 || Math.hypot(x - moon.radius * 0.35, y - moon.radius * 0.35) < moon.radius * 0.25;
                set(moon.x + x, moon.y + y, sea || (distance > moon.radius - 1.2 && x < -1) ? MOON_SHADE : MOON, -1, MOON_ID);
            } else if ((1 - (distance - moon.radius) / 3) * 0.45 > threshold(moon.x + x, moon.y + y)) {
                set(moon.x + x, moon.y + y, SKY_GLOW, -2, SKY);
            }
        }
    }

    // The far mountains, the near side of them, and the valley floor with its fields
    for (let x = 0; x < width; x++) {
        for (let y = far[x]; y < height; y++) set(x, y, y === far[x] && hash(x, 3) < 0.6 ? FAR_RIDGE_LIT : FAR_RIDGE, 0, RIDGE);
        for (let y = near[x]; y < height; y++) {
            if (y < horizon + 6) set(x, y, NEAR_RIDGE, 1, RIDGE);
            else {
                const field = hash(Math.floor(x / (6 * u)), Math.floor(y / (3 * u)), 5) < 0.3 && threshold(x, y) < 0.6;
                set(x, y, field ? FIELD : VALLEY, 1.5, RIDGE + 1);
            }
        }
    }

    // The river, with the moon's light lying on it beneath the moon
    for (let x = 0; x < width; x++) {
        const top = river[x];
        set(x, top - 1, BANK, top, RIVER);
        for (let y = top; y < top + riverDepth(x); y++) {
            const underMoon = Math.abs(x - moon.x) < 6 * u && threshold(x, y) < 0.5;
            set(x, y, underMoon ? WATER_LIT : WATER, top, RIVER);
        }
    }

    // The road down into the town, and the bridge where it crosses the river
    const paintRoad = (onHill) => {
        for (let t = 0; t <= 1; t += 0.002) {
            const { x: middle, y: fy, half } = road(t);
            const y = Math.round(fy);
            for (let x = Math.round(middle - half); x <= Math.round(middle + half); x++) {
                if (onHill !== (x >= 0 && x < width && y >= brow[x])) continue;
                const edge = Math.abs(x - middle) > half - 1 && half > 1.5;
                const cobble = t < 0.5 && threshold(x, y) < 0.15;
                set(x, y, edge ? ROAD_EDGE : cobble ? ROAD_LIT : ROAD, onHill ? FRONT : y, 5);
            }
            const overRiver = middle >= 0 && middle < width && y >= river[Math.round(middle)] - 1 && y <= river[Math.round(middle)] + riverDepth(Math.round(middle));
            if (!onHill && overRiver) {
                set(middle - half - 1, y, PARAPET, y, 5);
                set(middle + half + 1, y, PARAPET, y, 5);
            }
        }
    };
    paintRoad(false);

    for (const item of items) {
        if (item.kind === 'house') paintHouse(item, set);
        else if (item.kind === 'church') paintChurch(item, set);
        else if (!item.onHill) paintPost(item, set);
    }

    // The hill the town is seen from, the road coming over it, and the fence along its brow
    for (let x = 0; x < width; x++) {
        for (let y = brow[x]; y < height; y++) set(x, y, y === brow[x] ? RIM : GROUND, FRONT, 6);
    }
    paintRoad(true);
    lamps.filter((lamp) => lamp.onHill).forEach((lamp) => paintPost(lamp, set));
    posts.forEach((post, i) => {
        for (let y = post.top; y < scene.brow[post.x]; y++) set(post.x, y, y === post.top ? RIM : SHADOW, FRONT, 6);
        const next = posts[i + 1];
        if (!next) return;
        for (let x = post.x + 1; x < next.x; x++) {
            const along = (x - post.x) / (next.x - post.x);
            const top = lerp(post.top, next.top, along);
            set(x, top + 1, SHADOW, FRONT, 6);
            set(x, top + 3 * u, SHADOW, FRONT, 6);
        }
    });
    // A bush on the brow to the right
    const bushX = Math.round(width * 0.86);
    for (const [dx, dy, radius] of [[0, -3, 4], [-4, -1, 3], [4, -1, 3]]) {
        const r = radius * u;
        for (let y = -r; y <= r; y++) {
            for (let x = -r; x <= r; x++) {
                if (Math.hypot(x, y) > r) continue;
                const px = bushX + dx * u + x;
                const py = brow[Math.min(width - 1, Math.round(px))] + dy * u + y;
                set(px, py, x + y < -r * 0.9 ? RIM : SHADOW, FRONT, 6);
            }
        }
    }

    return { image, owner, depth };
}

function paintPost(lamp, set) {
    for (let y = lamp.base - lamp.post; y <= lamp.base; y++) set(lamp.x, y, POST, lamp.depth, lamp.id);
}

function paintHouse(house, set) {
    const { x, wide, wall, base, s, colors, roofHeight, roof, chimney, door, id } = house;
    const top = base - wall + 1;
    const right = x + wide - 1;
    for (let y = top; y <= base; y++) {
        for (let px = x; px <= right; px++) {
            const timber = s >= 1 && (px === x || (wall >= 8 && y === top + Math.floor(wall / 2)));
            set(px, y, px === right ? colors.wallLit : timber ? TIMBER : colors.wall, base, id);
        }
    }
    if (door) {
        for (let y = base - door.h + 1; y <= base; y++) for (let px = door.x; px < door.x + door.w; px++) set(px, y, TIMBER, base, id);
    }
    const overhang = s >= 0.75 ? 1 : 0;
    for (let k = 1; k <= roofHeight; k++) {
        const y = top - k;
        const slope = roof === 'hip' ? wide * 0.3 : wide / 2 + overhang;
        const inset = Math.round((k / roofHeight) * slope) - (roof === 'hip' ? 0 : 1);
        const left = x - overhang + Math.max(0, inset);
        const end = right + overhang - Math.max(0, inset);
        for (let px = left; px <= end; px++) {
            const shingle = s >= 0.75 && threshold(px, y) < 0.12;
            const color = px === end ? colors.roofLit : k === roofHeight && roof === 'hip' ? colors.roofLit : shingle ? colors.wall : colors.roof;
            set(px, y, color, base, id);
        }
    }
    if (chimney) {
        for (let y = chimney.top; y < top; y++) {
            for (let px = chimney.x; px < chimney.x + chimney.width; px++) {
                set(px, y, y === chimney.top ? TIMBER : px === chimney.x + chimney.width - 1 ? colors.wallLit : colors.wall, base, id);
            }
        }
    }
}

function paintChurch(church, set) {
    const { x, base, tower, nave, u, id } = church;
    const colors = Object.fromEntries(Object.keys(FAR_HOUSE).map((key) => [key, mix(FAR_HOUSE[key], NEAR_HOUSE[key], 0.6)]));
    // The nave, its roof, and its tall windows, lit for the night
    const naveX = x + tower;
    const naveWall = Math.round(7 * u);
    const naveTop = base - naveWall + 1;
    for (let y = naveTop; y <= base; y++) for (let px = naveX; px < naveX + nave; px++) set(px, y, px === naveX + nave - 1 ? colors.wallLit : colors.wall, base, id);
    const naveRoof = Math.round(5 * u);
    for (let k = 1; k <= naveRoof; k++) {
        const inset = Math.round((k / naveRoof) * 2 * u);
        for (let px = naveX + inset - 1; px <= naveX + nave - inset; px++) set(px, naveTop - k, px === naveX + nave - inset ? colors.roofLit : colors.roof, base, id);
    }
    for (let i = 1; i <= 3; i++) {
        const wx = naveX + Math.round((i * nave) / 4);
        for (let y = naveTop + 1; y <= naveTop + Math.round(4 * u); y++) set(wx, y, y === naveTop + 1 ? GOLD_DIM : GOLD, base, id);
    }
    // The tower: a belfry with its bell, the clock under it, and the spire
    const towerTop = base - Math.round(21 * u);
    for (let y = towerTop; y <= base; y++) for (let px = x; px < x + tower; px++) set(px, y, px === x + tower - 1 ? colors.wallLit : colors.wall, base, id);
    const middle = x + Math.floor((tower - 1) / 2);
    for (let y = towerTop + 2; y < towerTop + 2 + Math.round(3 * u); y++) {
        set(middle, y, y === towerTop + 3 ? GOLD_DIM : SHADOW, base, id);
        set(middle + 1, y, SHADOW, base, id);
    }
    const clockY = towerTop + Math.round(7 * u);
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) set(middle + 0.5 + dx, clockY + dy, GOLD_DIM, base, id);
    set(middle + 0.5, clockY, FLAME, base, id);
    const spire = Math.round(9 * u);
    for (let k = 1; k <= spire; k++) {
        const half = (tower / 2) * (1 - k / spire);
        for (let px = Math.round(x + tower / 2 - half - 0.5); px <= Math.round(x + tower / 2 + half - 0.5); px++) {
            set(px, towerTop - k, px >= x + tower / 2 ? colors.roofLit : colors.roof, base, id);
        }
    }
    set(x + tower / 2 - 0.5, towerTop - spire - 1, GOLD_DIM, base, id);
}

/**
 * Turns the banner in `pre` (already made interactive: `banner` is what makeAsciiInteractive
 * returned, or nothing under reduced motion) into the town on five quick clicks, until `signal`
 * aborts. Tells the banner's .ascii-art 'village' when the town is up.
 */
export function initNightVillage(pre, banner, signal) {
    const art = pre.closest('.ascii-art');
    const lines = artRows(pre.textContent);
    const columns = Math.max(...lines.map((line) => line.length));
    const rows = lines.length;
    const canvas = document.createElement('canvas');
    canvas.className = 'night-village';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.hidden = true;
    pre.after(canvas);
    const ctx = canvas.getContext('2d');
    const town = document.createElement('canvas'); // the town at its own size, before it is scaled up
    const townCtx = town.getContext('2d', { willReadFrequently: true }); // the blocks read it back
    const mask = document.createElement('canvas'); // where the town thins out into the page

    let scene = null;
    let still = null;
    let box = { width: 0, height: 0 }; // the banner's size in px, which the canvas covers
    let offset = { x: 0, y: 0 }; // where the scaled-up town sits in it
    let phase = 'letters'; // → breaking → sharpening → town → blurring → gathering → letters
    let phaseStart = 0;
    let origin = { x: 0, y: 0 }; // where the wave starts, in px relative to the banner
    let seconds = 0;
    let falling = [];
    let nextFall = random(2, 5);
    let frameId = null;
    let lastFrame = 0;
    let lastDraw = 0;
    let stayLeft = 0;
    let stayTimer = null;
    let inView = false;
    const presses = [];

    /** Sizes the canvas to the banner, and lays the town out again if its size has changed. */
    const fit = () => {
        const width = pre.offsetWidth;
        const height = pre.offsetHeight;
        if (!width || !height) return false;
        box = { width, height };
        canvas.width = width;
        canvas.height = height;
        canvas.style.left = `${pre.offsetLeft}px`;
        canvas.style.top = `${pre.offsetTop}px`;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.imageSmoothingEnabled = false;
        const w = Math.floor(width / SCALE);
        const h = Math.floor(height / SCALE);
        offset = { x: Math.floor((width - w * SCALE) / 2), y: Math.floor((height - h * SCALE) / 2) };
        if (scene?.width === w && scene.height === h) return true;
        scene = layOut(w, h);
        still = paintStill(scene);
        for (const layer of [town, mask]) {
            layer.width = w;
            layer.height = h;
        }
        // Thins out at the sides and the foot, as the night watch's ground does
        const maskCtx = mask.getContext('2d');
        maskCtx.fillStyle = '#000';
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const fade = Math.max((6 - x) / 6, (x - (w - 7)) / 6, (y - (h - 5)) / 5);
                if (fade <= threshold(x, y)) maskCtx.fillRect(x, y, 1, 1);
            }
        }
        return true;
    };

    // --- The town, a frame of it at a time ---

    const dot = (x, y, color) => {
        townCtx.fillStyle = color;
        townCtx.fillRect(Math.round(x), Math.round(y), 1, 1);
    };
    const at = (x, y) => (x < 0 || y < 0 || x >= scene.width || y >= scene.height ? -1 : Math.round(y) * scene.width + Math.round(x));
    /** Draws only on the pixels that belong to `who`. */
    const dotOn = (x, y, color, who) => {
        const i = at(x, y);
        if (i >= 0 && still.owner[i] === who) dot(x, y, color);
    };
    /** Draws only where nothing nearer than `depth` stands. */
    const dotBehind = (x, y, color, depth) => {
        const i = at(x, y);
        if (i >= 0 && still.depth[i] <= depth) dot(x, y, color);
    };

    /** 1 while a lamp's flame flares up, 0 otherwise. */
    const flare = (lamp) => (Math.sin(seconds * 9 + lamp.phase) + Math.sin(seconds * 5.3 + lamp.phase * 2) > 1.1 ? 1 : 0);

    const paintTown = () => {
        townCtx.globalCompositeOperation = 'source-over';
        townCtx.putImageData(still.image, 0, 0);
        const { width, moon, river, riverDepth, u } = scene;

        for (const star of scene.stars) {
            const shine = Math.sin(seconds * star.pace + star.phase);
            if (shine < -0.55) continue; // blinked out
            dotOn(star.x, star.y, star.color, SKY);
            if (star.big && shine > 0.2) for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) dotOn(star.x + x, star.y + y, STAR_COLORS[3], SKY);
        }
        for (const star of falling) {
            const speed = Math.hypot(star.vx, star.vy);
            const tail = Math.round(10 * Math.min(1, (star.life - star.age) / 0.35, star.age / 0.12));
            for (let i = tail; i >= 0; i--) {
                const x = star.x - (star.vx / speed) * i;
                const y = star.y - (star.vy / speed) * i;
                if (i > 5 && threshold(Math.round(x), Math.round(y)) < 0.5) continue;
                dotOn(x, y, i === 0 ? STAR_COLORS[0] : i < 3 ? STAR_COLORS[1] : i < 6 ? STAR_COLORS[2] : STAR_COLORS[3], SKY);
            }
        }
        for (const light of scene.farLights) {
            if (Math.sin(seconds * light.pace + light.phase) > -0.3) dotBehind(light.x, light.y, GOLD_DIM, 1.5);
        }
        // The moon's light breaking up on the water
        const moment = Math.floor(seconds * 4);
        for (let x = Math.round(moon.x - 7 * u); x <= moon.x + 7 * u; x++) {
            if (x < 0 || x >= width) continue;
            const spread = 1 - Math.abs(x - moon.x) / (7 * u);
            for (let y = river[x]; y < river[x] + riverDepth(x); y++) {
                if (hash(x, y, moment) < 0.45 * spread) dotOn(x, y, hash(y, x, moment) < 0.4 ? MOON : MOON_SHADE, RIVER);
            }
        }

        for (const pane of scene.windows) {
            if (!isLit(pane, seconds)) continue;
            for (let y = pane.y; y < pane.y + pane.h; y++) {
                for (let x = pane.x; x < pane.x + pane.w; x++) dotOn(x, y, pane.near && y === pane.y ? GOLD_DIM : GOLD, pane.house);
            }
            if (pane.near) for (let x = pane.x; x < pane.x + pane.w; x++) dotOn(x, pane.y + pane.h, SPILL, pane.house);
        }

        for (const lamp of scene.lamps) {
            const flicker = flare(lamp);
            const head = { x: lamp.x, y: lamp.base - lamp.post - 1 };
            const reach = lamp.reach + flicker * 0.8;
            for (let dy = -Math.ceil(reach); dy <= reach; dy++) {
                for (let dx = -Math.ceil(reach); dx <= reach; dx++) {
                    const ring = LAMPLIGHT.find(([share]) => Math.hypot(dx, dy) <= share * reach);
                    if (ring) dotBehind(head.x + dx, head.y + dy, ring[1], lamp.depth);
                }
            }
            dotBehind(head.x, head.y, flicker ? FLAME : GOLD, lamp.depth);
        }

        // Smoke from the chimneys: puffs that grow, thin out and drift away from the moon
        for (const chimney of scene.chimneys) {
            for (let k = 0; k < 4; k++) {
                const age = (seconds * chimney.speed + chimney.phase + k / 4) % 1;
                const rise = age * 12 * chimney.s;
                const x = chimney.x - age * 6 * chimney.s + Math.sin(seconds * 1.3 + k * 2) * 0.6 * age;
                const y = chimney.top - rise;
                const radius = 0.4 + age * 1.6 * chimney.s;
                for (let dy = -Math.ceil(radius); dy <= radius; dy++) {
                    for (let dx = -Math.ceil(radius); dx <= radius; dx++) {
                        if (Math.hypot(dx, dy) > radius) continue;
                        const px = Math.round(x + dx);
                        const py = Math.round(y + dy);
                        if ((1 - age) * 0.75 > threshold(px, py)) dotBehind(px, py, SMOKE, chimney.depth);
                    }
                }
            }
        }

        for (const blade of scene.blades) {
            const top = scene.brow[blade.x];
            const bend = Math.round(Math.sin(seconds * 1.1 + blade.phase) * 0.6);
            for (let up = 1; up <= blade.height; up++) dot(blade.x + (up === blade.height ? bend : 0), top - up, blade.lit && up === blade.height ? RIM : GROUND);
        }

        townCtx.globalCompositeOperation = 'destination-in';
        townCtx.drawImage(mask, 0, 0);
        townCtx.globalCompositeOperation = 'source-over';
    };

    /** Moves the town on by `step` seconds: its clock, and the stars that fall. */
    const advance = (step) => {
        seconds += step;
        nextFall -= step;
        if (nextFall <= 0) {
            const speed = random(45, 70);
            const slant = random(0.4, 0.7);
            falling.push({ x: random(scene.width * 0.1, scene.width * 0.7), y: random(1, scene.horizon * 0.4), vx: Math.cos(slant) * speed, vy: Math.sin(slant) * speed, age: 0, life: random(0.7, 1.2) });
            nextFall = random(4, 9);
        }
        for (const star of falling) {
            star.x += star.vx * step;
            star.y += star.vy * step;
            star.age += step;
        }
        falling = falling.filter((star) => star.age < star.life && star.y < scene.horizon);
    };

    // --- The change between letters and town ---

    const showTown = () => {
        ctx.clearRect(0, 0, box.width, box.height);
        ctx.drawImage(town, offset.x, offset.y, scene.width * SCALE, scene.height * SCALE);
    };

    /**
     * Shows the town as `gridColumns` x `gridRows` blocks, each the average of the town's pixels
     * under it, leaving out the blocks for which `shows(x, y)` (the block's centre) is false.
     */
    const showBlocks = (gridColumns, gridRows, shows = () => true) => {
        const { data } = townCtx.getImageData(0, 0, scene.width, scene.height);
        ctx.clearRect(0, 0, box.width, box.height);
        const pixelsIn = (from, to, edge, count) => {
            // The town's pixels whose middles fall between `from` and `to` (px), or the nearest one
            let first = Math.ceil((from - edge) / SCALE - 0.5);
            let last = Math.ceil((to - edge) / SCALE - 0.5) - 1;
            if (first > last) first = last = Math.round(((from + to) / 2 - edge) / SCALE - 0.5);
            return [Math.max(0, first), Math.min(count - 1, last)];
        };
        for (let row = 0; row < gridRows; row++) {
            const top = (row * box.height) / gridRows;
            const bottom = ((row + 1) * box.height) / gridRows;
            const [y0, y1] = pixelsIn(top, bottom, offset.y, scene.height);
            for (let column = 0; column < gridColumns; column++) {
                const left = (column * box.width) / gridColumns;
                const right = ((column + 1) * box.width) / gridColumns;
                if (!shows((left + right) / 2, (top + bottom) / 2)) continue;
                const [x0, x1] = pixelsIn(left, right, offset.x, scene.width);
                let [r, g, b, a, n] = [0, 0, 0, 0, 0];
                for (let y = y0; y <= y1; y++) {
                    for (let x = x0; x <= x1; x++) {
                        const i = (y * scene.width + x) * 4;
                        const alpha = data[i + 3];
                        r += data[i] * alpha;
                        g += data[i + 1] * alpha;
                        b += data[i + 2] * alpha;
                        a += alpha;
                        n++;
                    }
                }
                if (!a) continue;
                ctx.fillStyle = `rgba(${Math.round(r / a)}, ${Math.round(g / a)}, ${Math.round(b / a)}, ${(a / n / 255).toFixed(3)})`;
                ctx.fillRect(Math.round(left), Math.round(top), Math.round(right) - Math.round(left), Math.round(bottom) - Math.round(top));
            }
        }
    };

    /** How far the wave has come at `now`, in px from its origin; it moves in whole steps. */
    const waveRadius = (now) => {
        const reach = Math.max(...[[0, 0], [box.width, 0], [0, box.height], [box.width, box.height]].map(([x, y]) => Math.hypot(x - origin.x, y - origin.y)));
        const progress = Math.min(1, (Math.floor((now - phaseStart) / STEP_MS) * STEP_MS) / WAVE_MS);
        return { radius: -BAND / 2 + (reach + BAND * 1.5) * progress, done: progress >= 1 };
    };
    const randomGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
    // Where the wave has passed, a cell is the town's (a space in the letters); in its band, scrambled
    const breaking = (x, y, now) => {
        const distance = Math.hypot(x - origin.x, y - origin.y);
        const { radius } = waveRadius(now);
        if (distance < radius - BAND / 2) return ' ';
        if (distance < radius + BAND / 2) return randomGlyph();
        return undefined;
    };
    // On the way back the letters return where the wave has passed
    const gathering = (x, y, now) => {
        const distance = Math.hypot(x - origin.x, y - origin.y);
        const { radius } = waveRadius(now);
        if (distance < radius - BAND / 2) return undefined;
        if (distance < radius + BAND / 2) return randomGlyph();
        return ' ';
    };

    const enter = (next, now) => {
        phase = next;
        phaseStart = now;
    };

    /** The town is up: say so, and start counting down to the letters' return. */
    const arrive = () => {
        art.setAttribute('role', 'img');
        art.setAttribute('aria-label', LABEL);
        canvas.style.pointerEvents = 'auto'; // clicks on the town do nothing, rather than reach the hidden letters
        stayLeft = STAY_MS;
        clearInterval(stayTimer);
        stayTimer = setInterval(() => {
            if (!inView || document.hidden) return; // nobody is looking, so it waits for them
            stayLeft -= 250;
            if (stayLeft <= 0) leave(performance.now());
        }, 250);
        art.dispatchEvent(new CustomEvent('village'));
    };

    const leave = (now) => {
        clearInterval(stayTimer);
        stayTimer = null;
        canvas.style.pointerEvents = '';
        art.removeAttribute('role');
        art.removeAttribute('aria-label');
        if (still && banner && !reducedMotionQuery.matches) {
            enter('blurring', now);
            run();
        } else {
            done();
        }
    };

    /** Back to letters, with nothing of the town left over. */
    const done = () => {
        cancelAnimationFrame(frameId);
        frameId = null;
        phase = 'letters';
        canvas.hidden = true;
        pre.style.visibility = '';
        banner?.cover(null);
    };

    const call = (x, y) => {
        if (phase !== 'letters' || !fit()) return;
        origin = { x, y };
        canvas.hidden = false;
        paintTown();
        if (!banner || reducedMotionQuery.matches) {
            // No wave and no sharpening: a cut to the town, which stands still
            pre.style.visibility = 'hidden';
            showTown();
            phase = 'town';
            arrive();
            return;
        }
        enter('breaking', performance.now());
        banner.cover(breaking);
        run();
    };

    const frame = (time) => {
        frameId = requestAnimationFrame(frame);
        const changing = phase !== 'town';
        // While it changes, it keeps time with the banner's steps; afterwards, with the town's own pace
        if (time - lastFrame < (changing ? STEP_MS : 1000 / FPS) - 1) return;
        const step = Math.min((time - lastDraw) / 1000, 0.2); // after a pause, it picks up where it left off
        lastFrame = time;
        lastDraw = time;
        if (!inView && !changing) return;
        advance(step);
        paintTown();
        const now = performance.now();
        const since = now - phaseStart;

        if (phase === 'breaking') {
            const { radius, done: crossed } = waveRadius(now);
            showBlocks(columns, rows, (x, y) => Math.hypot(x - origin.x, y - origin.y) < radius - BAND / 2);
            if (crossed) {
                pre.style.visibility = 'hidden'; // still there, holding its place
                banner.pause();
                enter('sharpening', now);
            }
        } else if (phase === 'sharpening') {
            if (since < SHARPEN_MS) showBlocks(columns, rows);
            else if (since < SHARPEN_MS * 2) showBlocks(columns * 2, rows * 2);
            else {
                phase = 'town';
                showTown();
                arrive();
            }
        } else if (phase === 'town') {
            showTown();
        } else if (phase === 'blurring') {
            if (since < SHARPEN_MS) showBlocks(columns * 2, rows * 2);
            else if (since < SHARPEN_MS * 2) showBlocks(columns, rows);
            else {
                origin = { x: box.width / 2, y: box.height / 2 };
                enter('gathering', now);
                pre.style.visibility = '';
                banner.cover(gathering); // draws at once: all spaces, behind the blocks
                showBlocks(columns, rows);
            }
        } else if (phase === 'gathering') {
            const { radius, done: crossed } = waveRadius(now);
            showBlocks(columns, rows, (x, y) => Math.hypot(x - origin.x, y - origin.y) >= radius + BAND / 2);
            if (crossed) done();
        }
    };

    const run = () => {
        if (frameId === null) {
            lastDraw = performance.now();
            frameId = requestAnimationFrame(frame);
        }
    };

    // Five quick presses call the town up, from where the last one landed
    art.addEventListener(
        'pointerdown',
        (event) => {
            if (event.button !== 0 || phase !== 'letters') return;
            const now = performance.now();
            if (presses.length && now - presses.at(-1) > CLICK_GAP_MS) presses.length = 0;
            presses.push(now);
            if (presses.length < CLICKS) return;
            presses.length = 0;
            const bounds = pre.getBoundingClientRect();
            call(event.clientX - bounds.left, event.clientY - bounds.top);
        },
        { signal },
    );
    watchInView(art, signal, (visible) => (inView = visible));
    const sizeObserver = new ResizeObserver(() => {
        if (phase === 'letters' || !fit()) return;
        paintTown();
        if (phase === 'town') showTown();
    });
    sizeObserver.observe(pre);
    signal.addEventListener('abort', () => {
        cancelAnimationFrame(frameId);
        clearInterval(stayTimer);
        sizeObserver.disconnect();
        canvas.remove();
        pre.style.visibility = '';
        art.removeAttribute('role');
        art.removeAttribute('aria-label');
    });
}
