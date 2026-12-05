// Netlify Edge Function: the site's files are for its pages, not for opening by themselves.
// A browser tab or frame asking for one directly (its URL typed in, "open image in new tab")
// sends Sec-Fetch-Dest: document and is refused. The pages' own requests (scripts, styles,
// pictures, sounds, fonts, the manifest, the art fetched as text) say what they are and pass
// through to the CDN as before. A download that fakes the header still gets the file; this only
// stops the casual look.

export default async (request, context) => {
    if (request.headers.get('sec-fetch-dest') === 'document') {
        return new Response('Not available.', {
            status: 403,
            headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        });
    }
    return context.next();
};

export const config = { path: '/s/*' }; // where the build publishes every file (build.mjs)
