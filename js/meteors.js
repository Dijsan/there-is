import { random, reducedMotionQuery, threshold } from './utils.js';
import { PIXEL } from './stars.js';

// Head to tail, in the night scene's star colours: white-hot, then paler blue, then the blue
const COLORS = ['#ffffff', '#e6f2ff', '#a5d8ff', '#58a6ff'];
const PAIR_CHANCE = 0.15; // a second meteor a moment after the first, close beside it and running parallel...
const PAIR_GAP = [30, 80]; // ...this many px to one side of its path
const PAIR_DELAY_MS = [150, 500];
const SPACING_MS = 1000; // a new meteor waits until the sky is clear, and then this long
const RETRY_MS = 400; // how often a waiting meteor looks again
const FIREBALL_CHANCE = 0.05; // a rare slower, brighter one with a longer tail
const FLARE = 0.15; // share of its life a meteor takes to light up...
const BURN_OUT = 0.3; // ...and to fade away at the end

/** One meteor travelling along `heading`, starting somewhere in the upper part of the sky. */
function createMeteor(canvas, heading, scale) {
    const fireball = Math.random() < FIREBALL_CHANCE;
    const angle = heading + random(-0.06, 0.06); // meteors of one shower run almost parallel
    const speed = (fireball ? random(450, 650) : random(600, 1100)) * scale;
    const life = fireball ? random(1.2, 1.6) : random(0.5, 1);
    return {
        x: random(0, canvas.width),
        y: random(0, canvas.height * 0.55),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        fireball,
        tail: speed * (fireball ? 0.4 : 0.2),
        travelled: 0,
        life,
        initialLife: life,
        maxOpacity: fireball ? 1 : random(0.6, 0.95),
    };
}

/**
 * Runs a meteor shower on `canvas` until `signal` aborts.
 * Pauses while the tab is hidden, and stays away when the visitor prefers reduced motion.
 * Returns a function that turns a star flying out of the night scene into a meteor (see `flyOn`).
 */
