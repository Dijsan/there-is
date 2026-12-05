// The journey: a walk at night along the road from the hill where the stars fall, through the
// sleeping town to the lookout beyond it, offered by the philosophy page at the last level
// (js/rpg.js). The world (js/journey-world.js) is drawn small, a third of the screen's size (finer
// still, and averaged down to that, so far-off things don't flicker); a second pass snaps every
// pixel to the night palette with the same ordered dithering as the pixel
// scenes, and the stylesheet scales the picture up with hard edges, so it is pixel art like the rest.
// The walk goes by itself while the dialogue box says what is passed, to music played by YouTube's
// player in the music box (js/journey-music.js); it waits at the tree until that music has begun.

import { createDialogue } from '../dialogue.js';
import { BELL_TOWER, buildWorld, DETAIL, LOOKOUT_Z, MOON_DIRECTION, PALETTE, roadX, roadY, START_Z } from '../journey-world.js';
import { addMusicBox } from '../journey-music.js';
import { FADE_MS } from '../music.js';
import { JOURNEY_LEVEL, journeyProgress } from '../progress.js';
import { PIXEL, setStarsPaused } from '../stars.js';
import { goTo, rafThrottle, reducedMotionQuery, THREE_URL } from '../utils.js';

const BACK_URL = '/philosophy';
const FPS = 20; // a picture this often, sprite-like, as the pixel scenes move
const EYE = 1.6; // how high the eyes are above the road
const MAX_STEP = 0.1; // s: a longer wait between frames (a hidden tab) counts as this, so the walk never jumps
// The vignette: how much darker the corners get, and where it begins and reaches that (0 is the
// middle, 1 the corners). It begins near the middle and deepens slowly, enough to be seen at the edges.
const VIGNETTE = 0.55;
const VIGNETTE_FROM = 0.2;
const VIGNETTE_TO = 1.1;
// How far apart the fine pixels under one pixel may be and still count as a blend, to be dithered,
// rather than an edge (see snapToPalette)
const EDGE_SPREAD = 0.06;
// On a screen held upright the picture is drawn from the lower part of a frame this many times its
// height, which lifts what is ahead from the middle of the screen to 30% of the way down
const UPRIGHT_FRAME = 1.4;
// A phone held upright: the music box joins the stack at the foot of the screen and the picture is
// lifted clear of it. MANUAL: the same query is in css/styles.css (.journey-player); change both.
const stackedQuery = window.matchMedia('(max-width: 768px) and (orientation: portrait)');
const LOADING_LINE_MS = 700; // how long the library may take before the box says something
// Where the walk waits for its music, by the tree before it sets off, and for how long at most (s)
// before it goes on in silence: an ad, a slow start, or a tap the visitor never gives.
const HOLD_AT = 5;
const HOLD_LIMIT = 20;
// When the star falls that whoever sits under the tree watches (s), after the first thing said and
// before the walk waits for its music, while the tree and the sky over it are in view
const WATCHED_STAR_AT = 2.8;

