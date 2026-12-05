// The journey's music: "Night" from the Rune Factory 5 soundtrack, played by YouTube's own player
// in a small framed box, the music box. YouTube's terms want the player seen and at least 200 px
// square, so it is shown, not hidden; the box gives it the status bar's music button and volume.
// It fades in and out, stops in a hidden tab, and tells the walk (js/pages/journey.js) whether the
// track itself is playing yet: an ad or a slow start, or a browser that needs a tap on the player
// first (an iPhone), keeps the walk waiting for it at the tree. The box can be folded away to a small
// tab, to see the whole sky; as the player may not play unseen, the music pauses while it is folded.

import { currentVolume, initVolumeSlider, onSilence, ramp, RESUME_MS } from './music.js';
import { loadScript, store } from './utils.js';

const VIDEO = 'RaxTH7vPs-Q'; // "Night [Rune Factory 5 Soundtrack]", uploaded by DisgruntledGoblin
// Its length, in seconds. What plays first at another length is an ad: YouTube's player doesn't say
// so itself, and this is the sign it gives, so it is a best guess.
const TRACK_SECONDS = 186;
const API_URL = 'https://www.youtube.com/iframe_api'; // allowed in the CSP (netlify.toml)
const PLAYER_HOST = 'https://www.youtube-nocookie.com'; // the player without YouTube's tracking cookies
const MUSIC_KEY = 'journeyMusic'; // whether the visitor turned the journey's music off (it starts on)
const FOLD_KEY = 'journeyPlayerFolded'; // whether the visitor folded the music box away
const START_MS = 1500; // how long a start may take before it counts as refused by the browser

// The player's states, as YouTube numbers them
const UNSTARTED = -1;
const ENDED = 0;
const PLAYING = 1;
const CUED = 5;

let api = null; // the promise of YouTube's player script having arrived

function loadYouTube() {
    api ??= new Promise((resolve, reject) => {
        if (window.YT?.Player) return resolve(window.YT);
        const before = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => {
            before?.();
            resolve(window.YT);
        };
        loadScript(API_URL).catch((error) => {
            api = null; // asked again on the next visit
            reject(error);
        });
    });
    return api;
}

/**
 * Puts the music box on the page with `place(box)` until `signal` aborts and starts the music,
 * unless the visitor turned it off. Returns `status`: 'loading', 'ad', 'blocked' (it waits for a tap on the player),
 * 'playing' (the track itself), 'off' or 'failed'; and `point(on)`, which points the box out.
 */
