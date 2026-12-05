// Builds the site into dist/ for deployment. Run with `npm run build`. The source files stay
// untouched; everything that makes the site lighter to load, or harder to pick apart, happens here:
//   - every file the pages use is published as dist/s/<hash of its contents>.<extension>: no
//     folders, names or versions in any URL, and as a changed file is a new name, browsers can
//     keep them all for a year (see netlify.toml),
//   - the site's script is bundled, minified and split by page (each page's code is loaded when
//     needed), and the stylesheet minified and written into each page,
//   - each page preloads the fonts its first screen uses and its own code, and the three libraries
//     every page loads go out as one file (see FIRST_FONTS, modulePreloads, vendor.mjs `join`),
//   - the third-party files are published as they are, license notices included, or bundled into
//     one file when they import each other (see vendor.mjs),
//   - the pictures a page shows are resized to what it shows and converted to WebP, and the
//     app icons compressed,
//   - the pages get their shared parts and their ASCII art filled in (see pages.mjs), are
//     minified, and every path in them, in the stylesheet and in the script is rewritten to the
//     published names (see withPublishedNames),
//   - the site's own script is obfuscated, so it is tedious to read back (see OBFUSCATION).

import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { minify as minifyHtml } from 'html-minifier-terser';
import JavaScriptObfuscator from 'javascript-obfuscator';
import sharp from 'sharp';
import { renderPage } from './pages.mjs';
import { VENDOR } from './vendor.mjs';

const OUT = 'dist';
const FILES = 's'; // the one folder every published file goes in
// Part of every published name's hash. Changing it renames every file at once, which retires
// copies browsers keep for a year: v2 when the files started to vary on Sec-Fetch-Dest, so that
// copies cached before then (which a tab could open from the cache) are no longer used.
const NAMING = 'v2';

// Pictures shown much smaller than they are stored: source -> width in px (twice the size on
// the page, for sharp screens). They are published as WebP; the pages keep naming the source.
const PICTURES = {
    'assets/images/backgrounds/blue-webcore.png': 360,
    'assets/images/content/avatar.jpg': 280,
};
const ICONS = 'assets/images/icons/'; // PNGs in here are compressed

// How the site's own script is scrambled. Whatever a browser runs can be read with enough
// effort; this makes that slow: names become hex, and every string sits encoded, in pieces, in a
// shuffled table. About twice the download (gzipped 19 to 39 KB). Left off on purpose:
// control-flow flattening, dead code, transformed object keys and numbers as expressions (they
// add size and slow the animations that draw every frame), and self-defending and debug
// protection (they break the page for anyone who opens the browser's tools). The globals the
// page's script tags define (gsap, anime, barba, Lenis) must keep their names.
const OBFUSCATION = {
    target: 'browser',
    seed: 20261020, // the same source always scrambles the same way, so its fingerprint only changes with it
    compact: true,
    identifierNamesGenerator: 'hexadecimal',
    renameGlobals: false,
    stringArray: true,
    stringArrayEncoding: ['base64'],
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayThreshold: 1, // every string, so no class name or storage key is left to search for
    splitStrings: true,
    splitStringsChunkLength: 10,
    simplify: true,
    numbersToExpressions: false,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    transformObjectKeys: false,
    selfDefending: false,
    debugProtection: false,
    sourceMap: false,
};

await rm(OUT, { recursive: true, force: true });
await mkdir(`${OUT}/${FILES}`, { recursive: true });

const published = new Map(); // source path, from the project folder -> its published path

/** Writes `contents` as /s/<hash><ext>, remembers it as the published form of `source`, and returns that path. */
async function publish(source, contents, ext = path.extname(source)) {
    const hash = createHash('sha256').update(NAMING).update(contents).digest('hex').slice(0, 10);
    const name = `/${FILES}/${hash}${ext}`;
    await writeFile(`${OUT}${name}`, contents);
    published.set(source, name);
    return name;
}

/**
 * Rewrites every path to a site file in `text` (assets/..., /vendor/..., with or without a
 * leading / or ../) to its published path. Only paths written out whole are found, so the
 * scripts must never put one together at run time. One that wasn't published stops the build.
 */
function withPublishedNames(text) {
    return text.replace(/(?:\.\.\/|\/)?\b((?:assets|vendor)\/[\w.@/-]*\.\w+)/g, (reference, source) => {
        if (!published.has(source)) throw new Error(`${reference} is referred to, but nothing was published for it`);
        return published.get(source);
    });
}