// The walk: a while by the tree looking at the moon, then down the road to the lookout, easing
// into its pace and out of it. Seconds from the start.
const WALK = { start: 9, end: 131, ease: 3 };
// Where the eyes are tipped, as [seconds, degrees up]: level at first, at the tree and the moon over
// it, a little down to the road, down at the river before the bridge, up at the bell tower's clock as
// it is passed, and back up at the sky at the end, the hills still in sight.
const LOOK_UP = [
    [0, 4],
    [6, 4],
    [11, 3],
    [43, 3],
    [48, -7],
    [54, -7],
    [58, 3],
    [66, 3],
    [71, 12],
    [79, 12],
    [85, 3],
    [126, 3],
    [134, 20],
];
// How far the eyes turn from the road to the bell tower as it is passed, 0–1
const GLANCE = [
    [66, 0],
    [71, 0.75],
    [79, 0.75],
    [85, 0],
];
// What is said along the way, as the walk reaches it. From the lookout on, the stars fall in a shower.
const BEATS = [
    { at: 1.5, text: '* Someone sits under the tree, counting the stars that fall.\n* You leave them to it, and take the road down.' },
    { at: 24, text: '* Fields of dark grass, and not a sound in them.' },
    { at: 48, text: '* The river carries the stars along with it.' },
    { at: 62, text: '* The town is asleep.\n* A few windows are still lit.' },
    { at: 72, text: '* The bell tower keeps their time.' },
    { at: 104, text: '* Past the last house, the road climbs again.' },
    { at: 127, text: '* At the top of the hill, the whole sky opens.', shower: true },
    { at: 137, text: "* Every one of them is somebody's wish.", shower: true },
];
const END = { at: 147, text: '* The journey goes on.\n* For now, rest here.', shower: true };
const CLOSED_TEXT = '* The road beyond the hill is closed.\n* Reach LV 5 on the path of thought to open it.';
const CANNOT_DRAW_TEXT = "* The night is too dark to see the road here.\n* This browser can't draw it.";
const WAIT_TEXT = '* The music is on its way...';
const TAP_TEXT = '* Press the music box to hear the night.';

const MOON_YAW = Math.atan2(-MOON_DIRECTION[0], -MOON_DIRECTION[2]);

const smoothstep = (from, to, x) => {
    const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
    return t * t * (3 - 2 * t);
};

/** The value of `keys` ([seconds, value], in order) at `seconds`, eased from one to the next. */
function between(keys, seconds) {
    const next = keys.findIndex(([at]) => at > seconds);
    if (next === -1) return keys.at(-1)[1];
    if (next === 0) return keys[0][1];
    const [from, start] = keys[next - 1];
    const [to, end] = keys[next];
    return start + (end - start) * smoothstep(from, to, seconds);
}

/** How far down the road the walk has come at `seconds`. */
function walkedAt(seconds) {
    const length = START_Z - LOOKOUT_Z;
    const time = WALK.end - WALK.start;
    const pace = length / (time - WALK.ease); // between easing in and easing out
    const t = Math.min(time, Math.max(0, seconds - WALK.start));
    if (t < WALK.ease) return (pace * t * t) / (2 * WALK.ease);
    if (t > time - WALK.ease) return length - (pace * (time - t) ** 2) / (2 * WALK.ease);
    return pace * (t - WALK.ease / 2);
}

let controller = null;

