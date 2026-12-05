// Turns a page as it is written (index.html, about.html, philosophy.html) into the page the
// browser gets. Both the local server (server.js) and the build (build.mjs) send every page
// through here, so what is filled in below never has to be kept in step by hand:
//   - `<!-- include partials/x.html -->` becomes the contents of that file. The parts all three
//     pages share (the persistent shell, the script tags) are written once, in partials/.
//   - every `.ascii-art` block gets the number of rows of its art file as `--rows`, which the
//     stylesheet uses to keep its place, and the art itself in place of its loading line, so it
//     is there at the first paint rather than once a script has fetched it (the box stood empty
//     for about a second on a slow phone, 2026-11-05). The scripts bring it to life where it is.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const read = (file) => readFileSync(ROOT + file, 'utf8');

/** Rows the art in `file` takes on screen: its lines, without counting a newline that ends it. */
const rowsOf = (file) => read(file).replace(/\r/g, '').replace(/\n$/, '').split('\n').length;

/** The art in `file` as page text: its own characters, never taken for markup. */
const artText = (file) =>
    read(file).replace(/\r/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Returns the page in `file` (a path relative to the project folder) with everything filled in. */
export function renderPage(file) {
    return read(file)
        .replace(/[ \t]*<!-- include (partials\/[\w.-]+) -->/g, (marker, partial) => read(partial).trimEnd())
        .replace(
            // Every block gets its row count; one that holds a loading line gets its art in its place
            /(<div class="ascii-art[^"]*" data-src="([^"]+)")>(?:(\s*<div class="ascii-content-wrapper">)\s*<div class="loading-indicator">[^<]*<\/div>)?/g,
            (tag, opening, source, wrapper) =>
                `${opening} style="--rows: ${rowsOf(source)}">` +
                // The newline after <pre> is one the page's reader drops, so the art's first row stays whole
                (wrapper === undefined ? '' : `${wrapper}<pre>\n${artText(source)}</pre>`),
        );
}
