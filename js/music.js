// The RPG pages' sounds: the music that loops on a page (the music box on the philosophy page) and
// the short sounds played over it. One volume, set with the status bar's slider, serves them all,
// and the journey's music too, which YouTube's player plays (js/journey-music.js).

import { store } from './utils.js';

const VOLUME_KEY = 'rpgVolume';
const DEFAULT_VOLUME = 0.3;
export const FADE_MS = 600;
export const RESUME_MS = 1200; // how long the page must stay in view before paused music comes back

// Each sound as [Opus, MP3]: Opus is the smaller file; MP3 is the fallback for browsers that
// can't play it. The paths are written out whole because the build renames every file and can
// only rewrite paths it finds as they are (build.mjs).
const SOUNDS = {
    music: ['assets/audio/home-music-box.webm', 'assets/audio/home-music-box.mp3'],
    save: ['assets/audio/save-point.webm', 'assets/audio/save-point.mp3'],
};

export function audioSource(sound) {
    const canPlayOpus = new Audio().canPlayType('audio/webm; codecs="opus"');
    return SOUNDS[sound][canPlayOpus ? 0 : 1];
}

function loadVolume() {
    const saved = store.get(VOLUME_KEY, DEFAULT_VOLUME);
    return saved >= 0 && saved <= 1 ? saved : DEFAULT_VOLUME;
}

let volume = loadVolume(); // 0–1, set with the slider

/** The volume set with the slider, 0–1, for the short sounds to play at. */
export const currentVolume = () => volume;

// Kept for the lifetime of the page, so a track picks up where it was after a trip to another page.
const tracks = new Map(); // sound -> its <audio>, made the first time it plays
const playing = new Set(); // the tracks switched on, which follow the slider

/** The looped track for `sound`; null if it was never played, unless `create` makes it now. */
export function getTrack(sound, create = false) {
    if (create && !tracks.has(sound)) {
        const audio = new Audio(audioSource(sound));
        audio.loop = true;
        audio.volume = 0;
        audio.source = audio.src;
        tracks.set(sound, audio);
    }
    return tracks.get(sound) ?? null;
}

/**
 * Pauses `audio` and lets go of its file. A paused track that keeps its file keeps the phone's media
 * notification too (Chrome on Android: the page's title, a play button), on every page after it and
 * with the browser in the background. Where it was is kept, for reload() to pick up from.
 */
function release(audio) {
    audio.pause();
    if (!audio.hasAttribute('src')) return;
    audio.resumeAt = audio.currentTime;
    audio.removeAttribute('src');
    audio.load();
}

/** Gives a released track its file back, at the place it was let go. */
function reload(audio) {
    if (audio.hasAttribute('src') || !audio.source) return;
    audio.src = audio.source;
    audio.currentTime = audio.resumeAt ?? 0;
}

// Everything else that can be heard, for silenceAll: the short sounds of the page in view, and the
// ways to quiet a player of another kind (the journey's YouTube player) while it is on the page.
const shortSounds = new Set();
const silencers = new Set();

/** A short sound for a page, cut off when `signal` aborts, so it doesn't ring on into the next page. */
export function shortSound(sound, signal) {
    const audio = new Audio(audioSource(sound));
    audio.preload = 'auto';
    shortSounds.add(audio);
    signal.addEventListener('abort', () => {
        release(audio);
        shortSounds.delete(audio);
    });
    return audio;
}

/** Has `silence()` called by silenceAll, until the returned function is called. */
export function onSilence(silence) {
    silencers.add(silence);
    return () => silencers.delete(silence);
}

/**
 * Stops every sound at once. The pages stop their own music as they are left, with a fade; this is
 * the guard behind that, for a page without music and for a page put away (pagehide, js/main.js).
 * The music stays switched on: a page that has some starts it again when it is next in view.
 */
export function silenceAll() {
    tracks.forEach((audio) => {
        clearInterval(audio.fadeTimer);
        release(audio);
        audio.volume = 0; // so that it fades in when it returns
    });
    shortSounds.forEach((audio) => audio.pause()); // kept loaded: too short to be given a notification
    silencers.forEach((silence) => {
        try {
            silence();
        } catch {
            // A player that isn't ready yet isn't playing either
        }
    });
}

/**
 * Ramps a volume from `from` to `target`, calling `set(volume)` as it goes and `then()` at the end.
 * Returns the timer, for whatever overrides the fade (another fade, the slider) to clear.
 */