export async function init() {
    controller = new AbortController();
    const { signal } = controller;
    document.body.classList.add('journey-page');
    document.documentElement.classList.add('journey-open'); // nothing on this page scrolls (css/styles.css)

    const dialogue = createDialogue(signal);
    const ui = document.createElement('div');
    ui.className = 'rpg-ui';
    ui.append(dialogue.element);
    document.body.append(ui);
    // Gone from sight at once on leaving, but kept a moment, as the music box in it fades the music out
    // (js/journey-music.js); removing it at once would cut the music off. A class, not an inline
    // `visibility`: an open dialogue box sets its own and would stay on screen (css/styles.css).
    signal.addEventListener('abort', () => {
        ui.classList.add('is-leaving');
        ui.inert = true;
        setTimeout(() => ui.remove(), FADE_MS + 100);
    });

    // Only the progress made on this visit, or saved at the save point, opens the road.
    if (journeyProgress().level < JOURNEY_LEVEL) {
        dialogue.ask(CLOSED_TEXT, ['Go back'], () => goTo(BACK_URL));
        return;
    }
    const cannotDraw = () => dialogue.ask(CANNOT_DRAW_TEXT, ['Go back'], () => goTo(BACK_URL));
    const music = addStatusBar(ui, signal);

    const loading = setTimeout(() => dialogue.say('* The road takes shape in the dark...'), LOADING_LINE_MS);
    let THREE;
    try {
        THREE = await import(THREE_URL);
    } catch {
        if (!signal.aborted) cannotDraw();
        return;
    } finally {
        clearTimeout(loading);
    }
    if (signal.aborted) return;

    // Outside <main>, which the page transitions move: it would carry a fixed canvas along with it.
    const canvas = document.createElement('canvas');
    canvas.className = 'journey-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
    signal.addEventListener('abort', () => canvas.remove());
    setStarsPaused(true); // the star field behind is covered by the picture from here on
    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
    } catch {
        cannotDraw();
        return;
    }
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // see ColorManagement in js/journey-world.js

    const world = buildWorld(THREE);
    // Nothing is nearer than a few hand's breadths, and starting the view there keeps the depth test
    // precise far off, where surfaces lie close together
    const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 1000);
    camera.rotation.order = 'YXZ'; // turn, then tip up or down
    // Drawn DETAIL times finer than the picture's pixels, each of which the palette pass makes from
    // the fine ones under it (see DETAIL in js/journey-world.js)
    const target = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const snap = snapToPalette(THREE, target);

    const draw = () => {
        renderer.setRenderTarget(target);
        renderer.render(world.scene, camera);
        renderer.setRenderTarget(null);
        renderer.render(snap.scene, snap.camera);
    };

    // The picture is a third of the screen's size in each direction (as the stars' pixels are, see
    // js/stars.js), and as big as a whole number of its pixels; the stylesheet stretches it without smoothing.
    const still = reducedMotionQuery.matches;
    const resize = () => {
        const width = Math.ceil(window.innerWidth / PIXEL);
        const height = Math.ceil(window.innerHeight / PIXEL);
        renderer.setSize(width, height, false);
        target.setSize(width * DETAIL, height * DETAIL);
        world.resize(height * DETAIL);
        canvas.style.width = `${width * PIXEL}px`;
        canvas.style.height = `${height * PIXEL}px`;
        // A screen held upright sees as much of the road. On a phone held upright the picture is also
        // lifted (the view's middle drawn 30% of the way down, not halfway), so the sky, the tree and
        // whoever sits under it stay clear of the music box and dialogue box stacked at its foot: it
        // is drawn from the lower part of a taller frame, whose proportions the camera takes.
        const lifted = stackedQuery.matches;
        camera.fov = lifted ? 90 : width < height ? 75 : 60;
        camera.aspect = width / (lifted ? height * UPRIGHT_FRAME : height);
        if (lifted) camera.setViewOffset(width, height * UPRIGHT_FRAME, 0, height * (UPRIGHT_FRAME - 1), width, height);
        else camera.clearViewOffset();
        camera.updateProjectionMatrix();
        if (still) draw();
    };
    window.addEventListener('resize', rafThrottle(resize), { signal });
    resize();

    // --- The walk ---

    let seconds = 0; // how far into the walk it is
    const place = () => {
        const z = START_Z - walkedAt(seconds);
        const walking = !still && seconds > WALK.start && seconds < WALK.end;
        const bob = walking && Math.floor(seconds * 2) % 2 ? 0.05 : 0; // two steps a second
        const x = roadX(z) + 0.5;
        camera.position.set(x, roadY(z) + EYE + bob, z);
        const roadYaw = Math.atan2(x - roadX(z - 8), 8);
        const towerYaw = Math.atan2(x - BELL_TOWER.x, z - BELL_TOWER.z);
        let yaw = MOON_YAW + (roadYaw - MOON_YAW) * smoothstep(6, 11, seconds);
        yaw += (towerYaw - yaw) * between(GLANCE, seconds);
        camera.rotation.set((between(LOOK_UP, seconds) * Math.PI) / 180, yaw, 0);
    };

    const offerEnd = () => dialogue.ask(END.text, ['Walk again', 'Go back'], (answer) => (answer === 0 ? restart() : goTo(BACK_URL)));

    let restart;
    if (!still) {
        let told = 0; // how many of the BEATS have been said
        let last = null;
        let sinceDrawn = 0;
        let clock = 0; // time on the page, for what moves by itself while the walk waits
        let held = true; // waiting at the tree for the music
        let heldFor = 0;
        let waitLine = null; // what the box last said about the wait
        let starWatched = false;

        /** Holds the walk at HOLD_AT until the music has begun, it is off or gone, or the wait runs out. */
        const waitForMusic = (step) => {
            const { status } = music;
            if (['playing', 'off', 'failed'].includes(status) || heldFor > HOLD_LIMIT) {
                held = false;
                music.point(false);
                return;
            }
            if (seconds < HOLD_AT) return;
            seconds = HOLD_AT;
            heldFor += step;
            const line = status === 'blocked' ? TAP_TEXT : WAIT_TEXT;
            if (line !== waitLine) dialogue.say(line);
            waitLine = line;
            music.point(status === 'blocked');
        };

        let frame = requestAnimationFrame(function step(now) {
            frame = requestAnimationFrame(step);
            const elapsed = last === null ? 0 : Math.min(MAX_STEP, (now - last) / 1000);
            last = now;
            sinceDrawn += elapsed;
            if (sinceDrawn < 1 / FPS) return;
            seconds += sinceDrawn;
            clock += sinceDrawn;
            if (held) waitForMusic(sinceDrawn);
            for (; told < BEATS.length && seconds >= BEATS[told].at; told++) {
                if (BEATS[told].shower) world.shower(true);
                dialogue.say(BEATS[told].text);
            }
            if (told === BEATS.length && seconds >= END.at) {
                told++;
                offerEnd();
            }
            place();
            if (!starWatched && seconds >= WATCHED_STAR_AT) {
                starWatched = true;
                world.watchStar(camera);
            }
            world.update(clock, sinceDrawn, camera);
            draw();
            sinceDrawn = 0;
        });
        signal.addEventListener('abort', () => cancelAnimationFrame(frame));
        restart = () => {
            seconds = 0;
            told = 0;
            starWatched = false;
            world.shower(false);
        };
    } else {
        // For visitors who prefer less motion the walk doesn't move: each thing said is a still of
        // where it is said, and a click goes on to the next. The music doesn't hold anything up; if it
        // waits for a tap, the music box is pointed out until the music has begun, or is off or gone.
        const watch = setInterval(() => {
            const { status } = music;
            music.point(status === 'blocked');
            if (['playing', 'off', 'failed'].includes(status)) clearInterval(watch);
        }, 500);
        signal.addEventListener('abort', () => clearInterval(watch));
        const stills = [...BEATS, END];
        const show = (index) => {
            const beat = stills[index];
            seconds = beat.at + 3;
            world.shower(Boolean(beat.shower));
            place();
            world.freeze(camera);
            draw();
            if (beat === END) offerEnd();
            else dialogue.say(beat.text, { sticky: true, onLeave: () => show(index + 1) });
        };
        restart = () => show(0);
        show(0);
    }

    signal.addEventListener('abort', () => {
        world.dispose();
        snap.dispose();
        target.dispose();
        renderer.dispose();
        renderer.forceContextLoss(); // gives the drawing context back now, not whenever the browser collects it
    });
}

