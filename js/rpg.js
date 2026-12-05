// A light RPG layer for the philosophy page: a status bar (level, wisdom, music), a
// dialogue box that narrates what you find, a hourglass you can CHECK, a save point,
// a first-visit tour that introduces all of it, and at the last level a journey beyond the page.

import { createDialogue } from './dialogue.js';
import { currentVolume, getTrack, initVolumeSlider, playMusic, shortSound } from './music.js';
import { DISCOVERIES, finishedTour, found, JOURNEY_LEVEL, journeyProgress, levelFor, SAVE_KEY, totalExp, tourDone } from './progress.js';
import { goTo, mobileQuery, preloadPageCode, store, THREE_URL, watchInView } from './utils.js';

const MUSIC_KEY = 'rpgMusic'; // whether the visitor left the music on

const JOURNEY_URL = '/journey';


// Shown one step at a time on the first visit; each waits for a click. `target` is a
// selector for what the step points at; `invites` is a discovery the step asks the visitor
// to make, which from then on can be made while the tour is still running.
const TOUR = [
    { text: '* Welcome, traveller.\n* This page is a small journey.\n* Click this box to continue.' },
    {
        text: '* This is your status.\n* Finding things on this page earns WISDOM and raises your LV.',
        target: '.rpg-level, .rpg-wisdom',
    },
    {
        text: '* Press ♪ to hear the music box.\n* The slider sets its volume.',
        target: '.rpg-music, .rpg-volume',
    },
    {
        text: '* Some things can be CHECKED.\n* Click the hourglass when you are ready.',
        target: '.ascii-figure-section .ascii-content-wrapper',
        invites: 'hourglass',
    },
    {
        text: '* Words can be listened to.\n* Some of them shine.\n* Hover over a quote, or tap it.',
        target: '.quotes-container',
        invites: 'quotes',
    },
    { text: '* Further down, a golden star marks a SAVE POINT.\n* Use it, or your progress is lost when you leave.' },
    { text: '* That is all.\n* The path is yours now.' },
];

// The journey (journey.html), offered in the status bar once the last level is reached.
const JOURNEY_TEXT = {
    opens: '* A road you have never seen opens beyond the hill.\n* JOURNEY has been added to your status.',
    question: '* The night is long, and the road runs on past the hill.\n* Will you take the journey?',
    later: '* Another time, then.\n* The road will wait.',
};

let musicOn = store.get(MUSIC_KEY, false) === true;
let audioContext = null; // the music is played through it so that it can be listened to (see listenTo)
let analyser = null;
let spectrum = null;
let gestured = false; // whether the visitor has clicked or pressed a key yet (see listenTo)
let journeyWarmedUp = false; // whether what the journey needs has been asked for yet (see warmUpJourney)

// The parts of the music's spectrum that are told apart, as analyser bins from low notes to
// high: roughly 0.2–0.7, 0.7–1.6, 1.6–3.5 and 3.5–8.5 kHz, where a music box does its ringing.
const BANDS = [
    [1, 4],
    [4, 9],
    [9, 19],
    [19, 46],
];
const levels = BANDS.map(() => 0);



/**
 * Plays `audio` through an analyser, so the scroll indicator can move to it (see musicLevels).
 * Left out on phones, where the indicator isn't shown, and where Web Audio isn't available.
 * Only ever called from a click or key press: a context made before the visitor has interacted
 * starts suspended, and music routed through it would play unheard. Until then the music plays
 * directly. It is safe to call again; a window that was phone-sized gets its analyser once it isn't.
 */
function listenTo(audio) {
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (audioContext || !AudioContext || mobileQuery.matches) return;
    try {
        audioContext = new AudioContext();
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;
        spectrum = new Uint8Array(analyser.frequencyBinCount);
        audioContext.createMediaElementSource(audio).connect(analyser).connect(audioContext.destination);
    } catch {
        analyser = null; // the music plays as it did without one
    }
}

/**
 * How loud the music is at this moment in each of the BANDS, low to high, as 0–1 values.
 * Null while there is nothing to hear. The array is reused from call to call.
 */
