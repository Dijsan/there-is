// What can be found on the philosophy page, and what the visitor has found so far: the progress
// the RPG layer (js/rpg.js) adds to, and the card (js/pages/home.js) and the journey only read.
// It is kept apart from the RPG layer so that those pages don't carry its code: the status bar,
// the tour and the music box are the philosophy page's alone.

import { store } from './utils.js';

export const SAVE_KEY = 'rpgSave'; // ids of the discoveries made, written at the save point
export const TOUR_KEY = 'rpgTourDone';

const EXP_PER_LEVEL = 25;

// Each discovery is narrated every time, but rewarded only once. The rewards add up to 100, i.e. LV 5.
export const DISCOVERIES = {
    quotes: { exp: 30, text: '* The words speak across time.\n* You take their words to heart.' },
    marquee: { exp: 10, text: '* The pursuit of wisdom goes on and on.' },
    hourglass: { exp: 20, text: "* It's an hourglass.\n* The sand runs out, the glass turns over, and it begins again." },
    // The tour asks for the music to be tried, so this one can be found while it runs.
    music: { exp: 10, text: '* A music box begins to play.\n* It sounds like home.', duringTour: true },
    end: { exp: 20, text: '* You reached the end of the path.\n* For now.' },
    save: { exp: 10, text: '* The star glimmers.\n* Progress saved.' },
    // Whoever sits under the tree in the night scene. Worth nothing, so the rewards still add up
    // to 100; checking them again brings the next thing there is to say.
    watcher: {
        exp: 0,
        text: [
            '* Someone is sitting under the tree.\n* They do not look round. They are counting the stars that fall.',
            '* You sit down beside them.\n* Neither of you says anything. It is enough.',
            '* "Every one of them is somebody\'s wish," they say.\n* "I only come to see them off."',
        ],
    },
    // The town the banner turns into when it is clicked quickly enough (js/night-village.js).
    // Worth nothing either, so it stays a secret that the rewards don't point to.
    village: {
        exp: 0,
        text: [
            '* The letters fall away.\n* Below the hill, a town is sleeping. A few windows are still lit.',
            '* Somewhere down there, someone is still awake.\n* The bell tower keeps their time.',
            '* The letters will come back.\n* The town will still be there, under them.',
        ],
    },
    // The constellations either side of the page on wide screens (js/constellations.js), from the
    // top down. Worth nothing, as the two above, and found only where the screen leaves room for them.
    sailboat: {
        exp: 0,
        text: [
            '* The stars make a small boat under full sail.\n* They call it THE SAILBOAT.',
            '* It left the harbour long ago.\n* No one remembers where it was going. Only that it went.',
            '* The wind does not ask where you are headed.\n* It fills any sail that is raised.',
        ],
    },
    lighthouse: {
        exp: 0,
        text: [
            '* A tower of stars, with a light at the top.\n* They call it THE LIGHTHOUSE.',
            '* It never goes anywhere.\n* It stays, so that others can find their way home.',
            '* Its light turns all night.\n* Somewhere out at sea, someone is glad of it.',
        ],
    },
    mountain: {
        exp: 0,
        text: [
            '* Two peaks of stars, a flag on the higher one.\n* They call it THE MOUNTAIN.',
            '* Whoever planted the flag is long gone.\n* The view they climbed for is still there.',
            '* From the top, the next mountain is always in sight.\n* That is not bad news.',
        ],
    },
    compass: {
        exp: 0,
        text: [
            '* A star of stars, pointing four ways at once.\n* They call it THE COMPASS.',
            '* Every way is a way.\n* What matters is that you choose one.',
            '* Travellers set their course by it.\n* It has never once told them where to go.',
        ],
    },
    // The key gives away the village: the banner at the top is the door, five quick clicks the
    // knock. Not the first time it is checked, though: then it only seems to point somewhere.
    key: {
        exp: 0,
        text: [
            '* A handful of stars, joined into something old.\n* It seems to point somewhere.',
            '* The stars form an old key. They call it THE KEY.\n* It points back up the path, at the old letters.\n* Knock on them five times, quickly, and see what opens.',
            '* The letters were a door all along.\n* Most who pass only ever read them.',
            '* Every door it opens has another behind it.\n* That is the point of a key.',
        ],
    },
    tree: {
        exp: 0,
        text: [
            '* The stars grow into a tree.\n* They call it THE TREE.',
            '* Its roots are the oldest stars in the sky.\n* New ones still appear at the tips of its branches.',
            '* It grows a little every year.\n* Too slowly to see. But it grows.',
        ],
    },
};
const MAX_EXP = Object.values(DISCOVERIES).reduce((sum, { exp }) => sum + exp, 0);

// Kept for the lifetime of the page, so unsaved progress survives a trip to another page and back.
export let found = new Set(store.get(SAVE_KEY, []).filter((id) => id in DISCOVERIES));
export let tourDone = store.get(TOUR_KEY, false) === true;

export const levelFor = (exp) => 1 + Math.floor(exp / EXP_PER_LEVEL);
export const totalExp = () => [...found].reduce((sum, id) => sum + DISCOVERIES[id].exp, 0);

/** The level that opens the journey: the last there is, reached once every reward is found. */
export const JOURNEY_LEVEL = levelFor(MAX_EXP);

/** The journey so far, for showing it outside the philosophy page. */
export function journeyProgress() {
    const exp = totalExp();
    return { level: levelFor(exp), exp, maxExp: MAX_EXP };
}

/** Wipes the discoveries and the tour, as if the page had never been visited. */
export function resetProgress() {
    found = new Set();
    tourDone = false;
    store.remove(SAVE_KEY);
    store.remove(TOUR_KEY);
}

/** Notes that the first-visit tour has been given, for good. */
export function finishedTour() {
    tourDone = true;
    store.set(TOUR_KEY, true);
}
