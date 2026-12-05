# there-is

A personal site built as a small pixel-art journey: a profile card, a page of philosophy with light RPG mechanics, an About page that assembles itself, and a 3D night walk you unlock at the end.

**Live:** https://there-is.netlify.app

> The portfolio section is still on its way.

## What's inside

### Profile card (`index.html`)
- Interactive card that flips on desktop, with a greeting typed into an RPG-style dialogue box. The greeting is written by a language model for the time of day (morning, afternoon or night), through a serverless function, so no API key ever reaches the browser
- Pixel crystals as section markers, a drifting orbit dot around the avatar, buttons with a pressed state and a light that follows the cursor
- Progress (LV and WISDOM) carried over from the philosophy page
- A slowly twinkling star field behind everything

### Philosophy (`philosophy.html`)
- A typewriter title with a human rhythm: uneven keystrokes, pauses between words, the odd hesitation
- An ASCII banner that reacts to the mouse, and a hidden pixel-art night town behind it (five quick clicks)
- An ASCII hourglass drawn from the curve of its glass, with sand simulated grain by grain, so the crater, the stream and the pile form on their own and flip with the glass
- Quotes whose key words glow letter by letter; clicking one shows a pixel-art portrait of its author
- A night scene drawn in code: a figure under a tree watching shooting stars, a lantern, fireflies; click the sky to drop a star
- A closing street scene seen through an old CRT (WebGL: curved screen, scanlines, bloom, colour fringing, rolling interference), with a tree that grows, sheds and grows again
- A small wisp of a star that follows the cursor and turns gold over anything clickable
- RPG layer: status bar, dialogue boxes, a first-visit tour, a save point and background music with a pixel volume bar
- Keyboard reachable (Tab, then Enter or Space), and a calmer version for reduced motion

### About (`about.html`)
- On desktop the page is built in front of you by pixel cursors: one types the title, one drags the Chapters box into place, chapters slide in from the edge. Click or press a key to finish it at once; reduced motion shows the page whole

### The journey (`journey.html`)
- Unlocked at LV 5: a 3D night walk (Three.js) from the hill, across fields and a river, through a sleeping town, up to a hilltop under falling stars
- Kept pixel art: rendered at a third of the screen, every pixel locked to the night palette with 4×4 dithering, then scaled up sharp at 20 frames a second
- Music plays through YouTube's own player in an RPG-style music box

## Built with

- Vanilla JavaScript, HTML and CSS, one module per page
- [GSAP](https://gsap.com) and [Barba.js](https://barba.js.org) for page transitions, [Anime.js](https://animejs.com), [Lenis](https://lenis.darkroom.engineering) for smooth scrolling
- [Three.js](https://threejs.org) for the journey, textmode.js for the marquee
- Canvas, WebGL and the Web Audio API (the scroll indicator follows the music)
- Fonts: Press Start 2P and Spectral, self-hosted
- Netlify Functions (greeting, error reports stored in Netlify Blobs) and an Edge Function
- Build: esbuild, html-minifier-terser and sharp

Every library and font is installed from npm and served from the site itself, not a CDN.

## Run it locally

The pages need the local server (not `file://`): it fills in the shared partials, serves libraries from `node_modules` at `/vendor`, and runs the greeting function.

```bash
npm install
npm start
```

Then open http://localhost:3000. For a model-written greeting, put a `COHERE_API_KEY` in a `.env` file; without it the card picks one of its built-in greetings.

## Build

```bash
npm run build   # writes dist/
npm run check   # builds, then checks every page and file before a deploy
```

The build fills in each page's shared parts and minifies it, publishes every file under a content hash (`/s/<hash>.<ext>`) so it can be cached for a year, splits the JavaScript per page, converts images to WebP, and inlines the CSS. Lighthouse (mobile) on the live site: 99 / 99 / 100.

## Project layout

```
index.html, philosophy.html, about.html, journey.html, 404.html
css/styles.css          all styling
js/main.js              entry point: Barba setup and the page list
js/pages/               one module per page (init / cleanup)
js/*.js                 one file per effect (stars, hourglass, crt, journey-world, ...)
partials/               parts shared by every page
functions/              Netlify Functions: greeting, report
netlify/edge-functions/ refuses opening the site's files directly in a tab
assets/                 ASCII art, audio, images
build.mjs, pages.mjs, vendor.mjs, check.mjs, server.js
```

## Rights

© The owner of there-is.netlify.app. All rights reserved. The code is shared so people can read how the site works; it is not licensed for reuse. Third-party libraries keep their own licenses.
