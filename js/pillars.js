// Greek columns either side of the philosophy page's banner and hourglass, drawn in the same
// ASCII as the art between them. They are shown only where the stacked art leaves the sides of
// the column empty (960-1279px, see .pillar in css/styles.css). The shaft is drawn long enough
// for any height there, and the stylesheet cuts it to the height of the art.

const CAPITAL = [
    ' .-----------. ',
    '(@)=========(@)',
    " '-._______.-' ",
    '   |=======|   ',
];
const SHAFT = '   | | | | |   ';
const SHAFT_ROWS = 80; // more than the art between the columns is ever tall
const BASE = [
    '   |_______|   ',
    '  /_________\\  ',
    ' [___________] ',
];

/** Adds the two columns to `hero`, whose layout places them (css/styles.css). */
export function addPillars(hero) {
    for (const side of ['left', 'right']) {
        const pillar = document.createElement('div');
        pillar.className = `pillar pillar-${side}`;
        pillar.setAttribute('aria-hidden', 'true');
        for (const [part, text] of [
            ['capital', CAPITAL.join('\n')],
            ['shaft', Array(SHAFT_ROWS).fill(SHAFT).join('\n')],
            ['base', BASE.join('\n')],
        ]) {
            const pre = document.createElement('pre');
            pre.className = `pillar-${part}`;
            pre.textContent = text;
            pillar.append(pre);
        }
        hero.append(pillar);
    }
}
