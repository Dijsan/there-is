// The world the journey walks through (js/pages/journey.js): the hill where someone sits under a
// tree counting the stars that fall, the road down past the fields and over the river, the sleeping
// town from the banner, and the lookout on the hill beyond it, with mist lying in the low land between. Everything is flat colour from the
// night scenes' palette (js/night-watch.js, js/night-village.js), and each face takes its dark or
// its moonlit colour by which way it faces, as their pixels do. The page draws it small and snaps
// what it draws to the same palette, so the 3D world is pixel art too.

import { hash, random, seeded } from './utils.js';


const SEED = 20261023; // the world is laid out the same on every visit

// The night scenes' colours, under the names they have there
const SKY_DEEP = '#16284a';
const SKY_GLOW = '#24406e';
const SKY_HORIZON = '#35598f';
const STAR_COLORS = ['#ffffff', '#e6f2ff', '#a5d8ff', '#58a6ff'];
const MOON = '#e6f2ff';
const MOON_SHADE = '#a5d8ff';
const FAR_HILLS = '#131d31';
const NEAR_HILLS = '#0d1524';
const FAR_RIDGE = '#1a2944';
const FAR_RIDGE_LIT = '#2b4268';
const VALLEY = '#0e1626';
const FIELD = '#132038';
const WATER = '#1c3558';
const WATER_LIT = '#35598f';
const BANK = '#0a1120';
const ROAD = '#26324d';
const ROAD_EDGE = '#182235';
const PARAPET = '#3a5482';
const POST = '#0a0f1a';
const GROUND = '#070b12';
const SHADOW = '#04060a';
const RIM = '#1c3558';
const RIM_BRIGHT = '#5b8fd0';
const SMOKE = '#566e92';
const MIST = '#6f87ab'; // the ground mist, moonlight caught in it
const GOLD = '#ffe45c';
const GOLD_DIM = '#b8962e';
const SPILL = '#8a6a22'; // a lit window's light on the wall under it
const WINDOW_DARK = '#0b1220';
const TIMBER = '#0c1220';
const FAR_HOUSE = { wall: '#26395c', wallLit: '#30486f', roof: '#1a2a47', roofLit: '#3b5a8a' };
const NEAR_HOUSE = { wall: '#1e2a42', wallLit: '#3a5482', roof: '#121a2b', roofLit: RIM_BRIGHT };
// A lantern's light on the ground: rings of warm light, fainter outwards, as old sprites drew a
// glow. [outer radius as a share of the lantern's reach, opacity], innermost first.
const LAMPLIGHT = '#ffd666';
const LAMPLIGHT_RINGS = [
    [0.4, 0.34],
    [0.7, 0.18],
    [1, 0.08],
];

// The page draws the world this many times finer than its pixels in each direction and averages each
// block into one pixel before the palette (js/pages/journey.js), so far-off things a pixel thin settle
// into a steady in-between colour instead of flickering on and off as the eye moves. Whatever is
// drawn a pixel wide on purpose (stars, specks, falling stars) is drawn this much wider to match.
export const DETAIL = 2;

/** Every colour the world is drawn in. What the page draws is snapped to these (js/pages/journey.js). */
export const PALETTE = [
    SKY_DEEP, SKY_GLOW, SKY_HORIZON, ...STAR_COLORS, MOON_SHADE, FAR_HILLS, NEAR_HILLS, FAR_RIDGE,
    FAR_RIDGE_LIT, VALLEY, FIELD, WATER, WATER_LIT, BANK, ROAD, ROAD_EDGE, PARAPET, POST, GROUND, SHADOW,
    RIM_BRIGHT, SMOKE, MIST, GOLD, GOLD_DIM, SPILL, WINDOW_DARK, TIMBER, FAR_HOUSE.wall, FAR_HOUSE.wallLit,
    FAR_HOUSE.roof, FAR_HOUSE.roofLit, NEAR_HOUSE.wall, NEAR_HOUSE.wallLit, NEAR_HOUSE.roof,
];

// Where the moon is: ahead and a little to the left of the road, a third of the way up the sky.
const MOON_AT = [-0.3, 0.43, -0.86];
export const MOON_DIRECTION = MOON_AT.map((value) => value / Math.hypot(...MOON_AT));

// --- The lie of the land ---
// The walk goes towards -z. The road and the ground under it are given as [z, value] from the hill
// behind the start to beyond the lookout, and eased from one to the next.

// It runs straight over the bridge (-71 to -88), which is straight itself.
const ROAD_X = [[60, 0], [8, 0], [-15, -3], [-35, 2], [-55, 5], [-71, 4], [-88, 4], [-100, 0], [-156, 0], [-175, -5], [-195, -3], [-212, -2], [-300, 0]];
// Down from the hill, level through the valley, the river and the town, and up to the lookout
const ROAD_Y = [[60, 5], [8, 7.5], [0, 7.2], [-12, 5.5], [-30, 2.5], [-50, 0.8], [-65, 0.3], [-156, 0.3], [-170, 2], [-188, 6.5], [-200, 9], [-212, 9.5], [-240, 8], [-320, 4]];

export const START_Z = 4; // where the walk starts, beside the tree
export const LOOKOUT_Z = -204; // where it ends
export const BELL_TOWER = { x: -13.8, z: -123, clock: 8.6 }; // where the church's tower stands, and its clock's height
const RIVER_Z = -80;
const RIVER_BED = -1.6;
const WATER_Y = -0.6;
const TOWN = { from: -98, to: -154 }; // the length of road the houses line
// The two windows that change (see `changing`): where along the road each is wanted, and how far
// short of it the eye is when it changes. The first goes dark just before the eyes turn to the
// bell tower, on the side they turn to; the second lights up ahead as they come back to the road.
const WINDOW_MOMENTS = { dark: { at: -106, within: 8 }, lit: { at: -140, within: 12 } };
// The ground mist: flat sheets at these heights, so it lies in the low land and the hills rise out of
// it. The highest is below the eyes everywhere, and comes to the waist on the bridge.
const MIST_LAYERS = [0.2, 0.7, 1.2];
// How much of it there is along the road, as [z, share]: none on the hill at the start, the fields and
// the river full of it, thin wisps in the town, and none again up at the lookout. The river holds its
// own (mistDensity).
const MIST_ALONG = [[-22, 0], [-40, 0.75], [-94, 0.75], [-104, 0.3], [-150, 0.3], [-166, 0]];
const MIST_OPACITY = 0.5; // per sheet, where it is thickest
const MIST_WIND = 0.3; // how fast it drifts across the road, as the motes do