export function cleanup() {
    controller?.abort();
    document.body.classList.remove('journey-page');
    document.documentElement.classList.remove('journey-open');
    setStarsPaused(false);
}

/** The status bar, with the way back, and the music box. Returns the music box (js/journey-music.js). */
function addStatusBar(ui, signal) {
    const hud = document.createElement('div');
    hud.className = 'rpg-hud';
    hud.innerHTML = `
        <span class="rpg-level">Journey</span>
        <button class="journey-leave" type="button">Leave</button>`;
    ui.append(hud);
    hud.querySelector('.journey-leave').addEventListener('click', () => goTo(BACK_URL));
    // Just above the status bar: on phones it stays there, below the dialogue box, over the ground
    // rather than the sky; wider screens lift it to the top corner (css/styles.css)
    return addMusicBox(signal, (box) => hud.before(box));
}

/**
 * The second pass: makes each pixel of the picture from the DETAIL by DETAIL fine ones drawn under it
 * in `target`, as the nearest colour of the palette to their average. Where that lies between two
 * colours it is one or the other by the 4x4 pattern the pixel scenes dither with (threshold in
 * js/utils.js), so blends become stippled steps rather than smooth ones; but where the fine pixels
 * differ, at an edge or under something thinner than a pixel, it is only ever the nearest. Such a
 * pixel's shade then steps steadily as the edge moves across it, where a dithered one, or one drawn
 * from a single fine pixel, would blink on and off as the view pans: the shimmer far off.
 */