export function musicLevels() {
    const music = getTrack('music');
    if (!analyser || !music || music.paused) return null;
    analyser.getByteFrequencyData(spectrum);
    BANDS.forEach(([from, to], band) => {
        let sum = 0;
        for (let bin = from; bin < to; bin++) sum += spectrum[bin];
        levels[band] = sum / (to - from) / 255;
    });
    return levels;
}

/**
 * Adds the RPG interface for `main` until `signal` aborts.
 * `scrollTo(element, onArrive)` brings an element into view, or the top of the page for `null`,
 * and calls `onArrive` once it is there (used by the tour).
 * Returns `discover(id)`, to be called each time the visitor finds one of the DISCOVERIES.
 */
export function initRpg(main, signal, scrollTo) {
    const dialogue = createDialogue(signal);
    const { say } = dialogue;
    const dialog = dialogue.element;
    // The way out of the tour, beside the box's "continue" arrow
    dialog
        .querySelector('.rpg-dialog-footer')
        .insertAdjacentHTML('afterbegin', '<button class="rpg-dialog-skip" type="button">SKIP TOUR</button>');

    const ui = document.createElement('div');
    ui.className = 'rpg-ui';
    ui.innerHTML = `
        <div class="rpg-hud">
            <span class="rpg-level"></span>
            <span class="rpg-wisdom">
                <span class="rpg-label">WISDOM</span>
                <span class="rpg-bar"><span class="rpg-bar-fill"></span></span>
                <span class="rpg-exp"></span>
            </span>
            <button class="rpg-music" type="button"></button>
            <input class="rpg-volume" type="range" min="0" max="100" step="5" aria-label="Music volume">
            <span class="rpg-volume-value"></span>
            <button class="rpg-journey" type="button" aria-label="Journey" hidden><span class="rpg-journey-label">Journey</span></button>
        </div>`;
    ui.prepend(dialog);
    document.body.append(ui);

    const musicButton = ui.querySelector('.rpg-music');
    const volumeSlider = ui.querySelector('.rpg-volume');
    const volumeValue = ui.querySelector('.rpg-volume-value');
    const journeyButton = ui.querySelector('.rpg-journey');

    const renderHud = () => {
        const { level, exp, maxExp } = journeyProgress();
        ui.querySelector('.rpg-level').textContent = `LV ${level}`;
        ui.querySelector('.rpg-exp').textContent = `${exp}/${maxExp}`;
        ui.querySelector('.rpg-bar-fill').style.width = `${(exp / maxExp) * 100}%`;
        musicButton.textContent = `♪ ${musicOn ? 'ON' : 'OFF'}`;
        musicButton.setAttribute('aria-pressed', musicOn);
        musicButton.setAttribute('aria-label', musicOn ? 'Turn music off' : 'Turn music on');
        journeyButton.hidden = level < JOURNEY_LEVEL;
    };

    // --- Discoveries ---

    let touring = !tourDone; // discoveries are locked from the tour's start until the page is back at rest
    const invited = new Set(); // ...apart from those a tour step has asked for by then
    const passedDuringTour = new Map(); // id -> element scrolled past while the tour was running
    // When the tour ends, the pointer is left wherever the dialogue box was, with the page moving
    // under it. Until the visitor really moves it, taps or presses a key, what it rests on or a
    // stray extra click finds nothing (see settleAfterTour).
    let settling = false;

    // Once the tour is over and the page is back at rest, a glow reads through the quotes' key words
    // (.is-beckoning), each quote's until it is pointed at or tapped on this visit, found before or not.
    const quotes = [...main.querySelectorAll('.quote')];
    const unheard = new Set(quotes);
    const beckon = () =>
        quotes.forEach((quote) => quote.classList.toggle('is-beckoning', !touring && unheard.has(quote)));
    quotes.forEach((quote) => {
        const hear = () => {
            if (touring || settling) return;
            unheard.delete(quote);
            beckon();
        };
        quote.addEventListener('mouseenter', hear, { signal });
        quote.addEventListener('click', hear, { signal });
    });
    // The wave only runs while the quotes are on screen, so nothing is restyled unseen (css/styles.css).
    const quotesContainer = main.querySelector('.quotes-container');
    watchInView(quotesContainer, signal, (visible) => quotesContainer.classList.toggle('is-in-view', visible));

    /**
     * Narrates a discovery every time it happens; the wisdom is only awarded the first time.
     * `element` is given for discoveries made by scrolling to something, which is reported once per visit.
     */
    const told = {}; // id -> how many times a discovery with several things to say has spoken

    const discover = (id, element) => {
        const { exp, duringTour } = DISCOVERIES[id];
        if (settling && !element && !duringTour) return;
        // Nothing is found during the tour before the tour asks for it, so brushing past a
        // quote on the way to the dialogue box doesn't use up a discovery. What was scrolled
        // past is found on the next visit to it once the tour is over.
        if (touring && !duringTour && !invited.has(id)) {
            if (element) passedDuringTour.set(id, element);
            return;
        }
        // During the tour the message becomes a step of its own, right after the current one.
        const options = tourDone ? {} : { sticky: true, next: true };
        let { text } = DISCOVERIES[id];
        if (Array.isArray(text)) {
            // One thing at a time: while any of its lines is up or waiting, checking again adds nothing.
            if (dialogue.isSpeaking((said) => text.includes(said))) return;
            told[id] = (told[id] ?? -1) + 1;
            text = text[told[id] % text.length];
        }
        if (!exp || found.has(id)) {
            say(text, options);
            return;
        }

        const levelBefore = levelFor(totalExp());
        found.add(id);
        const level = levelFor(totalExp());
        renderHud();
        say(`${text}\n* WISDOM +${exp}.${level > levelBefore ? ` Your LV rose to ${level}!` : ''}`, options);
        if (level >= JOURNEY_LEVEL && levelBefore < JOURNEY_LEVEL) offerJourney();
    };

    main.querySelector('.ascii-figure-section .ascii-art').addEventListener('click', () => discover('hourglass'));

    const saveSound = shortSound('save', signal);

    main.querySelector('.save-point').addEventListener('click', () => {
        saveSound.volume = currentVolume(); // follows the slider, whether or not the music is on
        saveSound.currentTime = 0; // restart it if it is still ringing from the last click
        saveSound.play().catch(() => {});
        discover('save');
        store.set(SAVE_KEY, [...found]);
    });

    // --- Tour ---

    /** Ends the tour and takes the visitor back to the top, so the page is found from top to bottom. */
    const finishTour = () => {
        if (tourDone) return;
        finishedTour();
        settling = true;
        // A discovery still waiting to be narrated was queued as a tour step; it is an ordinary message now.
        dialogue.unstickQueue();
        // What sits behind the dialogue box and the status bar doesn't count as in view.
        const covered = Math.max(0, Math.round(window.innerHeight - dialog.getBoundingClientRect().top));
        // Discoveries stay locked until the page has arrived back at the top.
        scrollTo(null, () => {
            touring = false;
            beckon();
            watchPassed(covered);
            settleAfterTour();
        });
    };

    /** Ends `settling` at the visitor's first deliberate move once the page is back at rest. */
    const settleAfterTour = () => {
        const stop = new AbortController();
        const settle = () => {
            settling = false;
            stop.abort();
        };
        signal.addEventListener('abort', () => stop.abort());
        const options = { capture: true, signal: stop.signal };
        // Content moving under a still mouse sends pointer events without any movement in them.
        window.addEventListener('pointermove', (event) => (event.movementX || event.movementY) && settle(), options);
        // A tap or pen press is meant; a mouse click without a move first is the stray one.
        window.addEventListener('pointerdown', (event) => event.pointerType !== 'mouse' && settle(), options);
        // Captured, as the quotes and the hourglass stop their Enter and Space from going further.
        window.addEventListener('keydown', settle, options);
    };

    /** Finds what was scrolled past during the tour: now if it is in view, otherwise when it is scrolled to. */
    const watchPassed = (covered) => {
        passedDuringTour.forEach((element, id) => {
            // Never ask for more clearance than the page leaves below the element when scrolled to its
            // very end, or something near the bottom could not be found at all.
            const { bottom } = element.getBoundingClientRect();
            const roomBelow = document.documentElement.scrollHeight - window.scrollY - bottom;
            const clearance = Math.max(0, Math.min(covered, Math.floor(roomBelow)));
            const observer = new IntersectionObserver(
                ([entry]) => {
                    if (!entry.isIntersecting) return;
                    observer.disconnect();
                    discover(id);
                },
                { rootMargin: `0px 0px -${clearance}px 0px`, threshold: 0.1 },
            );
            observer.observe(element);
            signal.addEventListener('abort', () => observer.disconnect());
        });
        passedDuringTour.clear();
    };

    const startTour = () => {
        let highlighted = [];
        TOUR.forEach(({ text, target, invites }, index) => {
            say(text, {
                sticky: true,
                onEnter() {
                    if (invites) invited.add(invites);
                    if (!target) return;
                    highlighted = [...document.querySelectorAll(target)];
                    highlighted.forEach((element) => element.classList.add('rpg-highlight'));
                    if (!ui.contains(highlighted[0])) scrollTo(highlighted[0]); // the status bar is always in view
                },
                onLeave() {
                    highlighted.forEach((element) => element.classList.remove('rpg-highlight'));
                    if (index === TOUR.length - 1) finishTour();
                },
            });
        });
    };

    dialog.querySelector('.rpg-dialog-skip').addEventListener('click', (event) => {
        event.stopPropagation(); // not a click on the box itself
        dialogue.dropSticky();
        finishTour();
        dialogue.next();
    });

    // --- Journey ---

    /** Announces the JOURNEY button, pointing it out while the message is up. */
    const offerJourney = () => {
        say(JOURNEY_TEXT.opens, {
            onEnter: () => journeyButton.classList.add('rpg-highlight'),
            onLeave: () => journeyButton.classList.remove('rpg-highlight'),
        });
        window.barba?.prefetch(JOURNEY_URL);
    };

    /**
     * Fetches what the journey needs while the visitor makes up their mind, so it is there when they
     * arrive. Once in the life of the page: the preload stays in <head> across page moves.
     */
    const warmUpJourney = () => {
        if (journeyWarmedUp) return;
        journeyWarmedUp = true;
        window.barba?.prefetch(JOURNEY_URL);
        const preload = document.createElement('link');
        preload.rel = 'modulepreload';
        preload.href = THREE_URL;
        document.head.append(preload);
        // The journey page's own code too, fetched but not run until the page opens (js/main.js)
        preloadPageCode('journey');
    };


    journeyButton.addEventListener('click', () => {
        warmUpJourney();
        dialogue.ask(JOURNEY_TEXT.question, ['Yes', 'No'], (answer) => {
            if (answer === 0) goTo(JOURNEY_URL);
            else say(JOURNEY_TEXT.later, { next: true });
        });
    });

    // --- Music ---

    // The music is played through the analyser once the visitor has clicked or pressed a key (see
    // listenTo). Added before the player's own listeners, so it runs first when a click lets the
    // music start.
    const noteGesture = () => {
        gestured = true;
        const music = getTrack('music');
        if (music) listenTo(music);
        if (audioContext?.state === 'suspended') audioContext.resume().catch(() => {});
    };
    document.addEventListener('click', noteGesture, { capture: true, signal });
    document.addEventListener('keydown', noteGesture, { capture: true, signal });

    const player = playMusic('music', signal, (music) => {
        if (gestured) listenTo(music);
        audioContext?.resume().catch(() => {});
    });

    const setMusic = (on) => {
        musicOn = on;
        store.set(MUSIC_KEY, on);
        player.set(on);
        renderHud();
    };

    musicButton.addEventListener('click', () => {
        // This click is what lets the saved music start (see playMusic); it shouldn't also turn it off.
        if (player.blocked) return;
        setMusic(!musicOn);
        if (musicOn) discover('music');
    });

    initVolumeSlider(volumeSlider, volumeValue);
    signal.addEventListener('abort', () => ui.remove());

    // --- Start ---

    renderHud();
    beckon();
    if (musicOn) player.set(true);
    if (!tourDone) {
        startTour();
    } else {
        say(
            found.size > 0
                ? `* Welcome back, traveller.\n* LV ${levelFor(totalExp())}. Your path continues.`
                : '* A quiet path of thought lies ahead.\n* Look around. Check things.',
        );
    }

    return discover;
}