const smoothstep = (from, to, x) => {
    const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
    return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

/** A line through `knots` ([z, value], z falling), eased from each to the next so it never overshoots. */
function through(knots) {
    return (z) => {
        if (z >= knots[0][0]) return knots[0][1];
        for (let i = 1; i < knots.length; i++) {
            if (z < knots[i][0]) continue;
            const [z0, v0] = knots[i - 1];
            const [z1, v1] = knots[i];
            return mix(v0, v1, smoothstep(z0, z1, z));
        }
        return knots.at(-1)[1];
    };
}

/** The middle of the road at `z`, across. */
export const roadX = through(ROAD_X);
/** The height of the road at `z`. */
export const roadY = through(ROAD_Y);
const riverZ = (x) => RIVER_Z + 5 * Math.sin(x * 0.045);

/** Smooth noise in 0–1, the same for the same place on every visit. */
function noise(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = smoothstep(0, 1, x - xi);
    const v = smoothstep(0, 1, y - yi);
    const a = hash(xi, yi, SEED);
    const b = hash(xi + 1, yi, SEED);
    const c = hash(xi, yi + 1, SEED);
    const d = hash(xi + 1, yi + 1, SEED);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** The height of the ground anywhere. */
function groundY(x, z) {
    const off = Math.abs(x - roadX(z)); // how far it is from the road
    // Away from the road the land rolls up into hills, higher the further off they are...
    const hills = noise(x * 0.03, z * 0.03) * 0.65 + noise(x * 0.09, z * 0.09) * 0.35;
    let rise = smoothstep(4, 40, off) * (1.5 + hills * (5 + off * 0.1));
    // ...but the town sits on level ground, and the hill at the start and the lookout at the end
    // stay open to the sky.
    const town = smoothstep(TOWN.from + 10, TOWN.from, z) * smoothstep(TOWN.to - 10, TOWN.to, z);
    rise *= 1 - town * (1 - smoothstep(24, 40, off));
    const open = Math.max(1 - smoothstep(14, -24, z), smoothstep(-185, -205, z));
    rise *= 1 - open * (1 - smoothstep(30, 70, off));
    const y = roadY(z) + rise;
    // The river cuts its bed across everything
    return Math.min(y, mix(RIVER_BED, y, smoothstep(3, 7, Math.abs(z - riverZ(x)))));
}

// --- Shapes ---

const facing = (normal) =>
    normal.x * MOON_DIRECTION[0] + normal.y * MOON_DIRECTION[1] + normal.z * MOON_DIRECTION[2];

/** Paints a face `dark`, `lit` or `bright` by how squarely it looks at the moon. */
const moonlit = (dark, lit, bright = lit) => (normal) => {
    const toMoon = facing(normal);
    return toMoon > 0.7 ? bright : toMoon > 0.25 ? lit : dark;
};
const flat = (color) => () => color;

/**
 * Collects shapes into one mesh, each face painted one colour by `paint(normal, centre)`, so that the
 * whole world is a handful of draws rather than hundreds. `alpha` collects see-through faces instead.
 */
function collector(THREE, alpha = false) {
    const positions = [];
    const colors = [];
    const known = new Map();
    const rgb = (hex) => {
        if (!known.has(hex)) known.set(hex, new THREE.Color(hex));
        return known.get(hex);
    };
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const side = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const centre = new THREE.Vector3();

    const face = (p0, p1, p2, paint, opacity = 1) => {
        normal.subVectors(p1, p0).cross(side.subVectors(p2, p0)).normalize();
        centre.copy(p0).add(p1).add(p2).divideScalar(3);
        const color = rgb(paint(normal, centre));
        for (const p of [p0, p1, p2]) {
            positions.push(p.x, p.y, p.z);
            colors.push(color.r, color.g, color.b);
            if (alpha) colors.push(opacity);
        }
    };

    return {
        face,
        /** A four-cornered face, its corners going round anticlockwise as seen from the front. */
        quad(p0, p1, p2, p3, paint) {
            face(p0, p1, p2, paint);
            face(p0, p2, p3, paint);
        },
        /** Adds `geometry`, moved by `matrix`; it is used up. */
        add(geometry, matrix, paint, opacity) {
            const flatGeometry = geometry.index ? geometry.toNonIndexed() : geometry;
            if (matrix) flatGeometry.applyMatrix4(matrix);
            const position = flatGeometry.attributes.position;
            for (let i = 0; i < position.count; i += 3) {
                a.fromBufferAttribute(position, i);
                b.fromBufferAttribute(position, i + 1);
                c.fromBufferAttribute(position, i + 2);
                face(a, b, c, paint, opacity);
            }
            flatGeometry.dispose();
            geometry.dispose();
        },
        /** How many corners have been collected so far, to find a shape's own again later. */
        count: () => positions.length / 3,
        mesh(material) {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, alpha ? 4 : 3));
            return new THREE.Mesh(geometry, material);
        },
    };
}

/**
 * A roof: a triangle `width` wide and `height` high, run `depth` along z; its foot at y = 0. It is
 * closed underneath, so the eaves that overhang the walls are solid when looked up at.
 */
function prism(THREE, width, height, depth) {
    const w = width / 2;
    const d = depth / 2;
    // prettier-ignore
    const corners = [
        [-w, 0, d], [w, 0, d], [0, height, d], // the gable at the front
        [-w, 0, -d], [0, height, -d], [w, 0, -d], // the gable at the back
        [-w, 0, d], [0, height, d], [0, height, -d], [-w, 0, d], [0, height, -d], [-w, 0, -d], // the left slope
        [w, 0, d], [w, 0, -d], [0, height, -d], [w, 0, d], [0, height, -d], [0, height, d], // the right slope
        [-w, 0, d], [-w, 0, -d], [w, 0, -d], [-w, 0, d], [w, 0, -d], [w, 0, d], // the underside
    ];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
    return geometry;
}

/**
 * Builds the world with the module `THREE`. Returns its `scene`; `update(seconds, step, camera)`, to
 * call before each picture with the time on the ride and since the last picture; `resize(height)`,
 * with the height in fine pixels it is drawn at (DETAIL); `watchStar(camera)`, for the star whoever
 * sits under the tree watches fall; `shower(on)`, for
 * the stars that fall at the lookout; `freeze()`, which lays a few falling stars still across the
 * sky for visitors who prefer less motion; and `dispose()`.
 */
