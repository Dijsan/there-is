import { mobileQuery, random, reducedMotionQuery, threshold } from './utils.js';
import { PIXEL } from './stars.js';

// Hottest to coolest. At night, the sky's star colours down to --blue-dark; over something that can
// be clicked, the interface's gold (--rpg-gold) and the night scene's lantern golds.
const RAMPS = {
    night: ['#ffffff', '#e6f2ff', '#a5d8ff', '#58a6ff', '#3178c6'],
    gold: ['#ffffff', '#fff6c2', '#ffe45c', '#b8962e', '#8a6a22'],
};
const FPS = 24; // it moves a whole art pixel at a time, a few times a second short of smooth, like a sprite
const REST = [5, -4]; // where it settles, in art pixels from the pointer's tip: up and right, clear of the arrow
const STIFFNESS = 120; // the pull towards that place...
const DAMPING = 13; // ...and how quickly its swing dies (a touch under critical, so it overshoots a little)
const WANDER_AFTER_S = 4; // left resting this long, it starts to drift about its place...
const WANDER = [1.6, 1.1]; // ...this many art pixels either way, a pixel at a time
// Its flame: bits of light given off from where it stands, flung back along its way and rising
const FLAME_RATE = 24; // given off each second while it rests...
const FLAME_PER_PIXEL = 1.4; // ...and for every art pixel it travels
const FLAME_LIFE = [0.35, 0.7];
const FLING = 0.3; // share of the star's speed a bit is thrown back with, so the tail streams behind
const RISE = 14; // how hard a bit of flame climbs, in art pixels a second, a second
const SPARK_CHANCE = 0.07; // now and then a spark instead, which floats off and blinks out
const SPARK_LIFE = [0.6, 1.1];
const PUFF_CHANCE = 0.05; // and now and then a puff of haze, which swells and thins away behind it
const PUFF_LIFE = [0.6, 1];
const BURST = 8; // the sparks a click throws out
const MAX_BITS = 120;
// Its light, the owner's choice (2026-12-02), as a wisp has it: a soft glow behind the pixels
const GLOW = { radius: 7, strength: 0.32 }; // round its body, in art pixels; a little stronger at the top of a breath
const BIT_GLOW = { radius: 2.5, strength: 0.14 }; // round young flame and sparks
const TWINKLE_S = 2.6; // one slow breath of its cross of light while it rests
const SPARKLE_S = 0.25; // the flourish a click gives it
const MAX_STEP_S = 0.05;
// A pointer quiet this long that then turns up this far off (CSS px) was away, not moving: no
// hand moves a mouse that far between two of its events
const COME_BACK_MS = 100;
const COME_BACK_PX = 120;
// Over the picture beside the hourglass it dives in: a crouch, a hop in an arc to the picture's
// middle and a ripple as it sinks in, and the picture turns to characters from there
// (js/ascii-image.js asks with a `star-dive` event and is told with `star-landed`). When the
// pointer leaves the picture the star pops back out and springs after it.
const CROUCH_S = 0.09;
const LEAP_S = [0.26, 0.48]; // the hop's time, longer the further it goes...
const LEAP_FAR = 40; // ...the longest from this many art pixels
const LEAP_ARC = 0.4; // how high it arcs, as a share of the distance, but at least...
const LEAP_MIN_ARC = 6; // ...this many art pixels
const SPLASH_S = 0.32;
const EMERGE_KICK = -34; // the upward throw it comes back out with, in art pixels a second

/**
 * A small star that keeps the pointer company on the philosophy page, a wisp of a flame: it trails
 * a little behind the arrow and settles just above it, its flame streaming behind it as it travels
 * and licking upwards while it rests, giving off a spark and a puff of haze now and then, in a soft
 * light of its own. Over anything that can be clicked it burns gold, the interface's colour for what
 * the pointer is on. Only for a mouse; it is drawn on its own canvas on <body> (fixed things there),
 * in art pixels on the stars' grid, the light and haze softly behind them (the owner's choice,
 * 2026-12-02). With reduced motion it sits still beside the arrow and moves only as the arrow does.
 */
