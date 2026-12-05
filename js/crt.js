// An old CRT television over a picture, after a video the owner gave (2026-10-24): the glass
// bulges, so the picture curves away at its edges into black corners; the bright parts bloom;
// red and blue part slightly at the edges; dark lines run between the rows; the corners dim;
// and, when it moves, a dark band of interference rolls up the screen every few seconds, with a
// little grain and flicker. It is one WebGL pass, so it runs on the graphics card.
// The bloom is the one soft glow on the site, the owner's exception for this screen.

const VERTEX = `
attribute vec2 corner;
varying vec2 uv;
void main() {
    uv = corner * 0.5 + 0.5;
    gl_Position = vec4(corner, 0.0, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
uniform sampler2D picture;
uniform vec2 size;      // the output, in device pixels
uniform float lines;    // scanlines from top to bottom
uniform float time;     // seconds
uniform float moving;   // 1 while it may move, 0 for a still
varying vec2 uv;

const float ROLL_EVERY = 6.0;  // seconds from one interference band to the next...
const float ROLL_TAKES = 0.9;  // ...which takes this long to roll up the screen
const float BAND = 0.09;       // its height, a share of the screen's

float noise(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// The glass bulges: the picture is pulled in towards its edges, more at the corners.
vec2 bulge(vec2 p) {
    p = p * 2.0 - 1.0;
    p += p * p.yx * p.yx * vec2(0.03, 0.09);
    return p * 0.5 + 0.5;
}

vec3 look(vec2 p) {
    return texture2D(picture, p).rgb;
}

void main() {
    vec2 p = bulge(uv);
    if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
    }
    vec2 pixel = 1.0 / size;
    float fromMiddle = length(uv - 0.5);

    // The interference band, rolling up from the bottom; inside it the picture slips sideways
    float roll = mod(time, ROLL_EVERY) / ROLL_TAKES;
    float bandY = roll * (1.0 + 2.0 * BAND) - BAND;
    float inBand = moving * step(roll, 1.0) * (1.0 - smoothstep(0.0, BAND, abs(p.y - bandY))); // p.y counts from the bottom
    p.x += inBand * 0.006 * sin(p.y * 90.0 + time * 40.0);

    // Red and blue part a little, more towards the edges
    vec2 split = vec2((0.7 + 1.6 * fromMiddle) * pixel.x * size.y / 174.0, 0.0); // about a page pixel or two
    vec3 color = vec3(look(p + split).r, look(p).g, look(p - split).b);

    // Bloom: the bright parts spill a soft light around them
    vec3 around = vec3(0.0);
    for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.785398;
        vec2 step1 = vec2(cos(a), sin(a)) * pixel * 3.0 * size.y / 174.0;
        around += look(p + step1) + look(p + step1 * 2.5);
    }
    around /= 16.0;
    color += max(around - 0.6, 0.0) * 0.7; // only the brightest, so the sign's words still read

    // Dark lines between the rows
    float row = sin(p.y * lines * 3.14159);
    color *= 0.72 + 0.28 * row * row;

    // The band darkens, with the fine checker of a weak signal in it
    float checker = mod(floor(p.x * size.x / 3.0) + floor(p.y * size.y / 3.0), 2.0);
    color *= 1.0 - inBand * (0.45 + 0.15 * checker);

    // Corners dim; a little grain and flicker
    color *= 1.0 - smoothstep(0.35, 0.75, fromMiddle) * 0.55;
    color += moving * (noise(uv * size + time) - 0.5) * 0.05;
    color *= 1.0 - moving * 0.03 * noise(vec2(floor(time * 12.0), 0.0));

    gl_FragColor = vec4(color, 1.0);
}`;

/**
 * Makes `canvas` an old television. Returns `{ draw(source, seconds, moving, lines) }`, which shows
 * the canvas `source` (the same size) through it, or null where WebGL isn't available: then draw
 * on `canvas` directly. `lines` is how many scanlines run down the screen.
 */
export function makeCrt(canvas) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) return null;

    const compile = (type, source) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
    };
    const vertex = compile(gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    if (!vertex || !fragment) return null;
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);

    // One rectangle over the whole canvas
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    // Smooth sampling: a television's picture is soft
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const uniform = (name) => gl.getUniformLocation(program, name);
    const [size, lineCount, time, moving] = ['size', 'lines', 'time', 'moving'].map(uniform);

    return {
        draw(source, seconds, isMoving, lines) {
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
            gl.uniform2f(size, canvas.width, canvas.height);
            gl.uniform1f(lineCount, lines);
            gl.uniform1f(time, seconds);
            gl.uniform1f(moving, isMoving ? 1 : 0);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        },
    };
}
