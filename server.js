// Local development server: serves the static site and runs the Netlify greeting
// function at the same URL it has in production.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');

const PORT = process.env.PORT || 3000;
const app = express();

app.get('/.netlify/functions/greeting', async (req, res) => {
    const { handler } = await import('./functions/greeting.mjs');
    const { statusCode, headers, body } = await handler({ queryStringParameters: req.query });
    res.status(statusCode).set(headers).send(body);
});

// The visitor reports (js/report.js). Locally there is no Blobs store, so the function only logs
// them; the browser sends nothing from localhost unless localStorage.reportLocally is 'true'.
app.post('/api/report', express.text({ type: '*/*', limit: '8kb' }), async (req, res) => {
    const { default: handle } = await import('./functions/report.mjs');
    const request = new Request(`http://localhost${req.originalUrl}`, {
        method: 'POST',
        headers: { 'sec-fetch-site': req.get('sec-fetch-site') ?? '' },
        body: typeof req.body === 'string' ? req.body : '',
    });
    const response = await handle(request, { deploy: { context: 'dev' } });
    res.status(response.status).end();
});

// The third-party files, straight from node_modules under their plain names (see vendor.mjs).
app.get('/vendor/:file', async (req, res, next) => {
    const { VENDOR } = await import('./vendor.mjs');
    const file = VENDOR[req.params.file];
    if (file) res.sendFile(file.source, { root: __dirname });
    else next();
});

// The pages, with their shared parts and the art's row counts filled in (see pages.mjs).
// Like Netlify's pretty URLs, /about is about.html.
app.get(['/', '/:page'], async (req, res, next) => {
    const name = (req.params.page ?? 'index').replace(/\.html$/, '');
    if (!/^[\w-]+$/.test(name) || !fs.existsSync(path.join(__dirname, `${name}.html`))) return next();
    const { renderPage } = await import('./pages.mjs');
    res.type('html').send(renderPage(`${name}.html`));
});

app.use(express.static(__dirname));

// Anything else is the page Netlify shows where nothing was found, with its status.
app.use(async (req, res) => {
    const { renderPage } = await import('./pages.mjs');
    res.status(404).type('html').send(renderPage('404.html'));
});

app.listen(PORT, () => {
    console.log(`Profile site running at http://localhost:${PORT}`);
    if (!process.env.COHERE_API_KEY) {
        console.warn('COHERE_API_KEY is not set; the chat bubble will show its fallback greeting.');
    }
});
