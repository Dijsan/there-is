// Clicking a quote pops up a pixel-art portrait of whoever said it, in a frame like the
// dialogue box's. The quote names its picture with data-portrait (the file's path, written
// out whole so the build can rename it) and, where the source photo asks for it, a
// data-credit line with a data-credit-url to link it to.

const GAP = 12; // px between the quote and the portrait
const EDGE = 8; // px kept clear of the screen's edges
const DRIFT = 24; // px a quote may still move under its portrait (the end of a scroll glide) before it goes away

/** Runs on the quotes inside `main` until `signal` aborts. */
export function initPortraits(main, signal) {
    const quotes = [...main.querySelectorAll('.quote[data-portrait]')];
    const source = (quote) => quote.dataset.portrait;

    const pop = document.createElement('figure');
    pop.className = 'portrait-pop';
    pop.hidden = true;
    // The pictures are 56x70 pixels, shown three times that size with hard edges.
    pop.innerHTML = `
        <img alt="" width="56" height="70">
        <figcaption></figcaption>
        <a class="portrait-credit" target="_blank" rel="noopener"></a>`;
    document.body.append(pop);
    const image = pop.querySelector('img');
    const caption = pop.querySelector('figcaption');
    const credit = pop.querySelector('.portrait-credit');
    let shownFor = null; // the quote whose portrait is up
    let shownAt = null; // where that quote was on screen when it came up

    const hide = () => {
        pop.hidden = true;
        shownFor?.classList.remove('is-speaking'); // its key words go out (css/styles.css)
        shownFor = null;
    };

    // The page may still be gliding to a stop when a quote is clicked, so scrolling only takes
    // the portrait away once the quote has really moved.
    const hideIfMoved = () => {
        if (!shownFor) return;
        const { left, top } = shownFor.getBoundingClientRect();
        if (Math.hypot(left - shownAt.left, top - shownAt.top) > DRIFT) hide();
    };

    const show = (quote) => {
        const name = quote.querySelector('.attribution').textContent.replace(/^[\s—-]+/, '');
        image.src = source(quote);
        image.alt = `Pixel-art portrait of ${name}`;
        caption.textContent = name;
        credit.textContent = quote.dataset.credit ?? '';
        credit.href = quote.dataset.creditUrl ?? '';
        credit.hidden = !quote.dataset.credit;
        pop.hidden = false;
        shownFor?.classList.remove('is-speaking');
        shownFor = quote;
        quote.classList.add('is-speaking');

        // Above the quote and centred on it, or below when there is no room above; always on screen.
        const anchor = (shownAt = quote.getBoundingClientRect());
        const { offsetWidth: width, offsetHeight: height } = pop;
        const centred = anchor.left + anchor.width / 2 - width / 2;
        const above = anchor.top - height - GAP;
        const fitsAbove = above >= EDGE;
        pop.style.left = `${Math.max(EDGE, Math.min(centred, window.innerWidth - width - EDGE))}px`;
        pop.style.top = `${fitsAbove ? above : Math.min(anchor.bottom + GAP, window.innerHeight - height - EDGE)}px`;
        pop.classList.toggle('is-below', !fitsAbove); // it grows out of the side the quote is on

        // Replay the pop for every portrait, not only the first.
        pop.style.animation = 'none';
        void pop.offsetWidth;
        pop.style.animation = '';
    };

    quotes.forEach((quote) => {
        new Image().src = source(quote); // fetched ahead, so the portrait is there on the first click
        quote.addEventListener('click', () => (shownFor === quote ? hide() : show(quote)), { signal });
    });

    // It goes away on a click anywhere else, on Escape, and when the quote moves from under it.
    document.addEventListener(
        'click',
        (event) => {
            if (!event.target.closest('.quote[data-portrait], .portrait-pop')) hide();
        },
        { signal },
    );
    document.addEventListener('keydown', (event) => event.key === 'Escape' && hide(), { signal });
    window.addEventListener('scroll', hideIfMoved, { capture: true, passive: true, signal }); // the page or the quote strip
    window.addEventListener('resize', hide, { signal });
    signal.addEventListener('abort', () => pop.remove());
}
