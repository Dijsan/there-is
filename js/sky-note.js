// A note scribbled in the empty sky on the left of the philosophy page, between the mountain and
// the key, on screens wide enough for the constellations (min-width 1600px, see .sky-note in
// css/styles.css). The owner's choice (2026-10-25): the site's one handwritten line, in the hand
// the visitor's own system writes in, tilted a little to the left as a note in a margin would be.
// It isn't there until the page has been read to its end: then it is written out, left to right,
// in steps, and stays for the visit. With reduced motion it is simply there once the end is reached.

import { rafThrottle, watchInView } from './utils.js';

/** Adds the note to `main`, level with the foot of the night scene, until `signal` aborts. */
export function addSkyNote(main, signal) {
    const note = document.createElement('p');
    note.className = 'sky-note';
    // The words are written out on their own box, as wide as they are, so each step of the
    // writing (css/styles.css) uncovers some of them rather than the empty column round them
    const words = document.createElement('span');
    words.textContent = "that's just it.";
    note.append(words);
    main.append(note);

    // The night scene's offsetParent is `main`, so its offsetTop is its place there
    const scene = main.querySelector('.night-watch');
    const place = () => {
        note.style.top = `${scene.offsetTop + scene.offsetHeight - note.offsetHeight / 2}px`;
    };
    const resizes = new ResizeObserver(place);
    resizes.observe(main);
    signal.addEventListener('abort', () => resizes.disconnect());

    // Written once the page has been scrolled to its end and the note is on screen, whichever
    // comes last: a short screen can reach the end with the note above it
    let readToEnd = false;
    let inView = false;
    const write = () => {
        if (readToEnd && inView) note.classList.add('is-written');
    };
    const ends = new AbortController();
    signal.addEventListener('abort', () => ends.abort());
    const checkEnd = rafThrottle(() => {
        const room = document.documentElement.scrollHeight - window.innerHeight;
        if (window.scrollY < room - 4) return;
        readToEnd = true;
        ends.abort();
        write();
    });
    window.addEventListener('scroll', checkEnd, { passive: true, signal: ends.signal });
    checkEnd();
    watchInView(note, signal, (visible) => {
        inView = visible;
        write();
    });
}