function snapToPalette(THREE, target) {
    const geometry = new THREE.BufferGeometry(); // one triangle that covers the screen
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const material = new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
            picture: { value: target.texture },
            palette: { value: PALETTE.map((hex) => new THREE.Color(hex)) },
        },
        vertexShader: `
            varying vec2 spot;
            void main() {
                spot = uv;
                gl_Position = vec4(position.xy, 0.0, 1.0);
            }`,
        fragmentShader: `
            uniform sampler2D picture;
            uniform vec3 palette[${PALETTE.length}];
            varying vec2 spot;
            const float BAYER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
            void main() {
                // The average of the DETAIL by DETAIL fine pixels this one covers, and how far apart
                // they are: an edge or something thinner than a pixel, or a blend
                ivec2 corner = ivec2(gl_FragCoord.xy) * ${DETAIL};
                vec3 color = vec3(0.0);
                vec3 darkest = vec3(1.0);
                vec3 lightest = vec3(0.0);
                for (int y = 0; y < ${DETAIL}; y++) {
                    for (int x = 0; x < ${DETAIL}; x++) {
                        vec3 fine = texelFetch(picture, corner + ivec2(x, y), 0).rgb;
                        color += fine;
                        darkest = min(darkest, fine);
                        lightest = max(lightest, fine);
                    }
                }
                color /= ${DETAIL * DETAIL}.0;
                bool edge = distance(darkest, lightest) > ${EDGE_SPREAD.toFixed(2)};
                vec3 nearest = palette[0];
                vec3 next = palette[0];
                float nearestGap = 1e9;
                float nextGap = 1e9;
                for (int i = 0; i < ${PALETTE.length}; i++) {
                    vec3 difference = palette[i] - color;
                    float gap = dot(difference, difference);
                    if (gap < nearestGap) {
                        next = nearest;
                        nextGap = nearestGap;
                        nearest = palette[i];
                        nearestGap = gap;
                    } else if (gap < nextGap) {
                        next = palette[i];
                        nextGap = gap;
                    }
                }
                ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
                float limit = (BAYER[cell.y * 4 + cell.x] + 0.5) / 16.0;
                float share = sqrt(nearestGap) / (sqrt(nearestGap) + sqrt(nextGap) + 1e-6);
                // An edge takes the nearest colour, so as it moves across the pixel its shade steps
                // steadily; a blend is dithered
                vec3 chosen = share > limit && !edge ? next : nearest;
                // A vignette: the picture darkens towards its edges and most in the corners. It is
                // laid over the finished pixels, after the palette, so it shades them smoothly
                // rather than coming out as a stippled pattern; the one soft gradient on the site,
                // the owner's choice (2026-10-24).
                vec2 fromMiddle = (spot - 0.5) * 2.0;
                float away = length(fromMiddle * vec2(0.85, 1.0)) / length(vec2(0.85, 1.0));
                float shade = 1.0 - ${VIGNETTE.toFixed(2)} * smoothstep(${VIGNETTE_FROM.toFixed(2)}, ${VIGNETTE_TO.toFixed(2)}, away);
                gl_FragColor = vec4(chosen * shade, 1.0);
            }`,
    });
    const quad = new THREE.Mesh(geometry, material);
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    return {
        scene,
        camera: new THREE.Camera(),
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}