export function addMusicBox(signal, place) {
    const box = document.createElement('div');
    box.className = 'journey-player';
    box.innerHTML = `
        <div class="journey-player-screen"><div></div></div>
        <div class="journey-player-side">
            <p class="journey-player-title">Music: Night</p>
            <div class="journey-player-controls">
                <button class="rpg-music" type="button"></button>
                <input class="rpg-volume" type="range" min="0" max="100" step="5" aria-label="Music volume">
                <span class="rpg-volume-value"></span>
            </div>
            <button class="journey-player-fold" type="button" aria-expanded="true">Hide</button>
        </div>
        <button class="journey-player-tab" type="button" aria-label="Show the music box" hidden>♪ Night</button>`;
    place(box);

    const button = box.querySelector('.rpg-music');
    const screen = box.querySelector('.journey-player-screen');
    const foldButton = box.querySelector('.journey-player-fold');
    const tab = box.querySelector('.journey-player-tab');
    let on = store.get(MUSIC_KEY, true) === true;
    let folded = store.get(FOLD_KEY, false) === true;
    /** Whether the music is meant to be heard: switched on, and the box not folded away. */
    const wanted = () => on && !folded;
    let status = wanted() ? 'loading' : 'off';
    let player = null;
    let level = 0; // the player's volume as last set, 0–1
    let fadeTimer = null;
    let startTimer = null;
    let resumeTimer = null;
    let asked = false; // a play asked for by start() hasn't begun yet

    const setLevel = (value) => {
        level = value;
        player?.setVolume(Math.round(value * 100));
    };

    /** Ramps the volume to `target`, then calls `then`. */
    const fadeTo = (target, then) => {
        clearInterval(fadeTimer);
        fadeTimer = ramp(level, target, setLevel, then);
    };

    const render = () => {
        button.textContent = `♪ ${on ? 'ON' : 'OFF'}`;
        button.setAttribute('aria-pressed', on);
        button.setAttribute('aria-label', on ? 'Turn music off' : 'Turn music on');
    };

    const hideCaptions = () => {
        try {
            player.setOption('captions', 'track', {});
            player.unloadModule('captions');
        } catch {
            // Not ready for it yet; it is asked again as the player loads more of itself.
        }
    };

    const isTrack = () => Math.abs(player.getDuration() - TRACK_SECONDS) < 10;

    /** Asks the player to play. A browser that refuses leaves it unstarted, and then it waits for a tap. */
    const start = () => {
        if (!player) return;
        status = status === 'playing' ? 'playing' : 'loading';
        asked = true;
        player.playVideo();
        clearTimeout(startTimer);
        startTimer = setTimeout(() => {
            const state = player.getPlayerState();
            if (wanted() && (state === UNSTARTED || state === CUED)) status = 'blocked';
        }, START_MS);
    };

    const stop = () => {
        status = 'off';
        fadeTo(0, () => player?.pauseVideo());
    };

    loadYouTube().then(
        (YT) => {
            if (signal.aborted) return;
            player = new YT.Player(screen.firstElementChild, {
                videoId: VIDEO,
                host: PLAYER_HOST,
                width: 200,
                height: 200,
                // No controls of YouTube's own; the box's are ours. Not looped by YouTube either,
                // as that makes the video a playlist, with previous and next buttons; it is looped
                // here when it ends (see onStateChange).
                playerVars: { cc_load_policy: 0, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, playsinline: 1, rel: 0 },
                events: {
                    // No captions: the music has no words, and YouTube's automatic ones ("[Music]")
                    // would sit over the picture. There is no setting that keeps them off, so the
                    // captions are put away each time the player loads them.
                    onApiChange: hideCaptions,
                    onReady() {
                        setLevel(0);
                        if (wanted()) start();
                    },
                    onStateChange({ data }) {
                        // The track has ended: from the top again
                        if (data === ENDED && on && status === 'playing') {
                            player.seekTo(0, true);
                            player.playVideo();
                            return;
                        }
                        if (data !== PLAYING) return;
                        hideCaptions();
                        clearTimeout(startTimer);
                        // A play asked for before the music was switched off or folded away, arriving late
                        if (!wanted() && asked) {
                            asked = false;
                            player.pauseVideo();
                            return;
                        }
                        if (!isTrack()) {
                            status = 'ad';
                            setLevel(currentVolume());
                            return;
                        }
                        asked = false;
                        if (!on) {
                            // Otherwise it was started by a tap on the player: the tap means "on"
                            on = true;
                            store.set(MUSIC_KEY, true);
                            render();
                        }
                        status = 'playing';
                        fadeTo(currentVolume());
                    },
                    onError() {
                        status = 'failed';
                    },
                },
            });
        },
        () => {
            if (!signal.aborted) status = 'failed';
        },
    );

    button.addEventListener('click', () => {
        // Waiting for a tap: this one is it, where the browser accepts a tap beside the player
        if (wanted() && status === 'blocked') {
            start();
            return;
        }
        on = !on;
        store.set(MUSIC_KEY, on);
        render();
        if (wanted()) start();
        else stop();
    });

    /** Folds the box away to its tab, pausing the music, or opens it again and plays on. */
    const fold = (folding) => {
        folded = folding;
        box.classList.toggle('is-folded', folding);
        foldButton.setAttribute('aria-expanded', !folding);
        tab.hidden = !folding;
        if (!folding && wanted()) start();
        else if (folding && status !== 'off') stop();
    };
    foldButton.addEventListener('click', () => {
        store.set(FOLD_KEY, true);
        fold(true);
        tab.focus({ preventScroll: true });
    });
    tab.addEventListener('click', () => {
        store.set(FOLD_KEY, false);
        fold(false);
        foldButton.focus({ preventScroll: true });
    });
    if (folded) fold(true);
    initVolumeSlider(box.querySelector('.rpg-volume'), box.querySelector('.rpg-volume-value'), (volume) => {
        if (status !== 'playing' && status !== 'ad') return; // until then it is silent, to fade in
        clearInterval(fadeTimer); // the slider overrides a fade in progress
        setLevel(volume);
    });
    render();

    // Don't keep playing in a hidden tab; come back, fading in, once the page has stayed in view a while.
    document.addEventListener(
        'visibilitychange',
        () => {
            clearTimeout(resumeTimer);
            if (!wanted() || !player || status === 'blocked') return;
            if (document.hidden) {
                clearInterval(fadeTimer);
                player.pauseVideo();
                setLevel(0);
                return;
            }
            resumeTimer = setTimeout(() => {
                if (wanted() && !document.hidden) start();
            }, RESUME_MS);
        },
        { signal },
    );

    // Quieted at once by silenceAll (js/music.js) when the page is put away. Still on, it comes
    // back, fading in, when the page is in view again (the visibilitychange above).
    // Once the page is left, the fade-out is cut short and the box removed.
    const unlisten = onSilence(() => {
        clearInterval(fadeTimer);
        clearTimeout(resumeTimer);
        if (signal.aborted) return remove();
        setLevel(0);
        player?.pauseVideo();
    });
    const remove = () => {
        unlisten();
        try {
            player?.destroy();
        } finally {
            box.remove(); // the player's frame goes with it, and its sound with that
        }
    };

    // Leaving: the box goes at once, the music fades out behind it.
    signal.addEventListener('abort', () => {
        clearTimeout(startTimer);
        clearTimeout(resumeTimer);
        box.classList.add('is-leaving');
        if (status === 'playing') fadeTo(0, remove);
        else {
            clearInterval(fadeTimer);
            remove();
        }
    });

    return {
        get status() {
            return status;
        },
        point(pointing) {
            screen.classList.toggle('rpg-highlight', pointing);
        },
    };
}
