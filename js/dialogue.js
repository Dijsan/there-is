// The RPG dialogue box: a black box in the white frame whose messages are typed out one after
// another. The philosophy page narrates its discoveries and its tour in it (js/rpg.js), the
// journey its road (js/pages/journey.js).

import { pageIsUncovered, pageUncovered } from './transitions.js';
import { reducedMotionQuery } from './utils.js';

export const TYPE_MS = 22; // per character of a message being typed out
const DIALOG_LINGER_MS = 4500; // how long the last message stays before the box hides
const DIALOG_QUEUED_MS = 1800; // how long a message stays when another is waiting

/**
 * Makes a dialogue box, `element`, for the caller to put in the page; it falls quiet once `signal`
 * aborts. Ordinary messages move on by themselves and the box hides after the last one; "sticky"
 * messages (the tour) wait for a click, and a question waits for one of its answers.
 */
export function createDialogue(signal) {
    const dialog = document.createElement('div');
    dialog.className = 'rpg-dialog';
    dialog.innerHTML = `
        <p class="rpg-dialog-text" role="status"></p>
        <div class="rpg-dialog-choices" role="group" hidden></div>
        <div class="rpg-dialog-footer">
            <span class="rpg-dialog-next" aria-hidden="true">▼</span>
        </div>`;

    const dialogText = dialog.querySelector('.rpg-dialog-text');
    const choiceRow = dialog.querySelector('.rpg-dialog-choices');
    const instantText = reducedMotionQuery.matches;

    let queue = []; // [{ text, sticky, onEnter, onLeave }], or [{ text, choices, onAnswer }] for a question
    let current = null; // the message on screen
    let typedOut = false; // whether `current` has finished typing
    let dialogTimer = null;
    let returnFocus = null; // what had the keyboard's focus before a question took it
    // Messages wait in the queue until the page transition has uncovered the page (js/transitions.js),
    // or the first of them would come up under the overlay as it moves off.
    let ready = false;

    /**
     * Puts `text` in the box, each of its lines a block of its own, so that a line too long for the
     * box wraps under its words rather than under its "*" (see .rpg-dialog-line in css/styles.css).
     */
    const write = (text) =>
        dialogText.replaceChildren(
            ...text.split('\n').map((line) => {
                const block = document.createElement('span');
                block.className = 'rpg-dialog-line';
                block.textContent = line;
                return block;
            }),
        );

    const showNext = () => {
        clearTimeout(dialogTimer);
        current?.onLeave?.();
        current = queue.shift() ?? null;
        typedOut = false;
        dialog.classList.remove('is-waiting');
        choiceRow.hidden = true;
        choiceRow.replaceChildren();
        dialog.classList.toggle('is-open', current !== null);
        if (!current) return;

        dialog.classList.toggle('is-sticky', Boolean(current.sticky));
        dialog.classList.toggle('is-asking', Boolean(current.choices));
        current.onEnter?.();
        let typed = 0;
        const typeNext = () => {
            if (instantText || typed >= current.text.length) return finishTyping();
            write(current.text.slice(0, ++typed));
            dialogTimer = setTimeout(typeNext, TYPE_MS);
        };
        write('');
        typeNext();
    };

    const finishTyping = () => {
        clearTimeout(dialogTimer);
        write(current.text);
        typedOut = true;
        if (current.choices) offerChoices();
        else if (current.sticky) dialog.classList.add('is-waiting');
        else holdThenContinue();
    };

    /** Leaves a finished message up to be read: briefly if another is queued, longer if not. */
    const holdThenContinue = () => {
        clearTimeout(dialogTimer);
        dialogTimer = setTimeout(showNext, queue.length ? DIALOG_QUEUED_MS : DIALOG_LINGER_MS);
    };

    // --- Questions ---
    // The answers sit in a row under the question, the one the arrow is on in gold. The pointer or
    // the arrow keys move the arrow; a click, Enter or Space takes an answer, Escape the last one.

    const choiceButtons = () => [...choiceRow.children];

    const select = (index) => choiceButtons().forEach((button, i) => button.classList.toggle('is-selected', i === index));

    const answer = (index) => {
        const { onAnswer } = current;
        // The keyboard goes back to where it was before the question took it.
        if (choiceRow.contains(document.activeElement)) returnFocus?.focus?.({ preventScroll: true });
        // Answered first, so a reply said with `next` comes up straight after the question.
        onAnswer?.(index);
        showNext();
    };

    const offerChoices = () => {
        const buttons = current.choices.map((label, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'rpg-choice';
            button.textContent = label;
            // The pointer takes the focus along with the arrow, so Enter always takes what is in gold.
            button.addEventListener('pointerenter', () => button.focus({ preventScroll: true }));
            button.addEventListener('focus', () => select(index));
            button.addEventListener('click', (event) => {
                event.stopPropagation(); // not a click on the box itself
                answer(index);
            });
            return button;
        });
        choiceRow.replaceChildren(...buttons);
        choiceRow.hidden = false;
        returnFocus = document.activeElement;
        buttons[0].focus({ preventScroll: true });
        select(0);
    };

    /** The answer keys, while a question's answers are up. Returns whether the key was one of them. */
    const chooseByKey = (event) => {
        const buttons = choiceButtons();
        const at = Math.max(0, buttons.findIndex((button) => button.classList.contains('is-selected')));
        const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
        if (step) {
            buttons[(at + step + buttons.length) % buttons.length].focus({ preventScroll: true });
        } else if (event.key === 'Escape') {
            answer(buttons.length - 1);
        } else if ((event.key === 'Enter' || event.key === ' ') && !event.target.closest('button, a, input')) {
            answer(at); // on a button, the key is that button's: on an answer's own it clicks that answer
        } else {
            return false;
        }
        event.preventDefault(); // the arrows and Space would otherwise scroll the page
        return true;
    };

    // --- Moving on ---

    /** A click first completes a message that is still typing, then moves on; a question waits for its answer. */
    const advance = () => {
        if (!current) return;
        if (!typedOut) finishTyping();
        else if (!current.choices) showNext();
    };

    dialog.addEventListener('click', advance);
    document.addEventListener(
        'keydown',
        (event) => {
            if (event.target.closest('input')) return; // the volume slider has its own use for the arrows
            if (dialog.closest('.is-leaving')) return; // hidden as its page goes (js/main.js): nothing to answer
            if (current?.choices && typedOut && chooseByKey(event)) return;
            const isAdvanceKey = event.key === 'Enter' || event.key === ' ';
            const waits = current?.sticky || current?.choices;
            if (!waits || !isAdvanceKey || event.target.closest('button, a')) return;
            event.preventDefault(); // Space would otherwise scroll the page
            advance();
        },
        { signal },
    );
    signal.addEventListener('abort', () => clearTimeout(dialogTimer));
    // Already uncovered, it is ready at once, so a first message comes up within `say` as before.
    if (pageIsUncovered()) ready = true;
    else {
        pageUncovered().then(() => {
            ready = true;
            if (!signal.aborted && !current && queue.length) showNext();
        });
    }

    return {
        element: dialog,

        /**
         * Queues `text` to be typed out: last, or next with `next`. `sticky` waits for a click;
         * `onEnter` and `onLeave` run as it comes up and goes.
         */
        say(text, options = {}) {
            // Hovering back and forth shouldn't replay a message that is already up or waiting,
            // with or without the reward a first discovery adds to the end of it.
            const isSame = (entry) => entry?.text.startsWith(text);
            if (isSame(current) || queue.some(isSame)) return;
            if (options.next) queue.unshift({ text, ...options });
            else queue.push({ text, ...options });
            if (!current) {
                if (ready) showNext();
            } else if (typedOut && !current.sticky && !current.choices) holdThenContinue();
        },

        /**
         * Asks `text` and offers the answers in `choices`. `onAnswer(index)` is called from within the
         * click or key press that gave the answer, so it may start a sound. A question goes before
         * whatever is waiting, and doesn't wait for an ordinary message to be read to the end.
         */
        ask(text, choices, onAnswer) {
            if (current?.text === text || queue.some((entry) => entry.text === text)) return;
            queue.unshift({ text, choices, onAnswer });
            if (ready && (!current || (!current.sticky && !current.choices))) showNext();
        },

        /** Whether `test(text)` holds for the message up or one waiting. */
        isSpeaking(test) {
            return [current, ...queue].some((entry) => entry && test(entry.text));
        },

        /** Drops the sticky messages still waiting. */
        dropSticky() {
            queue = queue.filter((entry) => !entry.sticky);
        },

        /** Lets the messages still waiting move on by themselves. */
        unstickQueue() {
            queue.forEach((entry) => (entry.sticky = false));
        },

        /** Moves on to the next message, or closes the box. */
        next() {
            if (ready) showNext();
        },
    };
}
