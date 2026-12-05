import { mobileQuery, rafThrottle, reducedMotionQuery } from './utils.js';
import { musicLevels } from './rpg.js';
import { PIXEL } from './stars.js';

const MOVE_DURATION = 0.6;
const SINK_DURATION = 0.4;
const SINK_DISTANCE = 50;

// The star moves a whole pixel at a time, on the stars' grid
const snap = (value) => Math.round(value / PIXEL) * PIXEL;

// The tail: three pixels behind the star, drawn from how fast it is going. Still, they hide behind
// it; moving, the first sits just past the star's point and the others follow at a gap that grows
// with the speed, in whole pixels, up to TAIL_GAP.
const TAIL_START = 4 * PIXEL; // px from the star's middle to the first tail pixel
const TAIL_GAP = 2 * PIXEL; // px between tail pixels at speed
const TAIL_SPEED = 3; // px per 1/60 s at which the tail is fully drawn out
const TAIL_SETTLE = 0.25; // share of the way the tail's speed follows the star's, per 1/60 s

// How the star and its tail answer the music: each takes one band of it, the star the low notes.
const SWELL = 0.4; // how much larger it gets on its band's loudest notes
const SWELL_STEPS = 3; // ...in this many steps, as a sprite changes size, not smoothly
// The next three are per 1/60 s and are scaled to the time each frame really took, so the dots
// move the same on any display.
const ATTACK = 0.3; // share of the way a dot moves towards a louder level...
const RELEASE = 0.04; // ...and towards a quieter one: it swells with a note and settles slowly
const PEAK_DECAY = 0.999; // how slowly a band's sense of "loud" follows the music getting quieter
const PEAK_FLOOR = 0.15; // quietest level still treated as "loud", so near-silence isn't blown up
const CALM = '#ffffff'; // white, as the rest of the interface...
const BRIGHT = '#ffe45c'; // ...and its gold, at full swell

/**
 * Drives the scroll progress on the left edge until `signal` aborts: a pixel star that falls down
 * the viewport as the page is read, its tail (the other three "dots") trailing it while it moves.
 * It hides at the top of the page and sinks out of view at the bottom. While the music box plays
 * it and its tail swell with it, in steps.
 */
export function initScrollIndicator(signal) {
    const container = document.getElementById('scroll-circle-container');
    const dots = container.querySelectorAll('.scroll-circle-dot');
    const [star, ...tail] = dots;
    let sunk = false;

    const update = () => {
        if (signal.aborted || mobileQuery.matches) return;

        const scrollTop = window.scrollY;
        const scrollable = document.documentElement.scrollHeight - window.innerHeight;
        const atBottom = scrollable > 0 && scrollTop >= scrollable - 1;
        if (atBottom && sunk) return; // already out of view

        const progress = scrollable > 0 ? Math.min(1, Math.max(0, scrollTop / scrollable)) : 0;
        const y = progress * (window.innerHeight - dots[0].offsetHeight);
        const rising = sunk; // coming back up from the bottom: reappear a little faster
        sunk = atBottom;

        gsap.to(container, {
            opacity: atBottom || scrollTop <= 1 ? 0 : 1,
            duration: atBottom ? SINK_DURATION : rising ? 0.2 : 0.3,
            ease: 'none',
            overwrite: 'auto',
        });
        gsap.to(star, {
            ...(atBottom
                ? { y: y + SINK_DISTANCE, duration: SINK_DURATION, ease: 'power1.in' }
                : { y, duration: MOVE_DURATION * (rising ? 0.8 : 1), ease: 'power2.out' }),
            modifiers: { y: (value) => `${snap(parseFloat(value))}px` },
            overwrite: 'auto',
        });
    };

    gsap.set(container, { opacity: 0 });
    gsap.set(dots, { y: 0 });

    const scheduleUpdate = rafThrottle(update);
    scheduleUpdate();
    window.addEventListener('scroll', scheduleUpdate, { passive: true, signal });
    window.addEventListener('resize', scheduleUpdate, { signal });

    // Each band is measured against its own recent loudest, so the dots move as much at a low
    // volume as at a high one; squaring keeps them resting between notes.
    const swell = [...dots].map(() => 0);
    const peaks = swell.map(() => PEAK_FLOOR);
    const tint = gsap.utils.interpolate(CALM, BRIGHT);
    // quickSetter takes no shorthands, so "scale" is set as its two halves
    const setScaleX = [...dots].map((dot) => gsap.quickSetter(dot, 'scaleX'));
    const setScaleY = [...dots].map((dot) => gsap.quickSetter(dot, 'scaleY'));
    const setColor = [...dots].map((dot) => gsap.quickSetter(dot, 'backgroundColor'));
    const setTailY = tail.map((dot) => gsap.quickSetter(dot, 'y', 'px'));
    let lastY = 0;
    let speed = 0; // px per 1/60 s, smoothed; negative while the star rises

    // One loop for the tail and the music, on GSAP's ticker: it runs just after the star's tween has
    // moved it, so the tail is never a frame behind the star.
    const tick = (time, deltaTime) => {
        if (mobileQuery.matches) return; // hidden on phones
        const frames = Math.min(6, deltaTime / (1000 / 60)); // how many 1/60 s this frame covers
        const still = reducedMotionQuery.matches;

        const starY = gsap.getProperty(star, 'y');
        const moved = frames > 0 ? (starY - lastY) / frames : 0;
        lastY = starY;
        speed += (moved - speed) * (1 - (1 - TAIL_SETTLE) ** frames);
        const drawn = still ? 0 : Math.min(1, Math.abs(speed) / TAIL_SPEED); // 0 still, 1 at speed
        const gap = snap(drawn * TAIL_GAP);
        tail.forEach((_, i) => {
            const behind = drawn < 0.15 ? 0 : TAIL_START + i * gap; // still: tucked behind the star
            setTailY[i](starY - Math.sign(speed) * behind);
        });

        const levels = still ? null : musicLevels();
        dots.forEach((dot, i) => {
            const level = levels?.[i] ?? 0;
            peaks[i] = Math.max(PEAK_FLOOR, level, peaks[i] * PEAK_DECAY ** frames);
            const target = (level / peaks[i]) ** 2;
            const before = swell[i];
            if (before < 0.001 && target < 0.001) return; // at rest
            swell[i] = before + (target - before) * (1 - (1 - (target > before ? ATTACK : RELEASE)) ** frames);
            const step = Math.round(swell[i] * SWELL_STEPS) / SWELL_STEPS;
            setScaleX[i](1 + step * SWELL);
            setScaleY[i](1 + step * SWELL);
            setColor[i](tint(step));
        });
    };
    gsap.ticker.add(tick);

    signal.addEventListener('abort', () => {
        gsap.ticker.remove(tick);
        gsap.killTweensOf([container, ...dots]);
        gsap.set(dots, { scale: 1, clearProps: 'backgroundColor' });
    });
}