export function buildWorld(THREE) {
    // The colours are given and drawn as they are, with no conversion between colour spaces, so that
    // what is drawn can be matched against the palette.
    THREE.ColorManagement.enabled = false;
    const rand = seeded(SEED);
    const at = (x, y, z, turn = 0) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
    const v = (x, y, z) => new THREE.Vector3(x, y, z);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(FAR_HILLS, 70, 300); // the far land fades into the far hills, in dithered steps
    const solid = collector(THREE);
    const light = collector(THREE, true); // lanterns' light on the ground
    const smokeFrom = []; // chimney tops
    const pools = []; // each lantern's light on the ground, as [first, last + 1] corner of the lights' mesh
    const lamps = []; // each lantern's light as [x, z, reach], which warms the mist round it
    const glasses = []; // each lantern's glass, as [middle, size], which the moths go round
    const windows = []; // the town's windows, laid in once the two that change have been picked

    // --- The land ---

    const SIZE = 640;
    const CELLS = 160;
    const centreZ = -100;
    const heights = [];
    for (let row = 0; row <= CELLS; row++) {
        for (let col = 0; col <= CELLS; col++) {
            const x = -SIZE / 2 + (col / CELLS) * SIZE;
            const z = centreZ - SIZE / 2 + (row / CELLS) * SIZE;
            heights.push(v(x, groundY(x, z), z));
        }
    }
    const paintGround = (normal, centre) => {
        if (centre.y < WATER_Y + 0.4 && Math.abs(centre.z - riverZ(centre.x)) < 9) return BANK;
        const toMoon = facing(normal);
        if (toMoon > 0.75) return FAR_RIDGE_LIT;
        if (toMoon > 0.55) return FAR_RIDGE;
        if (toMoon < 0.3) return NEAR_HILLS;
        // The valley floor is ploughed into strips
        const off = Math.abs(centre.x - roadX(centre.z));
        const inValley = centre.z < -30 && centre.z > -95 && off > 4 && off < 45;
        return inValley && Math.floor((centre.x + centre.z * 0.3) / 6) % 2 ? VALLEY : FIELD;
    };
    for (let row = 0; row < CELLS; row++) {
        for (let col = 0; col < CELLS; col++) {
            const p00 = heights[row * (CELLS + 1) + col];
            const p10 = heights[row * (CELLS + 1) + col + 1];
            const p01 = heights[(row + 1) * (CELLS + 1) + col];
            const p11 = heights[(row + 1) * (CELLS + 1) + col + 1];
            // The diagonal alternates, so the facets don't all lean one way
            if ((row + col) % 2) {
                solid.face(p00, p01, p11, paintGround);
                solid.face(p00, p11, p10, paintGround);
            } else {
                solid.face(p00, p01, p10, paintGround);
                solid.face(p10, p01, p11, paintGround);
            }
        }
    }

    /**
     * The height of the land as it is drawn at (x, z): on the grid's flat facets, not on `groundY`'s
     * curve. Where the road bends up out of a dip, a facet runs straight across the bend and stands
     * above the curve, so the road is laid on this to keep the ground from showing through it.
     */
    const landY = (x, z) => {
        const step = SIZE / CELLS;
        const col = Math.min(CELLS - 1, Math.max(0, Math.floor((x + SIZE / 2) / step)));
        const row = Math.min(CELLS - 1, Math.max(0, Math.floor((z - (centreZ - SIZE / 2)) / step)));
        const u = (x - heights[row * (CELLS + 1) + col].x) / step;
        const w = (z - heights[row * (CELLS + 1) + col].z) / step;
        const y00 = heights[row * (CELLS + 1) + col].y;
        const y10 = heights[row * (CELLS + 1) + col + 1].y;
        const y01 = heights[(row + 1) * (CELLS + 1) + col].y;
        const y11 = heights[(row + 1) * (CELLS + 1) + col + 1].y;
        // The same diagonal as the facets below
        if ((row + col) % 2) return u < w ? y00 + (y11 - y01) * u + (y01 - y00) * w : y00 + (y10 - y00) * u + (y11 - y10) * w;
        return u + w < 1 ? y00 + (y10 - y00) * u + (y01 - y00) * w : y11 + (y01 - y11) * (1 - u) + (y10 - y11) * (1 - w);
    };

    // The river: a ribbon of water along its bed
    for (let x = -SIZE / 2; x < SIZE / 2; x += 4) {
        const near = [v(x, WATER_Y, riverZ(x) + 4.5), v(x + 4, WATER_Y, riverZ(x + 4) + 4.5)];
        const far = [v(x, WATER_Y, riverZ(x) - 4.5), v(x + 4, WATER_Y, riverZ(x + 4) - 4.5)];
        solid.quad(near[0], near[1], far[1], far[0], flat(WATER));
    }

    // --- The road: a dark middle between darker edges, laid on the ground ---

    const ROAD_HALF = 1.3;
    const EDGE = 0.3;
    const ROAD_LIFT = 0.06;
    /**
     * The top of the road at (x, z): lying on the land as drawn, so it neither sinks into it where the
     * road climbs out of a dip nor floats over it on a crest; over the river, where the land falls away
     * into its bed, it keeps its own height and the bridge carries it.
     */
    const roadTop = (x, z) =>
        (Math.abs(z - riverZ(x)) < 8 ? Math.max(roadY(z), landY(x, z)) : landY(x, z)) + ROAD_LIFT;
    let previous = null;
    for (let z = 12; z >= -216; z -= 1) {
        const x = roadX(z);
        // Across the road, at right angles to its way
        const along = Math.atan2(roadX(z - 1) - roadX(z + 1), -2);
        const across = v(-Math.cos(along), 0, Math.sin(along)).normalize();
        const point = (offset) => {
            const px = x + across.x * offset;
            const pz = z + across.z * offset;
            return v(px, roadTop(px, pz), pz);
        };
        const row = [-ROAD_HALF, -ROAD_HALF + EDGE, ROAD_HALF - EDGE, ROAD_HALF].map(point);
        if (previous) {
            for (let strip = 0; strip < 3; strip++) {
                solid.quad(previous[strip], previous[strip + 1], row[strip + 1], row[strip], flat(strip === 1 ? ROAD : ROAD_EDGE));
            }
        }
        previous = row;
    }

    /** Lays a lantern's light on the ground round (x, z), reaching `reach`. */
    /** The top of what is underfoot at (x, z): the road where it runs, the ground elsewhere. */
    const surfaceY = (x, z) => (Math.abs(x - roadX(z)) < ROAD_HALF ? roadTop(x, z) : groundY(x, z));

    /**
     * Lays a lantern's light on the ground round (x, z), reaching `reach`. Each ring is laid over the
     * road and the ground as they are, a hand's breadth above them, so it neither sinks into a slope
     * nor fights the surface under it for the same depth (which flickers).
     */
    const lamplight = (x, z, reach) => {
        const from = light.count();
        let inner = 0;
        for (const [outer, opacity] of LAMPLIGHT_RINGS) {
            const ring = new THREE.RingGeometry(inner * reach, outer * reach, 24, 3).rotateX(-Math.PI / 2).translate(x, 0, z);
            const corners = ring.attributes.position;
            for (let i = 0; i < corners.count; i++) corners.setY(i, surfaceY(corners.getX(i), corners.getZ(i)) + 0.12);
            light.add(ring, null, flat(LAMPLIGHT), opacity);
            inner = outer;
        }
        pools.push([from, light.count()]);
        lamps.push([x, z, reach]);
    };

    /** A lantern on a post beside the road, its light pooled on the ground. */
    const streetLantern = (x, z) => {
        const y = groundY(x, z);
        solid.add(new THREE.BoxGeometry(0.14, 2.4, 0.14), at(x, y + 1.2, z), flat(POST));
        solid.add(new THREE.BoxGeometry(0.34, 0.4, 0.34), at(x, y + 2.5, z), flat(GOLD));
        solid.add(new THREE.BoxGeometry(0.46, 0.08, 0.46), at(x, y + 2.74, z), flat(POST));
        lamplight(x, z, 3.2);
        glasses.push([v(x, y + 2.5, z), 1]);
    };

    // --- The hill at the start: the tree, and someone sitting under it with a lantern ---

    // Ahead and to the left of where the walk starts, far enough off to be seen whole beside the moon
    const treeX = -7;
    const treeZ = -9;
    const treeY = groundY(treeX, treeZ);
    solid.add(new THREE.CylinderGeometry(0.28, 0.5, 4.4, 5), at(treeX, treeY + 2.2, treeZ), moonlit(SHADOW, RIM));
    for (const [dx, dy, dz, size] of [[0, 5.4, 0, 2.4], [-1.7, 4.7, 0.8, 1.8], [1.6, 4.9, -0.6, 1.9], [0.4, 6.8, -0.5, 1.7], [-0.8, 5.7, -1.5, 1.6]]) {
        const crown = new THREE.IcosahedronGeometry(size, 0);
        solid.add(crown, at(treeX + dx, treeY + dy, treeZ + dz, rand() * Math.PI), moonlit(SHADOW, RIM, RIM_BRIGHT));
    }
    // Sitting beside it, knees drawn up; a little larger than life, as a sprite would be, so they can be
    // made out from the road
    const sitX = treeX + 1.6;
    const sitZ = treeZ + 0.8;
    const sitY = groundY(sitX, sitZ);
    // Side-on to where the walk starts, as the night scene draws them, looking out over the valley
    // towards the town, with the lantern on the near side
    const fromStart = v(sitX - (roadX(START_Z) + 0.5), 0, sitZ - START_Z).normalize();
    const turn = Math.atan2(fromStart.z, -fromStart.x);
    const SCALE = 1.6;
    const figure = (geometry, x, y, z, paint) => {
        const local = v(x, y, z).multiplyScalar(SCALE).applyAxisAngle(v(0, 1, 0), turn);
        solid.add(geometry.scale(SCALE, SCALE, SCALE), at(sitX + local.x, sitY + local.y, sitZ + local.z, turn), paint);
    };
    /** A rounded limb from `from` to `to` ([x, y, z] in the figure's own frame), `width` thick, narrowing to `end`. */
    const limb = (from, to, width, paint, end = width) => {
        const start = v(...from);
        const finish = v(...to);
        const geometry = new THREE.CylinderGeometry(end, width, start.distanceTo(finish), 6);
        geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), finish.clone().sub(start).normalize()));
        const middle = start.add(finish).multiplyScalar(0.5);
        figure(geometry, middle.x, middle.y, middle.z, paint);
    };
    /** A rounded joint, so the limbs meet without a seam. */
    const joint = (at, size, paint) => figure(new THREE.IcosahedronGeometry(size, 0), ...at, paint);

    // Seen from the side as in the night scene, at ease: sitting on the ground and leaning back a
    // little on the right hand, the right leg stretched out along the ground and the left knee drawn
    // up with the left arm resting on it, head tipped back to the sky. (Their right is the side the
    // road sees.) Dark, with the moon catching their edges.
    // The lantern lights what faces it nearby (shins, knees, hands) in the warm colour the night
    // scene uses for it, so the figure reads at a few pixels' size; elsewhere the moon catches their edges.
    const lanternAt = [0.4, 0, -0.32];
    const lamp = v(...lanternAt).setY(0.12).multiplyScalar(SCALE).applyAxisAngle(v(0, 1, 0), turn).add(v(sitX, sitY, sitZ));
    const toLamp = new THREE.Vector3();
    const lit = (moon) => (normal, centre) => {
        toLamp.subVectors(lamp, centre);
        const near = toLamp.length() < 0.5 * SCALE;
        return near && normal.dot(toLamp.normalize()) > 0.45 ? SPILL : moon(normal);
    };
    const body = lit(moonlit(SHADOW, RIM));
    const edge = lit(moonlit(SHADOW, RIM, RIM_BRIGHT));
    limb([0, 0.16, 0.12], [0, 0.68, 0.16], 0.17, body, 0.14); // back, from the hips to the shoulders, leaning back
    joint([0, 0.16, 0.12], 0.17, body); // where they sit
    limb([0, 0.68, 0.16], [0, 0.8, 0.2], 0.06, body); // neck
    // The head, tipped back, is its own shape on a pivot at the neck, so it can follow a star that
    // falls (see watchStar). It is painted as it rests; turned, it keeps those colours.
    const NECK = [0, 0.8, 0.2];
    const headShape = collector(THREE);
    const restingPaint = moonlit(SHADOW, RIM, RIM_BRIGHT);
    headShape.add(
        new THREE.IcosahedronGeometry(0.13, 1).scale(1, 1.1, 1.05).rotateX(0.5).translate(0, 0.11, 0.03).scale(SCALE, SCALE, SCALE),
        null,
        (normal) => restingPaint(normal.clone().applyAxisAngle(v(0, 1, 0), turn)),
    );
    const neck = new THREE.Group();
    neck.position.copy(v(...NECK).multiplyScalar(SCALE).applyAxisAngle(v(0, 1, 0), turn).add(v(sitX, sitY, sitZ)));
    neck.rotation.y = turn;
    const nod = new THREE.Group(); // how far the head is turned from resting: round, then up
    nod.rotation.order = 'YXZ';
    nod.add(headShape.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, fog: true })));
    neck.add(nod);
    scene.add(neck);
    // The right leg, stretched out along the ground, the foot upright at its end
    limb([0.1, 0.14, 0.04], [0.1, 0.1, -0.3], 0.075, body, 0.065);
    joint([0.1, 0.1, -0.3], 0.065, body);
    limb([0.1, 0.1, -0.3], [0.1, 0.07, -0.62], 0.06, body, 0.05);
    figure(new THREE.BoxGeometry(0.09, 0.16, 0.07), 0.1, 0.1, -0.66, body);
    // The left leg, the knee drawn up and the foot flat
    limb([-0.1, 0.14, 0.04], [-0.1, 0.46, -0.27], 0.075, body, 0.065);
    joint([-0.1, 0.46, -0.27], 0.07, body);
    limb([-0.1, 0.46, -0.27], [-0.1, 0.06, -0.36], 0.06, body, 0.05);
    figure(new THREE.BoxGeometry(0.09, 0.07, 0.17), -0.1, 0.035, -0.42, body);
    // The right arm, propped on the ground behind them
    limb([0.16, 0.64, 0.14], [0.22, 0.38, 0.24], 0.05, body);
    joint([0.22, 0.38, 0.24], 0.05, body);
    limb([0.22, 0.38, 0.24], [0.24, 0.05, 0.32], 0.045, body, 0.04);
    // The left arm, resting on the drawn-up knee, the hand hanging past it
    limb([-0.16, 0.64, 0.14], [-0.2, 0.48, -0.06], 0.05, body);
    joint([-0.2, 0.48, -0.06], 0.05, body);
    limb([-0.2, 0.48, -0.06], [-0.1, 0.5, -0.32], 0.045, body, 0.04);
    limb([-0.1, 0.5, -0.32], [-0.08, 0.4, -0.38], 0.035, body, 0.03); // the hand
    // The scarf, wound round the neck, its loose end hanging down the back
    figure(new THREE.TorusGeometry(0.09, 0.035, 4, 10).rotateX(Math.PI / 2), 0, 0.74, 0.18, moonlit(GOLD_DIM, GOLD));
    limb([-0.05, 0.74, 0.28], [-0.1, 0.55, 0.34], 0.035, moonlit(GOLD_DIM, GOLD), 0.03);
    limb([-0.1, 0.55, 0.34], [-0.15, 0.42, 0.36], 0.03, flat(GOLD_DIM), 0.022);
    // The lantern at their feet: a gold glass on a dark base, under a cap with a ring to carry it by
    const [lx, , lz] = lanternAt;
    figure(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 6), lx, 0.015, lz, flat(POST));
    figure(new THREE.CylinderGeometry(0.065, 0.065, 0.17, 6), lx, 0.115, lz, flat(GOLD));
    figure(new THREE.ConeGeometry(0.09, 0.07, 6), lx, 0.235, lz, flat(POST));
    figure(new THREE.TorusGeometry(0.035, 0.01, 3, 8), lx, 0.29, lz, flat(POST));
    const lantern = v(...lanternAt).multiplyScalar(SCALE).applyAxisAngle(v(0, 1, 0), turn);
    lamplight(sitX + lantern.x, sitZ + lantern.z, 2.4);
    glasses.push([v(sitX + lantern.x, sitY + 0.115 * SCALE, sitZ + lantern.z), 0.45]);

    // --- The river crossing ---

    const bridgeX = roadX(RIVER_Z);
    const bridgeZ = riverZ(bridgeX);
    const deckY = roadY(bridgeZ);
    solid.add(new THREE.BoxGeometry(3.2, 0.4, 13), at(bridgeX, deckY - 0.18, bridgeZ), moonlit(POST, PARAPET));
    for (const side of [-1, 1]) {
        solid.add(new THREE.BoxGeometry(0.22, 0.6, 13), at(bridgeX + side * 1.5, deckY + 0.3, bridgeZ), moonlit(PARAPET, RIM_BRIGHT));
        for (const end of [-1, 1]) {
            solid.add(new THREE.BoxGeometry(0.34, 0.9, 0.34), at(bridgeX + side * 1.5, deckY + 0.45, bridgeZ + end * 6.4), flat(POST));
        }
        solid.add(new THREE.BoxGeometry(0.6, 2.4, 0.6), at(bridgeX + side * 1.2, deckY - 1.5, bridgeZ), flat(POST)); // the piers
    }
    streetLantern(bridgeX + 2, bridgeZ + 8);
    streetLantern(bridgeX - 2, bridgeZ - 8);

    // --- The town: houses either side of the road, the church on its square, lanterns between ---

    /** A house whose front faces the road at `facingX` (1: the road is towards +x). */
    const house = (x, z, width, depth, height, colors, facingX, lit) => {
        const y = groundY(x, z) - 0.1;
        solid.add(new THREE.BoxGeometry(width, height, depth), at(x, y + height / 2, z), moonlit(colors.wall, colors.wallLit));
        const roofHeight = 1.2 + rand() * 1.2;
        // Set a little into the walls, so no sliver of sky shows between them and the roof
        solid.add(prism(THREE, width + 0.5, roofHeight, depth + 0.5), at(x, y + height - 0.08, z), moonlit(colors.roof, colors.roofLit));
        // A chimney at one end, smoking
        const chimneyZ = z + (rand() < 0.5 ? -1 : 1) * depth * 0.25;
        const chimneyX = x - facingX * width * 0.2;
        solid.add(new THREE.BoxGeometry(0.4, 1.2, 0.4), at(chimneyX, y + height + roofHeight * 0.6, chimneyZ), moonlit(colors.roof, colors.roofLit));
        if (rand() < 0.6) smokeFrom.push(v(chimneyX, y + height + roofHeight * 0.6 + 0.7, chimneyZ));

        // Windows on the side facing the road and on the end facing the way the walk comes from, and
        // a door at that end of the front
        const storeys = height > 3.4 ? [1.1, 2.6] : [1.2];
        const frontTurn = (facingX * Math.PI) / 2;
        const frontX = x + facingX * (width / 2 + 0.02);
        const doorZ = z + depth / 2 - 0.6;
        const addWindow = (wx, wy, wz, wallTurn, front) => {
            windows.push({ x: wx, y: wy, z: wz, turn: wallTurn, on: rand() < lit, near: colors === NEAR_HOUSE, front });
        };
        storeys.forEach((wy, storey) => {
            for (let wz = z - depth / 2 + 0.7; wz < z + depth / 2 - 0.4; wz += 1.4) {
                if (storey > 0 || Math.abs(wz - doorZ) > 0.8) addWindow(frontX, y + wy, wz, frontTurn, true);
            }
            addWindow(x, y + wy, z + depth / 2 + 0.02, 0, false);
        });
        solid.add(new THREE.PlaneGeometry(0.66, 1.2), at(frontX, y + 0.6, doorZ, frontTurn), flat(TIMBER));
    };

    const CHURCH = { x: BELL_TOWER.x - 2.2, z: BELL_TOWER.z - 3 };
    for (const side of [-1, 1]) {
        // The row along the road, and a row behind it
        for (const [rowOff, colors, lit] of [[5.5, NEAR_HOUSE, 0.4], [16, FAR_HOUSE, 0.3]]) {
            let z = TOWN.from - 1 - rand() * 3;
            while (z > TOWN.to) {
                const width = 3.2 + rand() * 1.8;
                const depth = 3.4 + rand() * 2.2;
                const height = 2.6 + rand() * 1.6;
                const onSquare = side === -1 && z < CHURCH.z + 10 && z > CHURCH.z - 10;
                if (!onSquare) {
                    const x = side * (rowOff + width / 2 + rand() * 1.5);
                    house(x, z - depth / 2, width, depth, height, colors, -side, lit);
                }
                z -= depth + 1 + rand() * 2.5;
            }
        }
    }

    // Two windows change as the walk goes by: a lit one on the left, in a front facing the road, goes
    // dark as it is passed, and later a dark one ahead, in an end facing the walk, lights up. Each is
    // the window that fits nearest the place it is wanted (WINDOW_MOMENTS); the rest are laid in as
    // they are. Whether each is lit follows from where the eye is, so a still shows it as it would be.
    const nearest = (test, z) => windows.filter(test).reduce((best, w) => (Math.abs(w.z - z) < Math.abs(best.z - z) ? w : best));
    const goingDark = nearest((w) => w.on && w.near && w.front && w.x < 0, WINDOW_MOMENTS.dark.at);
    const lightingUp = nearest((w) => !w.on && w.near && !w.front, WINDOW_MOMENTS.lit.at);
    const changing = [];
    for (const w of windows) {
        if (w !== goingDark && w !== lightingUp) {
            solid.add(new THREE.PlaneGeometry(0.5, 0.62), at(w.x, w.y, w.z, w.turn), flat(w.on ? GOLD : WINDOW_DARK));
            if (w.on) solid.add(new THREE.PlaneGeometry(0.5, 0.22), at(w.x, w.y - 0.46, w.z, w.turn), flat(SPILL));
            continue;
        }
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.62), new THREE.MeshBasicMaterial({ color: GOLD, fog: true }));
        glass.applyMatrix4(at(w.x, w.y, w.z, w.turn));
        const spill = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.22), new THREE.MeshBasicMaterial({ color: SPILL, fog: true }));
        spill.applyMatrix4(at(w.x, w.y - 0.46, w.z, w.turn));
        scene.add(glass, spill);
        const { dark, lit } = WINDOW_MOMENTS;
        changing.push({ glass, spill, litWhile: w === goingDark ? (eyeZ) => eyeZ > w.z + dark.within : (eyeZ) => eyeZ < w.z + lit.within });
    }

    // The church, its bell tower keeping the town's time
    const churchY = groundY(CHURCH.x, CHURCH.z) - 0.1;
    solid.add(new THREE.BoxGeometry(6, 5.4, 9), at(CHURCH.x - 2, churchY + 2.7, CHURCH.z), moonlit(FAR_HOUSE.wall, FAR_HOUSE.wallLit));
    solid.add(prism(THREE, 6.6, 2.8, 9.6), at(CHURCH.x - 2, churchY + 5.32, CHURCH.z), moonlit(FAR_HOUSE.roof, FAR_HOUSE.roofLit));
    const towerX = BELL_TOWER.x;
    const towerZ = BELL_TOWER.z;
    solid.add(new THREE.BoxGeometry(2.8, 11, 2.8), at(towerX, churchY + 5.5, towerZ), moonlit(NEAR_HOUSE.wall, NEAR_HOUSE.wallLit));
    solid.add(new THREE.ConeGeometry(2.2, 3.4, 4).rotateY(Math.PI / 4), at(towerX, churchY + 12.7, towerZ), moonlit(NEAR_HOUSE.roof, RIM_BRIGHT));
    solid.add(new THREE.CircleGeometry(0.6, 8), at(towerX + 1.42, churchY + BELL_TOWER.clock, towerZ, Math.PI / 2), flat(GOLD_DIM)); // the clock
    solid.add(new THREE.PlaneGeometry(0.7, 1.1), at(towerX + 1.42, churchY + 6.6, towerZ, Math.PI / 2), flat(GOLD)); // the lit belfry
    solid.add(new THREE.PlaneGeometry(1.1, 1.8), at(towerX + 1.42, churchY + 0.9, towerZ, Math.PI / 2), flat(TIMBER));

    for (let z = TOWN.from - 4, side = 1; z > TOWN.to; z -= 11, side = -side) streetLantern(side * 2.1, z);

    // --- The lookout: a signpost at the top of the last hill ---

    const signZ = LOOKOUT_Z - 10;
    const signX = roadX(signZ) + 3;
    const signY = groundY(signX, signZ);
    solid.add(new THREE.BoxGeometry(0.16, 1.8, 0.16), at(signX, signY + 0.9, signZ), flat(POST));
    solid.add(new THREE.BoxGeometry(1.1, 0.34, 0.08), at(signX + 0.3, signY + 1.5, signZ, 0.3), moonlit(POST, PARAPET));
    const stoneX = roadX(signZ) - 2.6; // a stone to sit on, across the road from it
    solid.add(new THREE.DodecahedronGeometry(0.6, 0), at(stoneX, groundY(stoneX, signZ) + 0.3, signZ + 1), moonlit(SHADOW, RIM, RIM_BRIGHT));

    // --- Trees on the hills either side ---

    for (let planted = 0; planted < 90; ) {
        const z = 20 - rand() * 250;
        const x = (rand() * 2 - 1) * 110;
        const off = Math.abs(x - roadX(z));
        const inTown = z < TOWN.from + 6 && z > TOWN.to - 6 && Math.abs(x) < 34;
        const nearLookout = Math.hypot(x - roadX(LOOKOUT_Z), z - LOOKOUT_Z) < 30;
        if (off < 9 || inTown || nearLookout || Math.abs(z - riverZ(x)) < 9) continue;
        const y = groundY(x, z);
        const height = 3 + rand() * 3;
        solid.add(new THREE.ConeGeometry(0.9 + rand() * 0.7, height, 6), at(x, y + 0.8 + height / 2, z, rand() * 3), moonlit(SHADOW, RIM, RIM_BRIGHT));
        solid.add(new THREE.CylinderGeometry(0.12, 0.16, 0.9, 4), at(x, y + 0.45, z), flat(SHADOW));
        planted++;
    }

    const ground = solid.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }));
    const lights = light.mesh(
        new THREE.MeshBasicMaterial({
            vertexColors: true,
            transparent: true,
            depthWrite: false,
            fog: true,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -8,
        }),
    );
    scene.add(ground, lights);
    const lightAlpha = lights.geometry.attributes.color;
    const steadyAlpha = Float32Array.from({ length: lightAlpha.count }, (_, i) => lightAlpha.getW(i));

    // --- The ground mist ---
    // Sheets of it in the low land, drifting across the road. Each is a grid whose corners carry how
    // thick the mist is there: by the river and along the road (MIST_ALONG), and thinning out where
    // the sheet nears the ground, so the hills rise out of it with no hard line where they cut it. The
    // sheet's own pattern of thick and thin drifts with the wind; round a lantern it takes the
    // lamplight's warmth. It is blended over the world as it is and dithered into steps by the palette,
    // as the sky is, and fades into the far hills with the distance, as the land does.
    const mistAlong = through(MIST_ALONG);
    const mistDensity = (x, z) => {
        const river = 1 - smoothstep(8, 26, Math.abs(z - riverZ(x)));
        const nearRoad = 1 - smoothstep(55, 85, Math.abs(x - roadX(z)));
        return Math.max(river * smoothstep(-166, -150, z), mistAlong(z)) * nearRoad;
    };
    const MIST_CELL = 4;
    const MIST_AREA = { left: -96, right: 96, near: -18, far: -170 };
    const mistCorners = [];
    const mistBody = [];
    const mistSheet = [];
    const mistIndex = [];
    const columns = (MIST_AREA.right - MIST_AREA.left) / MIST_CELL + 1;
    const rows = Math.round((MIST_AREA.near - MIST_AREA.far) / MIST_CELL) + 1;
    MIST_LAYERS.forEach((height, sheet) => {
        const first = mistCorners.length / 3;
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < columns; col++) {
                const x = MIST_AREA.left + col * MIST_CELL;
                const z = MIST_AREA.near - row * MIST_CELL;
                const under = Math.max(surfaceY(x, z), WATER_Y);
                mistCorners.push(x, height, z);
                mistBody.push(mistDensity(x, z) * smoothstep(0, 0.7, height - under));
                mistSheet.push(sheet);
                if (row > 0 && col > 0) {
                    const here = first + row * columns + col;
                    mistIndex.push(here - columns - 1, here - 1, here, here - columns - 1, here, here - columns);
                }
            }
        }
    });
    const mistGeometry = new THREE.BufferGeometry();
    mistGeometry.setAttribute('position', new THREE.Float32BufferAttribute(mistCorners, 3));
    mistGeometry.setAttribute('body', new THREE.Float32BufferAttribute(mistBody, 1));
    mistGeometry.setAttribute('sheet', new THREE.Float32BufferAttribute(mistSheet, 1));
    mistGeometry.setIndex(mistIndex);
    const mistMaterial = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
            time: { value: 0 },
            mist: { value: new THREE.Color(MIST) },
            warm: { value: new THREE.Color(LAMPLIGHT) },
            far: { value: new THREE.Color(FAR_HILLS) },
            lamps: { value: lamps.map(([x, z, reach]) => v(x, z, reach)) },
        },
        vertexShader: `
            attribute float body, sheet;
            varying float thickness, layer, away;
            varying vec3 place;
            void main() {
                thickness = body;
                layer = sheet;
                vec4 world = modelMatrix * vec4(position, 1.0);
                place = world.xyz;
                vec4 seen = viewMatrix * world;
                away = -seen.z;
                gl_Position = projectionMatrix * seen;
            }`,
        fragmentShader: `
            uniform float time;
            uniform vec3 mist, warm, far;
            uniform vec3 lamps[${lamps.length}];
            varying float thickness, layer, away;
            varying vec3 place;
            float hash(vec2 p) {
                return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
            }
            float noise(vec2 p) {
                vec2 i = floor(p);
                vec2 f = fract(p);
                f = f * f * (3.0 - 2.0 * f);
                return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
            }
            void main() {
                // Thick and thin, drifting across the road with the wind, each sheet its own way
                vec2 spot = (place.xz - vec2(time * ${MIST_WIND.toFixed(2)}, 0.0)) * vec2(0.045, 0.08) + layer * 17.0;
                float clouds = noise(spot) * 0.65 + noise(spot * 2.3 + 5.0) * 0.35;
                float alpha = thickness * smoothstep(0.32, 0.78, clouds) * ${MIST_OPACITY.toFixed(2)};
                float glow = 0.0;
                for (int i = 0; i < ${lamps.length}; i++) {
                    glow = max(glow, 1.0 - smoothstep(0.0, lamps[i].z * 1.6, length(place.xz - lamps[i].xy)));
                }
                vec3 color = mix(mist, warm, glow * 0.6);
                alpha *= 1.0 + glow * 0.4;
                float fade = smoothstep(70.0, 300.0, away);
                gl_FragColor = vec4(mix(color, far, fade), alpha * (1.0 - fade * 0.5));
            }`,
    });
    const groundMist = new THREE.Mesh(mistGeometry, mistMaterial);
    groundMist.renderOrder = 1; // over the lanterns' light on the ground
    groundMist.frustumCulled = false;
    scene.add(groundMist);

    // --- The sky, carried along with the eye: banded blue, the moon, the stars and the falling ones ---

    const sky = new THREE.Group();
    scene.add(sky);
    const color = (hex) => new THREE.Color(hex);

    // The bands are blended here and dithered into steps by the palette, as the night scene's sky is.
    // Below the horizon, where the land runs out, it is the far hills' colour.
    const dome = new THREE.Mesh(
        new THREE.SphereGeometry(500, 32, 16),
        new THREE.ShaderMaterial({
            side: THREE.BackSide,
            depthWrite: false,
            uniforms: {
                deep: { value: color(SKY_DEEP) },
                glow: { value: color(SKY_GLOW) },
                horizon: { value: color(SKY_HORIZON) },
                land: { value: color(FAR_HILLS) },
            },
            vertexShader: `
                varying vec3 direction;
                void main() {
                    direction = position;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }`,
            fragmentShader: `
                uniform vec3 deep, glow, horizon, land;
                varying vec3 direction;
                void main() {
                    float up = normalize(direction).y;
                    vec3 sky = mix(horizon, glow, smoothstep(0.0, 0.22, up));
                    sky = mix(sky, deep, smoothstep(0.22, 0.6, up));
                    gl_FragColor = vec4(up < 0.01 ? land : sky, 1.0);
                }`,
        }),
    );
    dome.renderOrder = -2;
    sky.add(dome);

    // The stars: single pixels in the night scene's colours, a few in three steps of brightness
    // depending on how near they seem, each twinkling in steps at its own pace; a few big ones
    // flash a cross of pixels at their brightest.
    const STARS = 900;
    const starPositions = [];
    const starTints = [];
    const starPhases = [];
    const starPaces = [];
    const starBig = [];
    const SHARES = [0.45, 0.3, 0.17, 0.08];
    for (let i = 0; i < STARS; i++) {
        const azimuth = rand() * Math.PI * 2;
        const elevation = Math.asin(0.08 + rand() * 0.92);
        starPositions.push(
            Math.cos(elevation) * Math.sin(azimuth) * 420,
            Math.sin(elevation) * 420,
            Math.cos(elevation) * Math.cos(azimuth) * 420,
        );
        let pick = rand();
        const tint = Math.max(0, SHARES.findIndex((share) => (pick -= share) < 0));
        const nearness = [0.6, 0.8, 1][Math.floor(rand() ** 2 * 3)];
        const starColor = color(STAR_COLORS[tint]).multiplyScalar(nearness);
        starTints.push(starColor.r, starColor.g, starColor.b);
        starPhases.push(rand() * Math.PI * 2);
        starPaces.push(0.4 + rand() * 1.2);
        starBig.push(rand() < 0.04 ? 1 : 0);
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    starGeometry.setAttribute('tint', new THREE.Float32BufferAttribute(starTints, 3));
    starGeometry.setAttribute('phase', new THREE.Float32BufferAttribute(starPhases, 1));
    starGeometry.setAttribute('pace', new THREE.Float32BufferAttribute(starPaces, 1));
    starGeometry.setAttribute('big', new THREE.Float32BufferAttribute(starBig, 1));
    const starMaterial = new THREE.ShaderMaterial({
        depthWrite: false,
        uniforms: { time: { value: 0 } },
        vertexShader: `
            attribute vec3 tint;
            attribute float phase, pace, big;
            uniform float time;
            varying vec3 shade;
            varying float cross;
            void main() {
                float wave = sin(time * pace + phase);
                float level = wave > 0.55 ? 1.0 : wave > -0.35 ? 0.7 : 0.45;
                shade = tint * level;
                cross = big * step(0.99, level);
                gl_PointSize = (cross > 0.5 ? 3.0 : 1.0) * ${DETAIL.toFixed(1)};
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            varying vec3 shade;
            varying float cross;
            void main() {
                // The cross keeps the middle row and column of its three by three pixels
                vec2 cell = floor(gl_PointCoord * 3.0);
                if (cross > 0.5 && cell.x != 1.0 && cell.y != 1.0) discard;
                gl_FragColor = vec4(shade, 1.0);
            }`,
    });
    const stars = new THREE.Points(starGeometry, starMaterial);
    stars.renderOrder = -1;
    stars.frustumCulled = false;
    sky.add(stars);

    // The moon, its shaded side towards the sun that set behind the hill
    const moon = new THREE.Mesh(
        new THREE.PlaneGeometry(26, 26),
        new THREE.ShaderMaterial({
            depthWrite: false,
            uniforms: { lit: { value: color(MOON) }, shade: { value: color(MOON_SHADE) } },
            vertexShader: `
                varying vec2 spot;
                void main() {
                    spot = uv * 2.0 - 1.0;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }`,
            fragmentShader: `
                uniform vec3 lit, shade;
                varying vec2 spot;
                void main() {
                    if (dot(spot, spot) > 1.0) discard;
                    vec2 fromLight = spot - vec2(0.38, 0.22);
                    gl_FragColor = vec4(dot(fromLight, fromLight) < 1.0 ? lit : shade, 1.0);
                }`,
        }),
    );
    moon.position.set(...MOON_DIRECTION.map((value) => value * 430));
    moon.renderOrder = -1;
    sky.add(moon);

    // Falling stars, as they are seen on a real night: now and then from anywhere, mostly going down
    // the sky, and at the lookout in a shower whose stars all fly out from one point (its radiant),
    // each along its own line. Most are faint and quick, some brighter, a rare one long and white. Each
    // is a line from its head back into the sky's own blue, so the palette steps it down pixel by
    // pixel; the line lengthens as it falls, and the head dims in steps as it burns out.
    const METEORS = 24;
    const meteorGeometry = new THREE.BufferGeometry();
    meteorGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(METEORS * 6), 3));
    meteorGeometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(METEORS * 6), 3));
    meteorGeometry.setDrawRange(0, 0);
    // A line is one fine pixel wide however finely it is drawn, so each is drawn DETAIL by DETAIL times,
    // a fine pixel apart, to come out one whole pixel wide (placed in followEye).
    const meteorMaterial = new THREE.LineBasicMaterial({ vertexColors: true, fog: false });
    const meteorCopies = Array.from({ length: DETAIL * DETAIL }, (_, i) => {
        const lines = new THREE.LineSegments(meteorGeometry, meteorMaterial);
        lines.frustumCulled = false;
        lines.userData.shift = [i % DETAIL, Math.floor(i / DETAIL)];
        sky.add(lines);
        return lines;
    });
    // [share, head colour, length on the sky in radians]: faint, brighter, and the rare bright one
    const KINDS = [
        [0.62, color(STAR_COLORS[2]), [0.06, 0.12]],
        [0.3, color(STAR_COLORS[1]), [0.12, 0.22]],
        [0.08, color(STAR_COLORS[0]), [0.22, 0.4]],
    ];
    const trail = color(SKY_GLOW);
    let meteors = []; // { from, to, age, life, head }: from and to are directions on the sky
    let showering = false;
    let radiant = null; // where the shower's stars come from, set when the first one falls
    let nextMeteor = random(1, 3);
    const UP = v(0, 1, 0);

    const skyPoint = (azimuth, elevation) =>
        v(-Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), -Math.cos(azimuth) * Math.cos(elevation));
    /** The point `angle` radians on from `from` (a direction) going towards `heading` (at right angles to it). */
    const along = (from, heading, angle) => from.clone().multiplyScalar(Math.cos(angle)).addScaledVector(heading, Math.sin(angle));
    /** How long until the next one: irregular, as falling stars are, mostly soon and now and then long. */
    const pause = (mean) => Math.max(0.15, -Math.log(1 - Math.random()) * mean);

    /** Sends a star falling where the eye can see it, the camera looking the way `facing` turns it. */
    const launch = (facing, age = 0) => {
        if (meteors.length >= METEORS) return;
        let pick = Math.random();
        const [, head, [shortest, longest]] = KINDS.find(([share]) => (pick -= share) < 0) ?? KINDS[0];
        const length = random(shortest, longest);
        let from;
        let heading;
        if (showering) {
            // Out from the radiant, just above the view, in any direction but mostly down and across
            radiant ??= skyPoint(facing + 0.3, 0.88);
            const across = UP.clone().cross(radiant).normalize();
            const down = across.clone().cross(radiant).normalize();
            const angle = random(-1.3, 1.3);
            const outwards = down.clone().multiplyScalar(Math.cos(angle)).addScaledVector(across, Math.sin(angle));
            const distance = random(0.08, 0.5);
            from = along(radiant, outwards, distance);
            heading = outwards.multiplyScalar(Math.cos(distance)).addScaledVector(radiant, -Math.sin(distance)).normalize();
        } else {
            // One on its own: anywhere in view, slanting down the sky
            from = skyPoint(facing + random(-0.8, 0.8), random(0.3, 0.9));
            const down = UP.clone().addScaledVector(from, -from.y).negate().normalize();
            const sideways = from.clone().cross(down);
            const slant = random(-1.1, 1.1);
            heading = down.multiplyScalar(Math.cos(slant)).addScaledVector(sideways, Math.sin(slant));
        }
        meteors.push({ from, to: along(from, heading, length), age, life: length / random(0.3, 0.5), head });
    };

    // The star that whoever sits under the tree watches fall, early in the walk: a long bright one,
    // slower than most, falling across the sky above the tree as it is seen from the road. Their head
    // follows it, holds a moment where it burned out, and goes back to resting.
    let watched = null;
    const WATCH_HOLD = 1.2; // s the head stays turned after the star is gone
    const fallOverTree = (eye) => {
        const crown = v(treeX, treeY + 8, treeZ).sub(eye);
        const from = skyPoint(Math.atan2(-crown.x, -crown.z) - 0.14, Math.atan2(crown.y, Math.hypot(crown.x, crown.z)) + 0.22);
        const down = UP.clone().addScaledVector(from, -from.y).negate().normalize();
        const heading = down.multiplyScalar(Math.cos(0.9)).addScaledVector(from.clone().cross(down), Math.sin(0.9));
        const length = 0.32;
        watched = { from, to: along(from, heading, length), age: 0, life: length / 0.24, head: KINDS[2][1] };
        if (meteors.length >= METEORS) meteors.shift();
        meteors.push(watched);
    };
    const look = new THREE.Vector3();
    /** Turns the head towards the watched star, or back to resting, a little each picture. */
    const followWithHead = (step) => {
        let round = 0;
        let up = 0;
        if (watched) {
            look.lerpVectors(watched.from, watched.to, Math.min(1, watched.age / watched.life)).normalize().applyAxisAngle(UP, -turn);
            round = Math.max(-1.4, Math.min(1.4, Math.atan2(-look.x, -look.z)));
            up = Math.max(-0.15, Math.min(0.6, Math.asin(look.y) - 0.5)); // beyond the head's resting tilt
            if (watched.age > watched.life + WATCH_HOLD) watched = null;
        }
        const ease = Math.min(1, step * 5);
        nod.rotation.y += (round - nod.rotation.y) * ease;
        nod.rotation.x += (up - nod.rotation.x) * ease;
    };

    const drawMeteors = () => {
        const position = meteorGeometry.attributes.position;
        const tint = meteorGeometry.attributes.color;
        const point = new THREE.Vector3();
        meteors.forEach(({ from, to, age, life, head }, i) => {
            const progress = Math.min(1, age / life);
            const tail = Math.max(0, progress - 0.5);
            point.lerpVectors(from, to, progress).setLength(400);
            position.setXYZ(i * 2, point.x, point.y, point.z);
            point.lerpVectors(from, to, tail).setLength(400);
            position.setXYZ(i * 2 + 1, point.x, point.y, point.z);
            // Burning out in three steps, as the stars twinkle
            const level = progress < 0.7 ? 1 : progress < 0.85 ? 0.7 : 0.45;
            tint.setXYZ(i * 2, head.r * level, head.g * level, head.b * level);
            tint.setXYZ(i * 2 + 1, trail.r, trail.g, trail.b);
        });
        position.needsUpdate = true;
        tint.needsUpdate = true;
        meteorGeometry.setDrawRange(0, meteors.length * 2);
    };

    // --- Small things that move: chimney smoke, glints on the river, fireflies by the tree, moths, two windows ---

    const pointsOf = (count, hex, size) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
        const points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: hex, size: size * DETAIL, sizeAttenuation: false, fog: true }));
        points.frustumCulled = false;
        scene.add(points);
        return geometry.attributes.position;
    };
    const PUFFS = 4; // per chimney
    const smoke = pointsOf(smokeFrom.length * PUFFS, SMOKE, 2);
    const GLINTS = 60;
    const glints = pointsOf(GLINTS, WATER_LIT, 2);
    const FIREFLIES = 5;
    const fireflies = pointsOf(FIREFLIES, GOLD, 1);
    // Motes: specks of dust in the air close by, drifting on the wind. They belong to the world, so
    // they stream past as the walk goes on, and wrap round the eye so there are always some near it.
    // Most are single pixels catching the moonlight; a few, nearer, are two.
    const MOTE_SPACE = [9, 3.5, 9]; // the room they fill, a few steps ahead of the eye: across, up, along
    const MOTES_AHEAD = 4.5;
    const moteLayers = [
        [pointsOf(60, RIM_BRIGHT, 1), 60],
        [pointsOf(16, SMOKE, 2), 16],
    ].map(([points, count]) => [points, Array.from({ length: count }, () => [rand(), rand(), rand(), rand() * Math.PI * 2])]);
    const wrap = (value, size) => ((value % size) + size) % size;
    // Moths round every lantern's glass, two or three each: single pale pixels on uneven rounds close
    // to it, fluttering in steps
    const MOTHS = 3;
    const moths = pointsOf(glasses.length * MOTHS, STAR_COLORS[1], 1);

    let flickerStep = null; // the step of the lanterns' flicker last drawn

    const moveSmallThings = (seconds, camera) => {
        // The motes drift with the wind, swaying a little, and sink slowly
        const [across, up, along] = MOTE_SPACE;
        const eye = camera.position;
        const yaw = camera.rotation.y;
        const middleX = eye.x - Math.sin(yaw) * MOTES_AHEAD;
        const middleZ = eye.z - Math.cos(yaw) * MOTES_AHEAD;
        moteLayers.forEach(([motes, homes]) => {
            homes.forEach(([hx, hy, hz, phase], i) => {
                const sway = Math.sin(seconds * 0.7 + phase) * 0.4;
                const x = hx * across + seconds * 0.35 + sway;
                const y = hy * up - seconds * 0.05 + sway * 0.3;
                const z = hz * along + seconds * 0.12;
                motes.setXYZ(
                    i,
                    middleX + wrap(x - middleX, across) - across / 2,
                    eye.y - 1.2 + wrap(y - eye.y, up),
                    middleZ + wrap(z - middleZ, along) - along / 2,
                );
            });
            motes.needsUpdate = true;
        });
        // The lanterns' light flickers softly: now and then a pool dims a little, or brightens, each
        // lantern its own way. Each change comes in by half a step first, so nothing snaps.
        // The light only changes eight times a second, so it is only redrawn then.
        const beat = seconds * 4;
        const now = Math.floor(beat);
        const eased = beat - now < 0.5 ? 0.5 : 1;
        const step = now * 2 + eased * 2 - 1;
        if (step !== flickerStep) {
            flickerStep = step;
            const flame = (lantern, at) => {
                const chance = hash(lantern, at, 9);
                return chance < 0.12 ? 0.85 : chance < 0.3 ? 1.12 : 1;
            };
            pools.forEach(([first, end], lantern) => {
                const before = flame(lantern, now - 1);
                const level = before + (flame(lantern, now) - before) * eased;
                for (let i = first; i < end; i++) lightAlpha.setW(i, steadyAlpha[i] * level);
            });
            lightAlpha.needsUpdate = true;
        }
        // The smoke rises a step at a time and drifts with the wind
        smokeFrom.forEach((top, c) => {
            for (let k = 0; k < PUFFS; k++) {
                const rise = Math.floor(((seconds * 0.16 + k / PUFFS + c * 0.37) % 1) * 12) / 12;
                smoke.setXYZ(c * PUFFS + k, top.x + rise * 1.4, top.y + rise * 3.4, top.z + rise * 0.4);
            }
        });
        smoke.needsUpdate = true;
        // The glints jump from place to place on the water a few times a second
        const moment = Math.floor(seconds * 3);
        for (let i = 0; i < GLINTS; i++) {
            const x = roadX(RIVER_Z) + (hash(i, moment, 1) * 2 - 1) * 90;
            glints.setXYZ(i, x, WATER_Y + 0.05, riverZ(x) + (hash(i, moment, 2) - 0.5) * 7);
        }
        glints.needsUpdate = true;
        // The fireflies wander by the tree and blink, each in its own time
        for (let i = 0; i < FIREFLIES; i++) {
            const on = Math.sin(seconds * (0.8 + i * 0.23) + i * 2.1) > 0.1;
            const wander = Math.floor(seconds * 4 + i * 7);
            fireflies.setXYZ(
                i,
                treeX + 2 + (hash(i, wander, 3) - 0.5) * 5 + i * 0.6,
                on ? treeY + 0.6 + hash(i, wander, 4) * 1.6 : -999,
                treeZ - 1 + (hash(i, wander, 5) - 0.5) * 5,
            );
        }
        fireflies.needsUpdate = true;
        // The moths flutter ten steps a second, round and round, now nearer the glass and now further
        const flutter = Math.floor(seconds * 10);
        const time = flutter / 10;
        glasses.forEach(([middle, size], lantern) => {
            for (let k = 0; k < MOTHS; k++) {
                const i = lantern * MOTHS + k;
                if (k === MOTHS - 1 && hash(lantern, 0, 21) < 0.5) {
                    moths.setXYZ(i, 0, -999, 0);
                    continue;
                }
                const angle = time * (2.2 + hash(lantern, k, 22) * 1.6) * (k % 2 ? 1 : -1) + hash(lantern, k, 23) * 6.3;
                const reach = size * (0.28 + 0.2 * hash(lantern * 3 + k, Math.floor(time * 3), 24));
                const jitter = (hash(lantern * 3 + k, flutter, 25) - 0.5) * 0.1 * size;
                moths.setXYZ(
                    i,
                    middle.x + Math.cos(angle) * reach + jitter,
                    middle.y + Math.sin(time * 3.1 + k * 2) * 0.16 * size + jitter,
                    middle.z + Math.sin(angle) * reach,
                );
            }
        });
        moths.needsUpdate = true;
        // The two windows that change, lit or not by where the eye is
        for (const { glass, spill, litWhile } of changing) {
            const on = litWhile(eye.z);
            glass.material.color.set(on ? GOLD : WINDOW_DARK);
            spill.visible = on;
        }
    };

    // The sky goes along with the eye, the moon faces it, and the copies of the falling stars' lines
    // sit a fine pixel apart across the view
    let fineHeight = 1; // how many fine pixels the picture is drawn high (see DETAIL)
    const right = new THREE.Vector3();
    const upward = new THREE.Vector3();
    const followEye = (camera) => {
        sky.position.copy(camera.position);
        moon.lookAt(camera.position);
        const fine = (400 * 2) / (camera.projectionMatrix.elements[5] * fineHeight);
        right.set(1, 0, 0).applyQuaternion(camera.quaternion);
        upward.set(0, 1, 0).applyQuaternion(camera.quaternion);
        for (const lines of meteorCopies) {
            const [across, up] = lines.userData.shift;
            lines.position.copy(right).multiplyScalar(across * fine).addScaledVector(upward, up * fine);
        }
    };

    return {
        scene,

        update(seconds, step, camera) {
            followEye(camera);
            starMaterial.uniforms.time.value = seconds;
            mistMaterial.uniforms.time.value = seconds;
            moveSmallThings(seconds, camera);
            nextMeteor -= step;
            if (nextMeteor <= 0) {
                launch(camera.rotation.y);
                nextMeteor = showering ? pause(0.55) : pause(5.5);
                // In a shower they now and then come two at once
                if (showering && Math.random() < 0.15) nextMeteor = random(0.05, 0.2);
            }
            meteors.forEach((meteor) => (meteor.age += step));
            meteors = meteors.filter(({ age, life }) => age < life);
            if (watched && !meteors.includes(watched)) watched.age += step; // burned out: counting the hold
            followWithHead(step);
            drawMeteors();
        },

        /** Lets the star fall that whoever sits under the tree watches (see fallOverTree). */
        watchStar(camera) {
            fallOverTree(camera.position);
        },

        /** Tells the world how many fine pixels high the picture is drawn, for the falling stars' lines. */
        resize(height) {
            fineHeight = height;
        },

        shower(on) {
            showering = on;
            if (on) nextMeteor = Math.min(nextMeteor, 0.3);
        },

        freeze(camera) {
            followEye(camera);
            mistMaterial.uniforms.time.value = 0;
            moveSmallThings(0, camera);
            watched = null;
            nod.rotation.set(0, 0, 0);
            meteors = [];
            if (showering) {
                for (let i = 0; i < 5; i++) launch(camera.rotation.y);
                meteors.forEach((meteor) => (meteor.age = meteor.life * 0.6));
            }
            drawMeteors();
        },

        dispose() {
            scene.traverse((object) => {
                object.geometry?.dispose();
                object.material?.dispose();
            });
        },
    };
}