// The assets: pictures resized and made WebP, icons compressed, the rest as they are. The
// manifests come after the icons they list.
const assets = (await readdir('assets', { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => path.posix.join(path.relative('.', entry.parentPath).split(path.sep).join('/'), entry.name));
for (const source of assets.filter((file) => !file.endsWith('.webmanifest'))) {
    if (source in PICTURES) {
        const webp = await sharp(source).resize({ width: PICTURES[source], withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
        await publish(source, webp, '.webp');
        continue;
    }
    let contents = await readFile(source);
    if (source.startsWith(ICONS) && source.endsWith('.png')) {
        const compressed = await sharp(contents).png({ palette: true, quality: 80, effort: 10 }).toBuffer();
        if (compressed.length < contents.length) contents = compressed;
    }
    await publish(source, contents);
}
// A manifest names its icons relative to itself; published, they are all in /s/.
for (const source of assets.filter((file) => file.endsWith('.webmanifest'))) {
    const manifest = JSON.parse(await readFile(source, 'utf8'));
    for (const icon of manifest.icons ?? []) icon.src = withPublishedNames(path.posix.join(path.posix.dirname(source), icon.src));
    await publish(source, JSON.stringify(manifest));
}

/** A script without the comment pointing at its source map, which isn't published. */
const withoutSourceMap = (text) => text.replace(/\/\/# sourceMappingURL=\S*/g, '');

// The libraries as they are, license notices included, less the comments pointing at source
// maps. One split into modules that import each other (three.js) is bundled into a single
// file, and minified, as it ships no minified copy.
const joined = new Map(); // the name of a joined file -> the plain names in it, in order
for (const [name, { source, bundle, bundled, join }] of Object.entries(VENDOR)) {
    if (bundled) continue; // published inside the file that imports it
    if (join) {
        joined.set(join, [...(joined.get(join) ?? []), name]);
        continue; // published with the others, below
    }
    if (bundle) {
        const result = await build({ entryPoints: [source], bundle: true, format: 'esm', minify: true, legalComments: 'eof', write: false });
        await publish(`vendor/${name}`, result.outputFiles[0].text);
        continue;
    }
    const file = await readFile(source);
    await publish(`vendor/${name}`, name.endsWith('.js') ? withoutSourceMap(file.toString('utf8')) : file);
}

// Files joined from several (vendor.mjs `join`): each as it is, licence notices included, in order.
// A `;` between them, so one that ends without it can't run into the next.
for (const [join, names] of joined) {
    const parts = await Promise.all(names.map((name) => readFile(VENDOR[name].source, 'utf8')));
    await publish(`vendor/${join}`, parts.map(withoutSourceMap).join('\n;\n'));
}

/** The tags for the joined files' members become one tag for the joined file, where the first was. */
function withJoinedScripts(html) {
    for (const [join, names] of joined) {
        names.forEach((name, i) => {
            const tag = new RegExp(`[ \\t]*<script src="/vendor/${name.replace(/\./g, '\\.')}" defer></script>\\n?`);
            if (!tag.test(html)) throw new Error(`a page loads only some of vendor/${join}: /vendor/${name} is missing`);
            html = html.replace(tag, i === 0 ? `<script src="/vendor/${join}" defer></script>\n` : '');
        });
    }
    return html;
}

// The stylesheet goes into each page rather than being fetched: it is the one file the first
// paint waits for, and a cold CDN node can keep it waiting a second or two. Barba swaps only
// <main>, so the first page's copy serves every page moved to after it.
const styleText = withPublishedNames(
    (await build({ entryPoints: ['css/styles.css'], outdir: OUT, minify: true, write: false })).outputFiles[0].text,
);
const INLINE_STYLE = '<style data-inline-stylesheet></style>'; // filled in after the page is minified

// The faces each page's first screen sets text in (measured on the live pages), fetched with the
// page rather than once the text is laid out, so the text doesn't arrive in the fallback face
// and change. MANUAL: a face newly used on a page's first screen goes in its list.
const FIRST_FONTS = {
    'index.html': ['press-start-2p', 'spectral-400', 'spectral-400-italic'],
    'about.html': ['press-start-2p', 'spectral-400', 'spectral-400-italic', 'spectral-600'],
    'philosophy.html': ['press-start-2p', 'spectral-400'],
    'journey.html': ['press-start-2p'],
    '404.html': ['press-start-2p'],
};
const fontPreloads = (page) =>
    (FIRST_FONTS[page] ?? ['press-start-2p'])
        .map((face) => `<link rel="preload" href="/vendor/${face}.woff2" as="font" type="font/woff2" crossorigin>`)
        .join('\n    ');
// The site's own script, split where js/main.js loads a page's code when it is needed: the entry,
// one file per page, and the code they share. The files import each other, in circles too (the
// philosophy page's code loads the journey's, which shares code with it), so a file can't be
// named after its own published contents as every other file is: its name would depend on its
// own. They are named together instead, after everything that goes into any of them: esbuild's
// names for them (its hashes cover the source), the published names of the files they mention
// (a new recording or library is a new name), and how they are scrambled. Any change renames
// them all, so a year-cached copy can never ask for a file the deploy no longer has. Obfuscated
// after the paths are rewritten, so they end up encoded like every other string.
const SPLIT = 'split'; // where esbuild says its files are; nothing is written there
const split = await build({
    entryPoints: ['js/main.js'],
    bundle: true,
    splitting: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    outdir: SPLIT,
    entryNames: '[name]-[hash]',
    chunkNames: '[name]-[hash]',
    external: ['/vendor/*'], // fetched by the browser when a page asks for them
    metafile: true,
    write: false,
});
// esbuild's name for each file -> its text, the files it mentions already under their published names
const splitText = new Map(
    split.outputFiles.map((file) => [path.relative('.', file.path).split(path.sep).join('/'), withPublishedNames(file.text)]),
);
const splitOutputs = Object.entries(split.metafile.outputs).filter(([out]) => out.endsWith('.js'));
const { version: obfuscatorVersion } = JSON.parse(await readFile('node_modules/javascript-obfuscator/package.json', 'utf8'));
const scriptVersion = createHash('sha256').update(NAMING).update(JSON.stringify(OBFUSCATION)).update(obfuscatorVersion);
for (const [out] of splitOutputs) scriptVersion.update(out).update(splitText.get(out));
const splitVersion = scriptVersion.digest('hex');
const splitName = new Map( // esbuild's name for a file -> its published path
    splitOutputs.map(([out]) => [out, `/${FILES}/${createHash('sha256').update(splitVersion).update(out).digest('hex').slice(0, 10)}.js`]),
);
for (const [out, { imports }] of splitOutputs) {
    let text = splitText.get(out);
    for (const { path: imported } of imports) {
        // esbuild writes the path from this file to the one it imports, both in SPLIT; /vendor files keep theirs
        if (splitName.has(imported)) text = text.replaceAll(`"./${path.posix.basename(imported)}"`, `"${splitName.get(imported)}"`);
    }
    const name = splitName.get(out);
    await writeFile(`${OUT}${name}`, JavaScriptObfuscator.obfuscate(text, OBFUSCATION).getObfuscatedCode());
    published.set(out, name);
}
const entryOf = (source) => splitOutputs.find(([, output]) => output.entryPoint === source)?.[0];
const script = splitName.get(entryOf('js/main.js'));

// Each page fetches its own code with the entry, and what both import, rather than one file after
// another as each is found to import the next: a cold CDN node makes every such wait long.
// Namespace (data-barba-namespace) -> its module in js/pages/, and each page -> its namespace.
const PAGE_MODULES = { home: 'home', about: 'about', philosophy: 'philosophy', journey: 'journey', notfound: 'not-found' };
const NAMESPACE_OF = { 'index.html': 'home', 'about.html': 'about', 'philosophy.html': 'philosophy', 'journey.html': 'journey', '404.html': 'notfound' };
function staticImports(out, found = new Set()) {
    for (const { path: imported, kind } of split.metafile.outputs[out].imports) {
        if (kind === 'import-statement' && splitText.has(imported) && !found.has(imported)) {
            found.add(imported);
            staticImports(imported, found);
        }
    }
    return found;
}
const entryCode = staticImports(entryOf('js/main.js'));
/** The published files a page's own code needs beyond what the entry brings. */
function pageCode(namespace) {
    const module = entryOf(`js/pages/${PAGE_MODULES[namespace]}.js`);
    if (!module) throw new Error(`no code was built for the ${namespace} page; PAGE_MODULES in build.mjs names its module`);
    return [module, ...staticImports(module)].filter((out) => !entryCode.has(out)).map((out) => splitName.get(out));
}
// What js/main.js fetches ahead for a linked page (fetched, not run), in every page's head
const PAGE_CODE = JSON.stringify(Object.fromEntries(Object.keys(PAGE_MODULES).map((namespace) => [namespace, pageCode(namespace)])));
function modulePreloads(page) {
    if (!(page in NAMESPACE_OF)) throw new Error(`${page} has no namespace in NAMESPACE_OF (build.mjs)`);
    const files = [...[...entryCode].map((out) => splitName.get(out)), ...pageCode(NAMESPACE_OF[page])];
    return [...files.map((href) => `<link rel="modulepreload" href="${href}">`), `<meta name="page-code" content='${PAGE_CODE}'>`].join('\n    ');
}

const pages = (await readdir('.')).filter((file) => file.endsWith('.html'));
for (const page of pages) {
    let html = withJoinedScripts(renderPage(page)); // shared parts and art row counts filled in
    const stylesheet = '<link rel="stylesheet" href="css/styles.css">';
    if (!html.includes(stylesheet)) throw new Error(`${page} doesn't link css/styles.css as the build expects`);
    html = html.replace(stylesheet, `${fontPreloads(page)}\n    ${modulePreloads(page)}\n    ${INLINE_STYLE}`);
    html = html.replaceAll('js/main.js', script);
    html = withPublishedNames(html);
    html = await minifyHtml(html, {
        collapseWhitespace: true,
        conservativeCollapse: true, // keep a space where one was, so inline text doesn't run together
        removeComments: true,
        minifyCSS: true,
        minifyJS: true,
    });
    // Already minified, so it goes in as it is
    if (!html.includes(INLINE_STYLE)) throw new Error(`the minifier changed the stylesheet's place in ${page}`);
    html = html.replace(INLINE_STYLE, () => `<style>${styleText}</style>`);
    await writeFile(`${OUT}/${page}`, html);
}

// Files that must be found where crawlers look for them, under their own names, so they are not
// in /s/: what search engines may visit, and the picture a shared link shows.
for (const file of ['robots.txt', 'sitemap.xml']) await writeFile(`${OUT}/${file}`, await readFile(file));
await writeFile(`${OUT}/share.png`, await shareImage());

/**
 * The picture a link to the site shows when shared (og:image in the pages): the avatar in the
 * white frame of the site's boxes, on the night sky with a few square pixel stars, 1200 x 630.
 * MANUAL: drawn from SHARE_PICTURE; change that to show another picture.
 */
async function shareImage() {
    const SHARE_PICTURE = 'assets/images/content/avatar.jpg';
    const [width, height, side, frame, pixel] = [1200, 630, 300, 6, 6];
    const rand = (() => {
        let seed = 20261105; // the same stars every build
        return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    })();
    const stars = Array.from({ length: 70 }, () => {
        const x = Math.floor((rand() * width) / pixel) * pixel;
        const y = Math.floor((rand() * height) / pixel) * pixel;
        const color = ['#7f90ad', '#b9c6dc', '#f2f5fa'][Math.floor(rand() * 3)];
        return `<rect x="${x}" y="${y}" width="${pixel}" height="${pixel}" fill="${color}" opacity="${(0.45 + rand() * 0.55).toFixed(2)}"/>`;
    });
    const boxed = side + frame * 2;
    const [left, top] = [(width - boxed) / 2, (height - boxed) / 2];
    const sky = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" shape-rendering="crispEdges">` +
            `<rect width="${width}" height="${height}" fill="#06080f"/>${stars.join('')}` +
            `<rect x="${left}" y="${top}" width="${boxed}" height="${boxed}" fill="#fff"/></svg>`,
    );
    const avatar = await sharp(SHARE_PICTURE).resize(side, side, { fit: 'cover' }).toBuffer();
    return sharp(sky).composite([{ input: avatar, left: left + frame, top: top + frame }]).png({ palette: true }).toBuffer();
}

console.log(`Built ${pages.length} pages and published ${published.size} files into ${OUT}/${FILES}/ (script ${script}, stylesheet in each page)`);
