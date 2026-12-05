// The check to run before a deploy: `npm run check`. It builds the site, serves dist/ the way a
// plain static server would, and asks for everything the built pages need. It finds what a
// deploy would break without anyone seeing it at once: a page that didn't build, a file a page
// names that wasn't published, a picture or font served as the wrong kind, a missing robots.txt,
// sitemap or share picture, a page without its canonical address, and functions that don't load.
// It doesn't run the pages' scripts; whether they work is still checked in a browser.
// Exits with 1 if anything failed.

import { execSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import express from 'express';

const PORT = 3099;
const SITE = 'https://there-is.netlify.app';
const failures = [];
const fail = (message) => failures.push(message);

execSync('node build.mjs', { stdio: 'inherit' });

const server = express().use(express.static('dist', { extensions: ['html'] })).listen(PORT);
const base = `http://localhost:${PORT}`;
const get = (path) => fetch(base + path);

// What each kind of published file must be served as, by its extension
const TYPES = {
    '.js': 'javascript',
    '.css': 'text/css',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.ico': 'image/',
    '.gif': 'image/gif',
    '.woff2': 'font/woff2',
    '.mp3': 'audio/mpeg',
    '.webm': 'webm',
    '.txt': 'text/plain',
    '.webmanifest': 'manifest',
};

const checked = new Set();
/** Asks for one published file once, and checks it is there and of its kind. */
async function checkFile(path, from) {
    if (checked.has(path)) return;
    checked.add(path);
    const response = await get(path);
    if (!response.ok) return fail(`${path} (named in ${from}) answers ${response.status}`);
    const ext = path.slice(path.lastIndexOf('.'));
    const type = response.headers.get('content-type') ?? '';
    if (TYPES[ext] && !type.includes(TYPES[ext])) fail(`${path} is served as "${type}", expected ${TYPES[ext]}`);
    if (['.js', '.css', '.webmanifest'].includes(ext)) {
        const text = await response.text();
        for (const [named] of text.matchAll(/\/s\/[0-9a-f]{10}\.\w+/g)) await checkFile(named, path);
        // A path the build should have rewritten but didn't
        for (const [left] of text.matchAll(/["'`(](?:\.\.\/|\/)?(?:assets|vendor)\/[\w.@/-]+\.\w+/g)) fail(`${path} still names ${left.slice(1)}`);
    }
}

try {
    const pages = (await readdir('.')).filter((file) => file.endsWith('.html'));
    for (const page of pages) {
        const path = page === 'index.html' ? '/' : `/${page.replace(/\.html$/, '')}`;
        const response = await get(path);
        if (!response.ok) {
            fail(`page ${path} answers ${response.status}`);
            continue;
        }
        const html = await response.text();
        if (!/<title>[^<]+<\/title>/.test(html)) fail(`page ${path} has no title`);
        if (page !== '404.html') {
            if (!html.includes(`rel="canonical" href="${SITE}${path === '/' ? '/' : path}"`)) fail(`page ${path} lacks its canonical address`);
            if (!html.includes(`property="og:image" content="${SITE}/share.png"`)) fail(`page ${path} lacks og:image`);
        }
        if (html.includes('<!-- include')) fail(`page ${path} still has an include marker`);
        // What the first load relies on (build.mjs): the stylesheet in the page, the fonts and the
        // page's own code fetched with it, and one file for the libraries
        if (!html.includes('<style>@font-face') || html.includes('rel="stylesheet"')) fail(`page ${path} doesn't carry the stylesheet inline`);
        if (!html.includes('rel="preload"') || !html.includes('as="font"')) fail(`page ${path} preloads no fonts`);
        if (!html.includes('rel="modulepreload"')) fail(`page ${path} doesn't fetch its own code ahead`);
        // The list js/main.js fetches linked pages' code from: every page's code, and only published files
        const listed = html.match(/<meta name="page-code" content='([^']+)'>/);
        if (!listed) fail(`page ${path} has no page-code list`);
        else {
            const code = JSON.parse(listed[1]);
            for (const namespace of ['home', 'about', 'philosophy', 'journey', 'notfound']) {
                if (!code[namespace]?.length) fail(`page ${path}'s page-code list has nothing for ${namespace}`);
            }
            for (const href of Object.values(code).flat()) await checkFile(href, `${path} page-code`);
        }
        if ((html.match(/<script src="\/s\/[0-9a-f]{10}\.js" defer/g) ?? []).length !== 1) fail(`page ${path} doesn't load the libraries as one file`);
        for (const [named] of html.matchAll(/\/s\/[0-9a-f]{10}\.\w+/g)) await checkFile(named, path);
    }

    // The site's own script names its files encoded (the obfuscation in build.mjs), so the lazily
    // loaded ones (Lenis, textmode, three.js) are not found above: every published file is asked
    // for as well.
    for (const file of await readdir('dist/s')) await checkFile(`/s/${file}`, 'dist/s');

    for (const [path, type] of [['/robots.txt', 'text/plain'], ['/sitemap.xml', 'xml'], ['/share.png', 'image/png']]) {
        const response = await get(path);
        if (!response.ok || !(response.headers.get('content-type') ?? '').includes(type)) fail(`${path} missing or not ${type}`);
    }
    // Every page the sitemap lists is a page the site has
    const sitemap = await readFile('sitemap.xml', 'utf8');
    for (const [, url] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
        const response = await get(url.replace(SITE, ''));
        if (!response.ok) fail(`sitemap lists ${url}, which answers ${response.status}`);
    }

    // The functions load, and the report function refuses what it should
    const { handler } = await import('./functions/greeting.mjs');
    if (typeof handler !== 'function') fail('functions/greeting.mjs exports no handler');
    const { default: report } = await import('./functions/report.mjs');
    const ask = (init) => report(new Request('http://x/', init), { deploy: { context: 'check' } });
    if ((await ask({ method: 'GET' })).status !== 405) fail('report function accepts GET');
    if ((await ask({ method: 'POST', headers: { 'sec-fetch-site': 'cross-site' }, body: '{"kind":"x"}' })).status !== 403) fail('report function accepts cross-site reports');
    if ((await ask({ method: 'POST', body: 'x'.repeat(5000) })).status !== 413) fail('report function accepts oversized reports');
    if ((await ask({ method: 'POST', body: 'not json' })).status !== 400) fail('report function accepts a body that is not JSON');

    console.log(`\nChecked ${pages.length} pages and ${checked.size} published files.`);
} finally {
    server.close();
}

if (failures.length) {
    console.error(`\n${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
    process.exit(1);
}
console.log('All good.');