export function startMeteorShower(canvas, signal) {
    if (reducedMotionQuery.matches) return () => {};

    const ctx = canvas.getContext('2d');
    // Every meteor of this visit falls the same way, 20°–50° below horizontal, like a real shower.
    const slant = random(Math.PI / 9, Math.PI / 3.6);
    const heading = Math.random() < 0.5 ? slant : Math.PI - slant;
    let meteors = [];
    let scale = 1; // slows meteors down on small screens, so they don't cross them in a blink
    let frameId = null;
    let showerTimer = null;
    let pairTimer = null;
    let clearedAt = -Infinity; // when the last meteor left the sky
    let lastTime = 0;

    const resize = () => {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        scale = Math.min(1, Math.max(0.5, Math.hypot(canvas.width, canvas.height) / 1600));
    };

    /**
     * The second of a pair: it sets off from beside where `first` did, on exactly its course and at
     * nearly its speed, so the two read as one pair and not as two meteors that happened to meet.
     */
    const addPartner = (first) => {
        if (frameId === null || !meteors.includes(first)) return; // alone, it would be one too soon after
        const speed = Math.hypot(first.vx, first.vy);
        const [ax, ay] = [first.vx / speed, first.vy / speed];
        const side = random(...PAIR_GAP) * (Math.random() < 0.5 ? -1 : 1);
        const partnerSpeed = speed * random(0.9, 1.1);
        const life = random(0.5, 1);
        meteors.push(Object.assign(createMeteor(canvas, heading, scale), {
            x: first.startX - ay * side,
            y: first.startY + ax * side,
            vx: ax * partnerSpeed,
            vy: ay * partnerSpeed,
            fireball: false,
            tail: partnerSpeed * 0.2,
            life,
            initialLife: life,
        }));
    };

    /** One meteor at a time: while one is still in the sky, or has only just gone, it waits its turn. */
    const scheduleNext = (delay = random(2000, 7000)) => {
        showerTimer = setTimeout(() => {
            if (meteors.length || performance.now() - clearedAt < SPACING_MS) {
                scheduleNext(RETRY_MS);
                return;
            }
            const first = createMeteor(canvas, heading, scale);
            Object.assign(first, { startX: first.x, startY: first.y });
            meteors.push(first);
            if (Math.random() < PAIR_CHANCE) pairTimer = setTimeout(() => addPartner(first), random(...PAIR_DELAY_MS));
            scheduleNext();
        }, delay);
    };

    /** Moves and draws one meteor; returns false once it has burnt out or left the canvas, tail and all. */
    const drawMeteor = (meteor, dt) => {
        meteor.x += meteor.vx * dt;
        meteor.y += meteor.vy * dt;
        meteor.travelled += Math.hypot(meteor.vx, meteor.vy) * dt;
        meteor.life -= dt;
        if (meteor.life <= 0) return false;

        // Flares up quickly, holds, then burns out, in a few steps of brightness rather than a fade.
        const age = 1 - meteor.life / meteor.initialLife;
        const opacity = meteor.maxOpacity * Math.min(1, meteor.lit ? 1 : age / FLARE, (1 - age) / BURN_OUT);
        ctx.globalAlpha = Math.ceil(opacity * 4) / 4;

        // A line of square pixels on the stars' grid, drawn as the night scene draws a falling star:
        // white at the head, bluer down the tail, whose far end breaks up. The tail grows out of the
        // point where the meteor appeared. A fireball's pixels are twice the size.
        const size = meteor.fireball ? PIXEL * 2 : PIXEL;
        const speed = Math.hypot(meteor.vx, meteor.vy);
        const steps = Math.floor(Math.min(meteor.tail, meteor.travelled) / size);
        for (let i = steps; i >= 0; i--) {
            const gx = Math.round((meteor.x - (meteor.vx / speed) * i * size) / size);
            const gy = Math.round((meteor.y - (meteor.vy / speed) * i * size) / size);
            const share = i / Math.max(1, steps); // 0 at the head, 1 at the tail's end
            if (share > 0.5 && threshold(gx, gy) < (share - 0.5) * 2) continue;
            ctx.fillStyle = COLORS[i === 0 ? 0 : Math.min(COLORS.length - 1, 1 + Math.floor(share * (COLORS.length - 1)))];
            ctx.fillRect(gx * size, gy * size, size, size);
        }
        ctx.globalAlpha = 1;

        return (
            meteor.x > -meteor.tail &&
            meteor.x < canvas.width + meteor.tail &&
            meteor.y > -meteor.tail &&
            meteor.y < canvas.height + meteor.tail
        );
    };

    /**
     * Carries a star flying out of the night scene (js/night-watch.js) on as one of the shower's
     * meteors: from its head at (`x`, `y`), on its course and at its speed, in screen pixels, already
     * alight, its tail reaching back along the way it came for as far as it has `travelled`. It
     * never waits its turn, so a click always shows; the shower waits for it instead.
     */
    const flyOn = ({ x, y, vx, vy, travelled }) => {
        if (frameId === null) return;
        const meteor = createMeteor(canvas, Math.atan2(vy, vx), 1);
        meteors.push(Object.assign(meteor, { x, y, vx, vy, fireball: false, tail: Math.hypot(vx, vy) * 0.2, travelled, maxOpacity: 1, lit: true }));
    };

    const frame = (time) => {
        const dt = lastTime ? (time - lastTime) / 1000 : 0;
        lastTime = time;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        // After a long gap (throttled tab), skip a frame rather than teleporting every meteor.
        if (dt < 0.5 && meteors.length) {
            meteors = meteors.filter((meteor) => drawMeteor(meteor, dt));
            if (!meteors.length) clearedAt = time;
        }

        frameId = requestAnimationFrame(frame);
    };

    const pause = () => {
        cancelAnimationFrame(frameId);
        clearTimeout(showerTimer);
        clearTimeout(pairTimer); // or a pair's second could still turn up just as the shower starts again
        frameId = null;
    };

    const resume = () => {
        if (frameId !== null) return;
        lastTime = 0;
        frameId = requestAnimationFrame(frame);
        scheduleNext();
    };

    resize();
    if (!document.hidden) resume();

    window.addEventListener('resize', resize, { signal });
    document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()), { signal });
    signal.addEventListener('abort', () => {
        pause();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    });
    return flyOn;
}