export function initCursorStar(signal) {
    const canvas = document.createElement('canvas');
    canvas.className = 'cursor-star';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    const ctx = canvas.getContext('2d');

    let size = PIXEL; // screen pixels per art pixel, a whole number so the pixels keep hard edges
    let density = 1;
    // Sizing a canvas wipes it, so it is sized only when the window has really changed, and the
    // star drawn again at once rather than missing until its next step.
    const resize = () => {
        density = window.devicePixelRatio || 1;
        size = Math.max(1, Math.round(PIXEL * density));
        const width = Math.ceil((window.innerWidth * density) / size);
        const height = Math.ceil((window.innerHeight * density) / size);
        if (width === canvas.width && height === canvas.height) return;
        canvas.width = width;
        canvas.height = height;
        canvas.style.width = `${(width * size) / density}px`;
        canvas.style.height = `${(height * size) / density}px`;
        if (shown) draw();
    };

    // Positions are kept in art pixels (fractional while it moves); what is drawn is snapped.
    const toCell = (px) => (px * density) / size;
    const pointer = { x: 0, y: 0, clientX: 0, clientY: 0 };
    const star = { x: 0, y: 0, vx: 0, vy: 0 };
    let shown = false;
    let hot = false; // over something that can be clicked
    let recheck = false; // the page has scrolled under a pointer that hasn't moved
    let lastTarget = null;
    let clock = 0; // its own time, which only runs while it is drawn
    let lastTime = 0;
    let lastTick = -Infinity;
    let ticks = 0;
    let movedAt = 0;
    let lastMoveAt = -Infinity; // the last pointer event's time, on the page's clock (see `away`)
    let clickedAt = -Infinity;
    let bits = []; // its flame and sparks
    let owed = 0; // flame still to be given off, carried between steps
    let from = null; // where it stood at the last step
    let flicker = false;
    let frame = null;
    let mode = 'follow'; // or, diving into the picture: 'crouch', 'leap', 'splash', then 'inside'
    let modeAt = 0;
    let dive = null; // { container, from, time, arc } while it is diving or inside

    const still = () => reducedMotionQuery.matches;
    const ramp = () => (hot ? RAMPS.gold : RAMPS.night);
    const setMode = (next) => {
        mode = next;
        modeAt = clock;
    };

    // Where it goes in: the picture's middle, asked each step, as the page may scroll under it.
    const landing = () => {
        const box = dive.container.getBoundingClientRect();
        return { x: toCell(box.left + box.width / 2), y: toCell(box.top + box.height / 2) };
    };

    const onDiveAsked = (event) => {
        if (!shown || still() || mode !== 'follow') return; // nothing to dive with: it turns by itself
        event.preventDefault();
        dive = { container: event.target, from: null, time: 0, arc: 0 };
        dive.container.addEventListener('pointerleave', emerge, { signal });
        setMode('crouch');
        star.vx = star.vy = 0;
    };

    const endDive = () => {
        dive?.container.removeEventListener('pointerleave', emerge);
        dive = null;
        mode = 'follow';
    };

    // The pointer has left the picture. Gone in, the star pops back out of the picture's middle with
    // a throw upwards and springs after the pointer; still on its way, it simply turns back, its
    // speed kept.
    const emerge = () => {
        if (!dive) return;
        if (mode === 'splash' || mode === 'inside') {
            Object.assign(star, landing(), { vx: 0, vy: EMERGE_KICK });
            from = null;
            clickedAt = clock; // the click's turn of light, as it comes out
            for (let i = 0; i < BURST / 2; i++) {
                const angle = -Math.PI / 2 + random(-1.1, 1.1);
                bits.push(spark(star.x, star.y, Math.cos(angle) * random(6, 12), Math.sin(angle) * random(6, 12)));
            }
        }
        movedAt = clock;
        endDive();
    };

    const place = () => {
        star.x = pointer.x + REST[0];
        star.y = pointer.y + REST[1];
        star.vx = star.vy = 0;
        bits = [];
        from = null;
    };

    // Whether what lies under the pointer can be clicked: the page's own pointer cursor says so, and
    // only that. Being inside a button is not enough: a constellation's whole column is its button,
    // but only the figure in it takes a click, and only there does it show the pointer cursor.
    const isHot = (element) => !!element && getComputedStyle(element).cursor === 'pointer';

    const onMove = (event) => {
        if (event.pointerType !== 'mouse' || mobileQuery.matches) {
            hide();
            return;
        }
        // A pointer that went quiet and turns up far away was somewhere else in between (out of the
        // window, most likely, when its leaving went unnoticed): the star comes back beside it,
        // rather than flying the whole way across the page from where it was left.
        const away = event.timeStamp - lastMoveAt > COME_BACK_MS && Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY) > COME_BACK_PX;
        lastMoveAt = event.timeStamp;
        pointer.clientX = event.clientX;
        pointer.clientY = event.clientY;
        pointer.x = toCell(event.clientX);
        pointer.y = toCell(event.clientY);
        lastTarget = event.target;
        movedAt = clock;
        if (!shown || away) {
            shown = true;
            canvas.hidden = false;
            place();
            draw(); // at once, so not a frame of it shows where it was left
        }
        if (still()) {
            hot = isHot(lastTarget);
            place();
            draw();
        } else if (frame === null) {
            lastTime = 0;
            frame = requestAnimationFrame(step);
        }
    };

    const hide = () => {
        endDive();
        shown = false;
        canvas.hidden = true;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        cancelAnimationFrame(frame);
        frame = null;
    };

    const onScroll = () => {
        recheck = true;
        if (still() && shown) {
            lastTarget = document.elementFromPoint(pointer.clientX, pointer.clientY);
            hot = isHot(lastTarget);
            draw();
        }
    };

    const onDown = (event) => {
        if (event.pointerType !== 'mouse' || !shown || still() || mode !== 'follow') return;
        clickedAt = clock;
        for (let i = 0; i < BURST; i++) {
            const angle = (i / BURST) * Math.PI * 2 + random(-0.3, 0.3);
            const speed = random(10, 16);
            bits.push(spark(star.x, star.y, Math.cos(angle) * speed, Math.sin(angle) * speed));
        }
    };

    const spark = (x, y, vx, vy) => ({ x, y, vx, vy, age: 0, life: random(...SPARK_LIFE), spark: true, colors: ramp() });

    // The spring is worked out in small even steps, so it behaves the same at any frame rate.
    const simulate = (dt) => {
        if (mode !== 'follow') {
            dove();
            return;
        }
        // A star left waiting doesn't hold dead still: it drifts on a slow loop about its place.
        const waited = Math.min(1, Math.max(0, clock - movedAt - WANDER_AFTER_S));
        const tx = pointer.x + REST[0] + Math.sin(clock * 0.8) * WANDER[0] * waited;
        const ty = pointer.y + REST[1] + Math.sin(clock * 1.3) * WANDER[1] * waited;
        for (let left = dt; left > 0; left -= 1 / 240) {
            const h = Math.min(left, 1 / 240);
            star.vx += ((tx - star.x) * STIFFNESS - star.vx * DAMPING) * h;
            star.vy += ((ty - star.y) * STIFFNESS - star.vy * DAMPING) * h;
            star.x += star.vx * h;
            star.y += star.vy * h;
        }
    };

    /** The dive into the picture, by the clock: crouch, hop, sink in, and stay in. */
    const dove = () => {
        const at = landing();
        if (mode === 'crouch') {
            if (clock - modeAt < CROUCH_S) return;
            const distance = Math.hypot(at.x - star.x, at.y - star.y);
            dive.from = { x: star.x, y: star.y };
            dive.time = LEAP_S[0] + (LEAP_S[1] - LEAP_S[0]) * Math.min(1, distance / LEAP_FAR);
            dive.arc = Math.max(LEAP_MIN_ARC, distance * LEAP_ARC);
            setMode('leap');
        }
        if (mode === 'leap') {
            const t = (clock - modeAt) / dive.time;
            if (t < 1) {
                // Straight across at an even pace and up and down a parabola, as a thrown thing goes;
                // its speed is kept too, so its flame streams back along the arc.
                const { from: start, time, arc } = dive;
                star.x = start.x + (at.x - start.x) * t;
                star.y = start.y + (at.y - start.y) * t - 4 * arc * t * (1 - t);
                star.vx = (at.x - start.x) / time;
                star.vy = (at.y - start.y) / time - (4 * arc * (1 - 2 * t)) / time;
                return;
            }
            setMode('splash');
            // Where it went in, as a share of the picture's height: the turn spreads from there
            dive.container.dispatchEvent(new CustomEvent('star-landed', { detail: { y: 0.5 } }));
        }
        Object.assign(star, at, { vx: 0, vy: 0 });
        if (mode === 'splash' && clock - modeAt >= SPLASH_S) setMode('inside');
    };

    /** One step of its flame: new bits given off along the way it came, the old ones carried on. */
    const burn = (dt) => {
        const here = { x: star.x, y: star.y };
        const travelled = from ? Math.hypot(here.x - from.x, here.y - from.y) : 0;
        // Gone into the picture it gives off nothing more; what it gave off before burns out.
        if (mode === 'splash' || mode === 'inside') owed = 0;
        else owed += FLAME_RATE * dt + travelled * FLAME_PER_PIXEL;
        for (; owed >= 1; owed--) {
            if (bits.length >= MAX_BITS) {
                owed = 0;
                break;
            }
            // Somewhere along the way it came this step, so a quick move leaves no gaps
            const along = Math.random();
            const x = (from ? from.x + (here.x - from.x) * along : here.x) + random(-0.5, 0.5);
            const y = (from ? from.y + (here.y - from.y) * along : here.y) + random(-0.5, 0.5);
            const vx = -star.vx * FLING + random(-1.5, 1.5);
            const vy = -star.vy * FLING - random(3, 6);
            const roll = Math.random();
            if (roll < SPARK_CHANCE) bits.push(spark(x, y, vx, vy - 2));
            else if (roll < SPARK_CHANCE + PUFF_CHANCE) bits.push({ x, y, vx: vx * 0.5, vy: vy * 0.3, age: 0, life: random(...PUFF_LIFE), puff: true, colors: ramp() });
            else bits.push({ x, y, vx, vy, age: 0, life: random(...FLAME_LIFE), colors: ramp() });
        }
        from = here;
        // A spark or puff loses most of its throw within a second; flame keeps more of it, so a resting
        // flame climbs a few pixels above the star before it goes out.
        const drag = Math.pow(0.08, dt);
        const flameDrag = Math.pow(0.3, dt);
        bits = bits.filter((bit) => {
            bit.age += dt;
            if (bit.age >= bit.life) return false;
            const flame = !bit.spark && !bit.puff;
            bit.vx *= flame ? flameDrag : drag;
            bit.vy = bit.vy * (flame ? flameDrag : drag) - (bit.spark ? RISE * 0.15 : bit.puff ? RISE * 0.1 : RISE) * dt;
            // A spark wanders from side to side as it floats; flame licks a little the same way
            bit.vx += Math.sin(bit.age * (flame ? 14 : 9) + bit.life * 40) * (flame ? 4 : 6) * dt;
            bit.x += bit.vx * dt;
            bit.y += bit.vy * dt;
            return true;
        });
    };

    const step = (time) => {
        const dt = lastTime ? Math.min(MAX_STEP_S, Math.max(0, time - lastTime) / 1000) : 0;
        lastTime = time;
        clock += dt;
        simulate(dt);
        if (clock - lastTick >= 1 / FPS) {
            const stepped = Math.min(MAX_STEP_S * 2, clock - lastTick);
            lastTick = clock;
            ticks++;
            if (recheck) {
                recheck = false;
                lastTarget = document.elementFromPoint(pointer.clientX, pointer.clientY);
            }
            // Asked again every step, not only when the element under it changes: within one element
            // the cursor can change by itself (a figure that turns or drifts under a resting pointer).
            hot = isHot(lastTarget);
            flicker = Math.random() < 0.5;
            burn(stepped);
            draw();
        }
        frame = requestAnimationFrame(step);
    };

    const dot = (x, y, color, alpha = 1) => {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
    };

    // One soft round of light per colour, drawn once and then stamped at any size.
    const glows = new Map();
    const glow = (x, y, color, radius, alpha) => {
        if (!glows.has(color)) {
            const sprite = document.createElement('canvas');
            sprite.width = sprite.height = 32;
            const g = sprite.getContext('2d');
            const fill = g.createRadialGradient(16, 16, 0, 16, 16, 16);
            fill.addColorStop(0, color);
            fill.addColorStop(0.35, `${color}66`);
            fill.addColorStop(1, `${color}00`);
            g.fillStyle = fill;
            g.fillRect(0, 0, 32, 32);
            glows.set(color, sprite);
        }
        ctx.globalAlpha = alpha;
        ctx.drawImage(glows.get(color), x + 0.5 - radius, y + 0.5 - radius, radius * 2, radius * 2);
    };

    const CROSS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const DIAGONALS = [[1, 1], [-1, -1], [1, -1], [-1, 1]];

    const draw = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const colors = ramp();
        const x = Math.round(star.x);
        const y = Math.round(star.y);
        if (still()) {
            glow(x, y, colors[2], GLOW.radius, GLOW.strength);
            dot(x, y, colors[0]);
            for (const [dx, dy] of CROSS) dot(x + dx, y + dy, colors[2], 0.75);
            return;
        }
        // The light first, so the pixels stay crisp on top of it
        const breath = Math.sin(((clock - movedAt) / TWINKLE_S) * Math.PI * 2 - Math.PI / 2);
        for (const bit of bits) {
            const t = bit.age / bit.life;
            // A puff: a round of the coolest colour that swells as it rises and thins away
            if (bit.puff) glow(bit.x, bit.y, bit.colors[4], 1.5 + t * 3.5, 0.35 * (1 - t));
            else if (t < (bit.spark ? 0.6 : 0.4)) glow(bit.x, bit.y, bit.colors[2], BIT_GLOW.radius, BIT_GLOW.strength * (1 - t));
        }
        const sinking = mode === 'splash' ? Math.min(1, (clock - modeAt) / SPLASH_S) : mode === 'inside' ? 1 : 0;
        if (sinking < 1) glow(star.x, star.y, colors[2], GLOW.radius, GLOW.strength * (1 - sinking) * (1 + Math.max(0, breath) * 0.3));
        // The flame and sparks, oldest first, so the newest lie on top. A bit of flame cools down
        // the colours and breaks up as it goes, as the meteors' tails do; a young one is a tongue
        // two pixels tall. A spark stays bright and blinks before it goes out.
        for (const bit of bits) {
            if (bit.puff) continue; // drawn only as haze, above
            const t = bit.age / bit.life;
            const bx = Math.round(bit.x);
            const by = Math.round(bit.y);
            if (bit.spark) {
                if (t > 0.6 && (ticks + Math.round(bit.life * 10)) % 2) continue;
                dot(bx, by, bit.colors[t < 0.5 ? 0 : 2]);
                continue;
            }
            if (t > 0.45 && threshold(bx, by) < (t - 0.45) * 1.8) continue;
            const color = bit.colors[Math.min(4, 1 + Math.floor(t * 4))];
            const alpha = t < 0.6 ? 1 : Math.ceil((1 - t) * 6) / 4;
            dot(bx, by, color, Math.min(1, alpha));
            if (t < 0.3) dot(bx, by - 1, color, Math.min(1, alpha));
        }
        if (mode === 'inside') return;
        if (mode === 'splash') {
            // Sinking in: its cross drawn into its heart, which blinks out, and a ring of light that
            // spreads over the picture from where it went in and fades, as from a drop in water.
            if (sinking < 0.15) for (const [dx, dy] of CROSS) dot(x + dx, y + dy, colors[1]);
            if (sinking < 0.45 && (sinking < 0.25 || ticks % 2)) dot(x, y, colors[0]);
            const reach = 1 + Math.round(sinking * 5);
            const fade = 0.9 * (1 - sinking);
            for (const [dx, dy] of CROSS) dot(x + dx * reach, y + dy * reach, colors[Math.min(4, 1 + Math.floor(sinking * 3))], fade);
            const corner = Math.max(1, Math.round(reach * 0.7));
            for (const [dx, dy] of DIAGONALS) dot(x + dx * corner, y + dy * corner, colors[Math.min(4, 2 + Math.floor(sinking * 3))], fade * 0.8);
            return;
        }
        if (mode === 'crouch') {
            // Gathering itself for the hop: squat and wide, its top drawn in.
            dot(x, y, colors[0]);
            for (const dx of [-1, 1]) {
                dot(x + dx, y, colors[1]);
                dot(x + dx * 2, y, colors[2], 0.6);
            }
            dot(x, y + 1, colors[2]);
            return;
        }
        // Its body: a white heart in a small cross of light, whose top flickers up as a flame's tip.
        dot(x, y, colors[0]);
        for (const [dx, dy] of CROSS) dot(x + dx, y + dy, dy < 0 ? colors[1] : colors[2]);
        if (flicker) dot(x, y - 2, colors[2], 0.75);
        const sparkle = clock - clickedAt;
        if (sparkle < SPARKLE_S) {
            // A click: a turn of light, first a cross flung out, then its diagonals.
            const reach = 1 + Math.floor((sparkle / SPARKLE_S) * 3);
            const arms = sparkle < SPARKLE_S / 2 ? CROSS : DIAGONALS;
            for (const [dx, dy] of arms) {
                for (let r = 1; r <= reach; r++) dot(x + dx * r, y + dy * r, colors[r], r === reach ? 0.5 : 0.85);
            }
            return;
        }
        if (mode !== 'follow' || Math.hypot(star.vx, star.vy) > 4) return;
        // At rest it breathes, as the sky's big stars do: at the top of a slow breath its cross of
        // light reaches a pixel further.
        if (breath > 0.6) for (const [dx, dy] of CROSS) dot(x + dx * 2, y + dy * 2, colors[3], 0.6);
    };

    resize();
    window.addEventListener('resize', resize, { signal });
    window.addEventListener('scroll', onScroll, { passive: true, signal });
    document.addEventListener('pointermove', onMove, { signal });
    document.addEventListener('pointerdown', onDown, { signal });
    document.addEventListener('star-dive', onDiveAsked, { signal });
    // Gone with the pointer when it leaves the window, back where it comes in. A `pointerleave` on
    // the page alone was missed when the pointer went up into the browser's own bar, so a `mouseout`
    // to nothing (out of the window) and the window losing focus hide it too.
    document.documentElement.addEventListener('pointerleave', hide, { signal });
    document.addEventListener('mouseout', (event) => !event.relatedTarget && hide(), { signal });
    window.addEventListener('blur', hide, { signal });
    canvas.hidden = true;
    signal.addEventListener('abort', () => {
        cancelAnimationFrame(frame);
        canvas.remove();
    });
}
