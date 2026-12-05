// Netlify Function: POST /api/report
// Keeps what js/report.js sends from visitors' browsers (script errors, features that failed to
// start, the page jumping by itself), so the owner can see what went wrong after the fact.
// Netlify keeps request logs only about an hour on this plan, so each report is also stored in
// Netlify Blobs, one entry per report under its day: read them with
//   netlify blobs:list reports --prefix 2026-11-05/   and   netlify blobs:get reports <key>
// MANUAL: nobody is told when one arrives; look now and then, and after each deploy.

import { getStore } from '@netlify/blobs';

const MAX_BODY = 4096; // bytes; a real report is well under 2 KB
const FIELDS = ['kind', 'message', 'source', 'stack', 'score', 'moved', 'backFromHidden', 'page', 'openFor', 'browser', 'screen'];
// Production's reports in one store; a draft deploy or a branch writes to its own, so testing
// there never mixes with what visitors sent (a store is shared by every deploy of the site).
const storeName = (context) => (context === 'production' ? 'reports' : `reports-${context || 'dev'}`);

const answer = (status) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

/** Takes only the known fields, each cut to a sensible length, from what the browser sent. */
function clean(payload) {
    const report = {};
    for (const field of FIELDS) {
        const value = payload?.[field];
        if (typeof value === 'number' || typeof value === 'boolean') report[field] = value;
        else if (typeof value === 'string') report[field] = value.slice(0, field === 'stack' ? 1000 : 300);
    }
    return report;
}

export default async (request, context) => {
    if (request.method !== 'POST') return answer(405);
    // Only this site's pages report, so another site can't fill the store from its visitors' browsers.
    if (request.headers.get('sec-fetch-site') === 'cross-site') return answer(403);

    // Refused before it is read when it says it is too big, and measured in bytes once read
    if (Number(request.headers.get('content-length')) > MAX_BODY) return answer(413);
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY) return answer(413);
    let report;
    try {
        report = clean(JSON.parse(text));
    } catch {
        return answer(400);
    }
    if (!report.kind) return answer(400);

    const time = new Date().toISOString();
    console.error('Visitor report:', JSON.stringify(report)); // in the function's log too, while it lasts

    try {
        const store = getStore(storeName(context?.deploy?.context));
        // A key no two reports share: the day (to list by), the time, and a random tail
        const key = `${time.slice(0, 10)}/${time.slice(11, 23)}-${crypto.randomUUID().slice(0, 8)}`;
        await store.setJSON(key, { time, country: context?.geo?.country?.code ?? null, ...report });
    } catch (error) {
        // Not stored (no Blobs here: the local server), but logged above.
        console.error('Report not stored:', error.message);
    }
    return answer(204);
};

// A browser sends at most five a visit (MAX_REPORTS in js/report.js); anything faster from one
// address is not a visitor, and Netlify turns it away (429) before the function runs or the
// store is written. The limit holds only on a path of the function's own: on the default
// /.netlify/functions/report it was registered but never applied (tested 2026-11-05).
export const config = {
    path: '/api/report',
    rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
