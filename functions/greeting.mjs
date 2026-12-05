// Netlify Function: GET /.netlify/functions/greeting?timeOfDay=morning|afternoon|evening
// Asks an LLM for a fresh one-line greeting so the Cohere key never reaches the browser.
// Any failure returns an error status; the page then falls back to its own greetings.

// Cohere's OpenAI-compatible endpoint; a free trial key from dashboard.cohere.com is enough.
const API_URL = 'https://api.cohere.ai/compatibility/v1/chat/completions';
// MANUAL: nothing updates this. Cohere retires models; when this one goes, the function fails,
// the card quietly shows only its built-in greetings, and the name has to be changed here.
// Current models: https://docs.cohere.com/docs/models
const MODEL = 'command-a-03-2025';
const TIMES_OF_DAY = ['morning', 'afternoon', 'evening'];
const MAX_GREETING_LENGTH = 45; // one line of the card's greeting box on desktop, two on a phone
const TIMEOUT_MS = 6000;
const ATTEMPTS = 2; // the model now and then runs over MAX_GREETING_LENGTH; it gets one more go
const SHARED_CACHE_SECONDS = 60 * 60; // 24 model calls a day per time of day at most, whatever the traffic

// One is picked at random per request, so repeated visits don't get the same phrasing.
const STYLES = [
    'warm and simple',
    'playful',
    'calm and thoughtful',
    'a little poetic',
    'curious, phrased as a gentle question',
    'upbeat',
    'with a light philosophical touch',
    'like greeting an old friend',
];

const SYSTEM_PROMPT = [
    "You write the greeting shown in the dialogue box of the profile card on Hnan's personal website.",
    'Hnan is a video editor and philosophy enthusiast; the greeting is spoken by Hnan to a visitor who just arrived.',
    'Reply with the greeting only: a single line of at most 6 words, in English, plain text.',
    'No quotation marks, no emoji, no hashtags, no explanations.',
].join(' ');

const json = (statusCode, payload, headers = { 'Cache-Control': 'no-store' }) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(payload),
});

// A greeting is kept on Netlify's CDN and served to every visitor in that time of day until it
// expires, so the model isn't called for each of them. Browsers always ask the CDN again.
// `durable` shares the stored greeting between all of the CDN's nodes instead of one copy per node.
const SHARED_CACHE_HEADERS = {
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Netlify-CDN-Cache-Control': `public, durable, s-maxage=${SHARED_CACHE_SECONDS}`,
    'Netlify-Vary': 'query=timeOfDay', // any other query parameter must not split the cache
};

/** Reduces model output to one clean line, or null if it isn't usable as a greeting. */
function cleanGreeting(text) {
    const line = (text ?? '')
        .trim()
        .split('\n')[0]
        .trim()
        .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '');
    return line && line.length <= MAX_GREETING_LENGTH ? line : null;
}

export async function handler(event) {
    const apiKey = process.env.COHERE_API_KEY;
    const { timeOfDay } = event.queryStringParameters ?? {};

    if (!apiKey) {
        console.error('COHERE_API_KEY is not set.');
        return json(500, { error: 'Server configuration error.' });
    }
    // Only this site's pages may ask, so other sites can't spend the model's quota from their
    // visitors' browsers. (They couldn't read the answer anyway: there is no CORS header.) Not
    // cached, so the CDN never hands this refusal to the site's own visitors.
    if (event.headers?.['sec-fetch-site'] === 'cross-site') {
        return json(403, { error: 'Not available.' });
    }
    if (!TIMES_OF_DAY.includes(timeOfDay)) {
        return json(400, { error: "Invalid 'timeOfDay' parameter. Use 'morning', 'afternoon', or 'evening'." });
    }

    // Both attempts share one time limit, so a retry can't make the visitor wait any longer.
    const signal = AbortSignal.timeout(TIMEOUT_MS);

    try {
        for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
            const style = STYLES[Math.floor(Math.random() * STYLES.length)];
            const request = `Greet a visitor arriving in the ${timeOfDay}. Make it ${style}.`;
            const response = await fetch(API_URL, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    model: MODEL,
                    messages: [
                        { role: 'system', content: SYSTEM_PROMPT },
                        { role: 'user', content: request },
                    ],
                    max_tokens: 30,
                    temperature: 0.9,
                }),
                signal,
            });

            if (!response.ok) {
                // Log upstream details server-side only; they are not for the client.
                console.error(`Cohere responded ${response.status}:`, await response.text());
                return json(502, { error: 'Failed to fetch greeting from upstream API.' });
            }

            const result = await response.json();
            const greeting = cleanGreeting(result.choices?.[0]?.message?.content);
            // `until` is when the CDN stops handing this answer out: it is stored with it, so every
            // visitor gets the same moment, and each browser keeps the greeting exactly that long
            // (js/pages/home.js), so no two devices show different ones for the same hour.
            if (greeting) return json(200, { greeting, until: Date.now() + SHARED_CACHE_SECONDS * 1000 }, SHARED_CACHE_HEADERS);
            console.error(`Unusable greeting from model (attempt ${attempt} of ${ATTEMPTS}):`, result.choices?.[0]?.message?.content);
        }
        return json(502, { error: 'Upstream API returned an unusable greeting.' });
    } catch (error) {
        console.error('Error calling Cohere:', error);
        return json(502, { error: 'Failed to fetch greeting from upstream API.' });
    }
}
