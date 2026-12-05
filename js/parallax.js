import { mobileQuery, rafThrottle, reducedMotionQuery } from './utils.js';
import { setStarParallax } from './stars.js';

// The nearest stars move up by this share of the distance scrolled; farther ones by less (js/stars.js).
const STAR_PARALLAX = 0.2;

// The title lags behind the scroll by this share of the distance scrolled, as if set further back.
const TITLE_LAG = 0.3;
const MAX_LAG = 90; // px the title may fall behind, at most

/**
 * Gives the philosophy page depth while it scrolls, until `signal` aborts: the stars drift and
 * the title recedes. The rest of the content scrolls normally.
 * Off for visitors who prefer reduced motion; on mobile only the stars move.
 *
 * It sets the `translate` property, not `transform`, so it adds to the page's entrance animation
 * instead of fighting it.
 */
export function initParallax(main, signal) {
    if (reducedMotionQuery.matches) return;

    const title = main.querySelector('#title');

    const update = () => {
        if (signal.aborted) return;
        const scrollY = window.scrollY;
        // Eases into the limit rather than stopping dead at it.
        const lag = MAX_LAG * Math.tanh((scrollY * TITLE_LAG) / MAX_LAG);
        title.style.translate = mobileQuery.matches ? '' : `0 ${lag.toFixed(1)}px`;
    };

    setStarParallax(STAR_PARALLAX); // the star field reads the scroll itself, every frame it draws
    const scheduleUpdate = rafThrottle(update);
    window.addEventListener('scroll', scheduleUpdate, { passive: true, signal });
    window.addEventListener('resize', scheduleUpdate, { signal });
    mobileQuery.addEventListener('change', scheduleUpdate, { signal });
    update();

    signal.addEventListener('abort', () => {
        setStarParallax(0); // the star field is behind every page
        title.style.translate = '';
    });
}
