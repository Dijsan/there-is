// Third-party files the site serves from its own /vendor folder instead of from CDNs.
// The packages are installed with npm. The source refers to each file by the plain name on the
// left (e.g. /vendor/gsap.min.js); the local server (server.js) serves it from node_modules under
// that name. The build publishes each file under a hash of its contents, like every other file
// (build.mjs), and rewrites every reference to match, so a new version is a new name and the
// built files can be cached for a year. Updating a library is therefore just
// `npm install <package>@<version>` (or `npm update`) and a deploy; nothing else needs editing.

/** Plain name -> [npm package, file inside it, options (see VENDOR)]. */
const FILES = {
    // Every page loads these three, so the build publishes them joined in this order as one file:
    // one request rather than three, each of which can wait on a cold CDN node (see build.mjs)
    'gsap.min.js': ['gsap', 'dist/gsap.min.js', { join: 'libraries.js' }],
    'barba.umd.js': ['@barba/core', 'dist/barba.umd.js', { join: 'libraries.js' }],
    'anime.min.js': ['animejs', 'lib/anime.min.js', { join: 'libraries.js' }],
    // Only the philosophy page uses these two, and fetches them when it needs them
    'lenis.min.js': ['lenis', 'dist/lenis.min.js'],
    'textmode.esm.js': ['textmode.js', 'dist/textmode.esm.js'],
    // Pixel lettering for the RPG layer (see @font-face in css/styles.css)
    'press-start-2p.woff2': ['@fontsource/press-start-2p', 'files/press-start-2p-latin-400-normal.woff2'],
    // The reading face: bio, about chapters, quotes
    'spectral-400.woff2': ['@fontsource/spectral', 'files/spectral-latin-400-normal.woff2'],
    'spectral-400-italic.woff2': ['@fontsource/spectral', 'files/spectral-latin-400-italic.woff2'],
    'spectral-600.woff2': ['@fontsource/spectral', 'files/spectral-latin-600-normal.woff2'],
    // The 3D library, fetched by the journey page only. It comes as two modules, the first importing
    // the second as './three.core.js': side by side under /vendor that works as it is, but published
    // names can't be found by a relative import, so the build bundles the two into one.
    'three.module.js': ['three', 'build/three.module.js', { bundle: true }],
    'three.core.js': ['three', 'build/three.core.js', { bundled: true }],
};

/**
 * Plain name -> { source: its file relative to the project folder, bundle: the build publishes it with
 * what it imports bundled into it, bundled: part of such a bundle, so not published by itself,
 * join: the name of the one file the build publishes it in, with the others of that name, in order }.
 */
export const VENDOR = Object.fromEntries(
    Object.entries(FILES).map(([name, [packageName, file, options]]) => [
        name,
        { source: `node_modules/${packageName}/${file}`, ...options },
    ]),
);