export function ramp(from, target, set, then = () => {}) {
    const start = performance.now();
    const timer = setInterval(() => {
        const progress = Math.min(1, (performance.now() - start) / FADE_MS);
        set(from + (target - from) * progress);
        if (progress < 1) return;
        clearInterval(timer);
        then();
    }, 30);
    return timer;
}

/** Ramps the volume to `target`, pausing once it reaches zero. */
function fade(audio, target) {
    clearInterval(audio.fadeTimer);
    audio.fadeTimer = ramp(audio.volume, target, (value) => (audio.volume = value), () => target === 0 && release(audio));
}

/**
 * Plays `sound` on a loop for a page, while it is switched on with `set(true)`, until `signal` aborts.
 * It fades in and out, stops at once in a hidden tab and fades back in once the page has stayed in
 * view a while, and fades out when the page is left. `beforePlay(audio)` runs each time it starts.
 */
export function playMusic(sound, signal, beforePlay = () => {}) {
    let on = false;
    // Browsers refuse to start audio until the visitor has interacted with the page, which is what
    // happens on a reload with the music left on. It then starts on the first click or key.
    let blocked = false; // on, but the browser hasn't let it start yet
    let resumeTimer = null;

    const start = () => {
        const audio = getTrack(sound, true);
        reload(audio);
        playing.add(audio);
        beforePlay(audio);
        audio.play().then(
            () => {
                blocked = false;
                // The track can take a while to start; by then the music may have been turned
                // off or the page left, and the fade-out from that is left to finish.
                if (on && !signal.aborted) fade(audio, volume);
            },
            (error) => (blocked = error.name === 'NotAllowedError'),
        );
    };

    const stop = () => {
        const audio = getTrack(sound);
        if (!audio) return;
        playing.delete(audio);
        fade(audio, 0);
    };

    const unblock = (event) => {
        // A key pressed on a button is followed by its click, which does the unblocking.
        if (event.type === 'keydown' && event.target.closest?.('button')) return;
        if (blocked && on) start();
    };
    // Capturing, so this runs before a music button sees the same click.
    document.addEventListener('click', unblock, { capture: true, signal });
    document.addEventListener('keydown', unblock, { capture: true, signal });

    // Don't keep playing in a hidden tab. A window covered by another one counts as hidden too, and
    // while it is covered the browser can report it visible for a moment now and then. So the music
    // stops at once, but only comes back, fading in, when the page has stayed in view for a while.
    document.addEventListener(
        'visibilitychange',
        () => {
            clearTimeout(resumeTimer);
            const audio = getTrack(sound);
            if (!on || !audio) return;
            if (document.hidden) {
                clearInterval(audio.fadeTimer);
                release(audio); // no notification either, to play it from with the page out of sight
                audio.volume = 0; // so that it fades in when it returns
                return;
            }
            resumeTimer = setTimeout(() => {
                if (on && !document.hidden) start();
            }, RESUME_MS);
        },
        { signal },
    );
    signal.addEventListener('abort', () => {
        clearTimeout(resumeTimer);
        if (on) stop();
    });

    return {
        /** Whether it is on but waits for the visitor's first click or key. */
        get blocked() {
            return blocked;
        },
        set(value) {
            on = value;
            if (on) start();
            else stop();
        },
    };
}

/**
 * Makes `slider` set the volume, with `readout` showing it as a percentage. `onChange(volume)` is told
 * of each change, for music played some other way.
 */
export function initVolumeSlider(slider, readout, onChange = () => {}) {
    // iOS keeps the volume in the visitor's own hands: scripts can't set it and it always reads 1,
    // so a slider would do nothing there.
    const probe = new Audio();
    probe.volume = 0.5;
    slider.hidden = readout.hidden = probe.volume !== 0.5;

    const show = () => {
        readout.textContent = `${slider.value}%`;
        slider.style.setProperty('--fill', `${slider.value}%`); // how far the bar is filled (css/styles.css)
    };
    slider.value = Math.round(volume * 100);
    show();
    slider.addEventListener('input', () => {
        volume = slider.value / 100;
        show();
        store.set(VOLUME_KEY, volume);
        playing.forEach((audio) => {
            clearInterval(audio.fadeTimer); // the slider overrides a fade in progress
            audio.volume = volume;
        });
        onChange(volume);
    });
}
