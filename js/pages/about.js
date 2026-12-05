import { buildIn } from '../build-in.js';
import { pageUncovered } from '../transitions.js';
import { mobileQuery, rafThrottle, reducedMotionQuery, safely, store } from '../utils.js';

let controller = null;

export function init(main) {
    controller = new AbortController();
    const { signal } = controller;

    const nav = main.querySelector('.about-nav');
    const links = [...nav.querySelectorAll('.about-nav-link')];
    const sections = [...main.querySelectorAll('.about-section')];

    // On desktop the page is put together by cursors once it is in view (js/build-in.js); the
    // stylesheet keeps what they build hidden until then. Phones keep the plain rise. A first page
    // the stylesheet already showed (js/main.js), or a visitor who prefers less motion, gets the
    // page as it is.
    const shownAlready = document.documentElement.classList.contains('first-page-shown');
    if (mobileQuery.matches) {
        main.classList.add('is-built');
        anime({
            targets: sections,
            opacity: [0, 1],
            translateY: [20, 0],
            duration: 700,
            easing: 'easeOutExpo',
            delay: anime.stagger(90, { start: 100 }),
        });
    } else if (shownAlready || reducedMotionQuery.matches) {
        main.classList.add('is-built');
    } else {
        // The first visit of the day gets the whole build; after that it comes calm: the boxes are
        // there from the start and are filled where they stand, which is easier on the eyes on a
        // page visited again and again. The day is the visitor's own (local midnight).
        // However the build ends, even by failing, the page is left showing.
        const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD
        const calm = store.get('aboutBuilt', null) === today;
        store.set('aboutBuilt', today);
        pageUncovered()
            .then(() => !signal.aborted && safely('about build-in', () => buildIn(main, { signal, calm })))
            .finally(() => main.classList.add('is-built'));
    }

    const list = nav.querySelector('.about-nav-list');
    const back = list.querySelector('.about-nav-back'); // pinned at the left of the phone bar (css/styles.css)
    const pageTop = (section) => section.getBoundingClientRect().top + window.scrollY;
    // The chapter picked from the nav stays highlighted, wherever the page ends up, until the visitor scrolls on.
    let chosen = null;
    let chosenY = 0; // where the page scrolls to for it
    let chosenGap = Infinity; // how far from there the page was at the last look
    let current = null;
    let currentLink = null;

    // On phones the nav is a bar that scrolls sideways; keep the current chapter in sight there,
    // centred in the room right of the way back and the gap after it.
    const centre = () => {
        if (!currentLink || list.scrollWidth <= list.clientWidth) return;
        const pinned = (back?.offsetWidth ?? 0) + (parseFloat(getComputedStyle(list).columnGap) || 0);
        const linkLeft = currentLink.getBoundingClientRect().left - list.getBoundingClientRect().left - list.clientLeft + list.scrollLeft;
        const centred = linkLeft - pinned - (list.clientWidth - pinned - currentLink.offsetWidth) / 2;
        list.scrollTo({ left: centred, behavior: reducedMotionQuery.matches ? 'auto' : 'smooth' });
    };

    const update = () => {
        // Moving away from the chosen chapter by any means hands the highlight back to the scroll position.
        if (chosen) {
            const gap = Math.abs(window.scrollY - chosenY);
            if (gap > chosenGap + 1) chosen = null;
            else chosenGap = gap;
        }

        // The current chapter follows how far down the page the visitor is: the first at the top
        // and the last by the end, however much of the page fits on the screen. A reading point
        // travels from the top of the first chapter to the bottom of the last, and the chapter
        // it has reached is current.
        const reach = document.documentElement.scrollHeight - window.innerHeight;
        const progress = reach > 0 ? Math.min(1, window.scrollY / reach) : 0;
        const start = pageTop(sections[0]);
        const end = sections.at(-1).getBoundingClientRect().bottom + window.scrollY;
        const readingPoint = start + progress * (end - start);
        const active = chosen ?? sections.findLast((section) => pageTop(section) <= readingPoint) ?? sections[0];
        if (active === current) return;
        current = active;

        currentLink = links.find((link) => link.hash === `#${active.id}`);
        links.forEach((link) => link.classList.toggle('active-indicator', link === currentLink));
        centre();
    };
    const scheduleUpdate = rafThrottle(update);
    update();
    window.addEventListener('scroll', scheduleUpdate, { passive: true, signal });
    // A new width (a phone turned round) moves the bar under the same chapter, so centre it again.
    window.addEventListener(
        'resize',
        rafThrottle(() => {
            update();
            centre();
        }),
        { signal },
    );

    // Scroll to chapters ourselves so the hash never reaches the URL or Barba's link handling.
    nav.addEventListener('click', (event) => {
        const link = event.target.closest('.about-nav-link');
        if (!link) return;
        event.preventDefault();
        event.stopPropagation();
        chosen = main.querySelector(link.hash);
        const reach = document.documentElement.scrollHeight - window.innerHeight;
        const stopAbove = parseFloat(getComputedStyle(chosen).scrollMarginTop) || 0;
        chosenY = Math.min(Math.max(0, pageTop(chosen) - stopAbove), Math.max(0, reach));
        chosenGap = Infinity;
        chosen.scrollIntoView({ block: 'start' }); // glides, unless the visitor prefers reduced motion (css/styles.css)
        update();
    });
}

export function cleanup() {
    controller?.abort();
}
