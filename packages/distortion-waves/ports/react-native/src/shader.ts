/* Distortion waves — the shader, in SkSL for React Native Skia.

   The SwiftUI library's three shaders (waveLens, waveBlurMask, waveBand in
   DistortionWaveShaders.metal) become one pass here, as in the React
   package's WebGL renderer: each pixel works out the field once, samples the
   two screens through the lens with their progressive blur, and lays the
   colour on top. The dots are drawn after it, as circles.

   The canvas lies over the live views and owns only the pixels the wave
   changes: where the lens moves, splits or blurs them, and where the screen
   that is not live underneath shows. Everywhere else it is clear, so what
   shows is the real view — sharp, current, still animating.

   Coordinates: `pos` arrives in points; the field works in the wave's own
   points (points / uK). The screens are image shaders in points. */

import { Skia } from "@shopify/react-native-skia";
import { COVER_ZONE, LUMPS } from "./model";

const SKSL = `
uniform shader c0;
uniform shader c1;
uniform shader c2;
uniform shader r0;
uniform shader r1;
uniform shader r2;
uniform shader lc0;
uniform shader lc1;
uniform shader lc2;
uniform shader lr0;
uniform shader lr1;
uniform shader lr2;

uniform float uF[19];
uniform vec2 uSize;
uniform float uK;
uniform float uPx;
uniform float uContent;
uniform float uRevealedOn;
uniform float uLens;
uniform float uSame;
uniform float uRound;
uniform float uFloor;
uniform float uLiveRevealed;
uniform float uLiveC;
uniform float uLiveR;
uniform float uAmplitude;
uniform float uLensWidth;
uniform float uAberration;
uniform float uBlur;
uniform float uBlurAhead;
uniform float uBlurBehind;
uniform float uNear;
uniform vec3 uPal[9];
uniform float uPalCount;
uniform vec3 uAhead;
uniform vec3 uBehind;
uniform float uLead;
uniform float uTail;
uniform float uStrength;
uniform float uRimWidth;
uniform float uRimSoftness;
uniform float uCorner;
uniform float uUneven;
uniform float uPulse;
uniform float uHairW;
uniform float uHairO;
uniform float uHairWhite;
uniform float uPixel;
uniform float uCellPx;
uniform float uLitPx;
uniform float uGhostPx;
uniform float uHalo;
uniform float uDustPx;
uniform float uDust;
uniform float uAnt;
uniform float uLinger;
uniform float uRimFade;
uniform float uClearStart;
uniform float uClearEnd;
uniform float uLight;
uniform vec3 uLumps[${LUMPS}];

const float coverZone = ${COVER_ZONE.toFixed(1)};
const float PI = 3.14159265;

float heldAt(vec2 p) {
  if (uF[16] <= 0.0) return 1.0;
  return smoothstep(uF[16] * 0.9, uF[16] * 1.8, length(p - vec2(uF[0], uF[1])));
}

// The signed distance to the front (d > 0: not reached yet), with the way out
// of it on screen (n), the point in the wave's turned frame (q), relative to
// the origin on screen (raw), and how fast the raw distance grows (g).
float fieldAt(vec2 p, out vec2 n, out vec2 q, out vec2 raw, out float g) {
  raw = p - vec2(uF[0], uF[1]);
  float cs = cos(uF[14]);
  float sn = sin(uF[14]);
  q = vec2(cs * raw.x + sn * raw.y, -sn * raw.x + cs * raw.y);
  float spine = uF[2];
  float radius = uF[3];
  float squash = uF[4];
  float time = uF[5];
  float swell = uF[7];
  float mx = q.x * squash;
  vec2 v = vec2(max(abs(mx) - spine, 0.0), q.y);
  float l = max(length(v), 1e-3);
  vec2 grad = vec2(v.x * sign(q.x) * squash, v.y) / l;
  g = max(length(grad), 1e-3);
  float bend;
  if (uF[15] > 0.5) {
    float a = atan(q.y, q.x);
    bend = 0.62 * sin(2.0 * a + time * 1.1) + 0.38 * sin(3.0 * a - time * 1.5 + 1.7);
  } else {
    float s = mx * 0.0058;
    bend = 0.62 * sin(s + time * 1.1) + 0.38 * sin(s * 2.1 - time * 1.5 + 1.7);
  }
  vec2 nn = grad / g;
  n = vec2(cs * nn.x - sn * nn.y, sn * nn.x + cs * nn.y);
  return (l - radius) / g + swell * bend;
}

vec4 over(vec4 a, vec4 b) {
  return a + b * (1.0 - a.a);
}

// One screen with its progressive blur: the near blurred copy over the sharp
// one, the far one over that, each taking over where the last one ends. Its
// live layers lie over each copy, blurred alike.
vec4 sideC(vec2 s, float tn, float tf) {
  vec2 uv = clamp(s, vec2(0.5), uSize - 0.5) * uK;
  vec4 col = vec4(c0.eval(uv));
  if (uLiveC > 0.5) col = over(vec4(lc0.eval(uv)), col);
  if (tn > 0.0) {
    vec4 b = vec4(c1.eval(uv));
    if (uLiveC > 0.5) b = over(vec4(lc1.eval(uv)), b);
    col = mix(col, b, tn);
  }
  if (tf > 0.0) {
    vec4 b = vec4(c2.eval(uv));
    if (uLiveC > 0.5) b = over(vec4(lc2.eval(uv)), b);
    col = mix(col, b, tf);
  }
  return col;
}

vec4 sideR(vec2 s, float tn, float tf) {
  vec2 uv = clamp(s, vec2(0.5), uSize - 0.5) * uK;
  vec4 col = vec4(r0.eval(uv));
  if (uLiveR > 0.5) col = over(vec4(lr0.eval(uv)), col);
  if (tn > 0.0) {
    vec4 b = vec4(r1.eval(uv));
    if (uLiveR > 0.5) b = over(vec4(lr1.eval(uv)), b);
    col = mix(col, b, tn);
  }
  if (tf > 0.0) {
    vec4 b = vec4(r2.eval(uv));
    if (uLiveR > 0.5) b = over(vec4(lr2.eval(uv)), b);
    col = mix(col, b, tf);
  }
  return col;
}

// How much each sample, from the red end to the blue end, gives to each channel.
vec3 spectrum(int i) {
  if (i == 0) return vec3(0.571, 0.0, 0.0);
  if (i == 1) return vec3(0.343, 0.206, 0.0);
  if (i == 2) return vec3(0.086, 0.588, 0.086);
  if (i == 3) return vec3(0.0, 0.206, 0.343);
  return vec3(0.0, 0.0, 0.571);
}

vec4 lensedC(vec2 s, vec2 split, float tn, float tf) {
  if (dot(split, split) < 0.0625) return sideC(s, tn, tf);
  vec4 o = vec4(0.0);
  for (int i = 0; i < 5; i++) {
    float along = float(i) / 4.0 * 2.0 - 1.0;
    vec4 c = sideC(s + split * along, tn, tf);
    o += vec4(c.rgb * spectrum(i), c.a * 0.2);
  }
  return o;
}

vec4 lensedR(vec2 s, vec2 split, float tn, float tf) {
  if (dot(split, split) < 0.0625) return sideR(s, tn, tf);
  vec4 o = vec4(0.0);
  for (int i = 0; i < 5; i++) {
    float along = float(i) / 4.0 * 2.0 - 1.0;
    vec4 c = sideR(s + split * along, tn, tf);
    o += vec4(c.rgb * spectrum(i), c.a * 0.2);
  }
  return o;
}

// Signed distance to a rect with Apple's continuous corners: a superellipse
// through the two points the curve has in common with Apple's.
float continuousRectSDF(vec2 p, vec2 halfSize, float radius) {
  float a = min(radius * 1.528665, min(halfSize.x, halfSize.y));
  vec2 q = abs(p) - (halfSize - a);
  if (q.x <= 0.0 || q.y <= 0.0) return max(abs(p.x) - halfSize.x, abs(p.y) - halfSize.y);
  float n = 3.26;
  vec2 u = q / a;
  float norm = pow(pow(u.x, n) + pow(u.y, n), 1.0 / n);
  vec2 gg = pow(u / max(norm, 1e-4), vec2(n - 1.0));
  return (norm - 1.0) * a / max(length(gg), 1e-3);
}

float edgeSDF(vec2 p, vec2 halfSize, float radius) {
  if (uRound < 0.5) return continuousRectSDF(p, halfSize, radius);
  float r = min(radius, min(halfSize.x, halfSize.y));
  vec2 q = abs(p) - (halfSize - r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Where a point is along the edge, clockwise from the top centre, pt; .y is
// the whole perimeter. From BorderBeamKit's borderPathCoord.
vec2 perimeterAt(vec2 p, vec2 halfSize, float r) {
  float ex = max(halfSize.x - r, 0.0);
  float ey = max(halfSize.y - r, 0.0);
  float arc = 0.5 * PI * r;
  float P = 4.0 * (ex + ey + arc);
  float ax = abs(p.x);
  float ay = abs(p.y);
  if (ax > ex && ay > ey) {
    vec2 v = p - vec2(sign(p.x) * ex, sign(p.y) * ey);
    float a;
    float base;
    if (p.x >= 0.0 && p.y < 0.0) { a = atan(v.x, -v.y); base = ex; }
    else if (p.x >= 0.0) { a = atan(v.y, v.x); base = ex + arc + 2.0 * ey; }
    else if (p.y >= 0.0) { a = atan(-v.x, v.y); base = 3.0 * ex + 2.0 * arc + 2.0 * ey; }
    else { a = atan(-v.y, -v.x); base = 3.0 * ex + 3.0 * arc + 4.0 * ey; }
    return vec2(base + r * clamp(a, 0.0, 0.5 * PI), P);
  }
  bool sideHit = ax > ex ? true : (ay > ey ? false : (halfSize.x - ax) < (halfSize.y - ay));
  if (sideHit) return vec2(p.x >= 0.0 ? ex + arc + (p.y + ey) : 3.0 * ex + 3.0 * arc + 2.0 * ey + (ey - p.y), P);
  return vec2(p.y < 0.0 ? (p.x >= 0.0 ? p.x : P + p.x) : ex + 2.0 * arc + 2.0 * ey + (ex - p.x), P);
}

// How thick the colour on the edges is at s along the perimeter, as a share
// of rimWidth: BorderBeamKit's glow, wrapped round the view.
float rimThickness(float s, float P) {
  float t = 0.08;
  for (int i = 0; i < ${LUMPS}; i++) {
    float ds = s - uLumps[i].x;
    ds -= P * floor(ds / P + 0.5);
    float k = ds / uLumps[i].y;
    t += uLumps[i].z * exp(-k * k);
  }
  return t / 1.0498;
}

// Interleaved gradient noise: enough to hide banding, not enough to see.
float dither(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5;
}

vec3 palAt(float k) {
  vec3 c = uPal[0];
  for (int i = 1; i < 9; i++) {
    if (float(i) == k) c = uPal[i];
  }
  return c;
}

// One colour from the ring of OKLab colours, mixed so neighbours never pass
// through grey.
vec3 paletteAt(float u) {
  float x = fract(u) * uPalCount;
  float i = min(floor(x), uPalCount - 1.0);
  float j = i + 1.0;
  if (j >= uPalCount) j = 0.0;
  float m = fract(x);
  m = m * m * (3.0 - 2.0 * m);
  return mix(palAt(i), palAt(j), m);
}

vec3 oklabToSRGB(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  vec3 lin = clamp(vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  ), 0.0, 1.0);
  return mix(12.92 * lin, 1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), lin));
}

// The palette flowing along the front at a point, in OKLab, without its
// fringes or its white line: the colour the dust keeps.
vec3 flowLab(vec2 q, float d, float time) {
  bool ring = uF[15] > 0.5;
  float turn = atan(q.y, q.x);
  float along = q.x * 0.0068;
  vec3 lab = paletteAt(0.62 + (ring ? turn / (2.0 * PI) : along * 0.2) + time * 0.13 + d * 0.0015 + (ring ? 0.0 : 0.05 * sin(q.y * 0.009 + time)));
  lab.yz *= 1.22;
  return lab;
}

// The front's colour at a point of its band, in OKLab: the palette flowing
// along it, the warm fringe ahead, the cool one behind and the white line
// riding just behind the front — a glow on a dark screen, a milky ring on a
// light one, so on a light surface (uLight) there is none.
vec3 bandLab(vec2 q, float d, float time) {
  bool ring = uF[15] > 0.5;
  float turn = atan(q.y, q.x);
  float along = q.x * 0.0068;
  float flow = 0.62 + (ring ? turn / (2.0 * PI) : along * 0.2) + time * 0.13 + d * 0.0015 + (ring ? 0.0 : 0.05 * sin(q.y * 0.009 + time));
  vec3 lab = paletteAt(flow);
  float ka = (d - 30.0) / 50.0;
  float kb = (d + 84.0) / 72.0;
  float kc = (d + 8.0) / 26.0;
  lab = mix(lab, uAhead, 0.5 * exp(-ka * ka));
  lab = mix(lab, uBehind, 0.5 * exp(-kb * kb));
  lab.yz *= 1.22;
  return mix(lab, vec3(0.99, 0.0, 0.0), 0.7 * (1.0 - uLight) * exp(-kc * kc));
}

// The wave's colour at p: its straight rgb, and how much of the view it
// covers in .a. core is the share of it that is the bright line riding the
// front; hairW the width of the hairline on the edge.
vec4 colourAt(vec2 p, float d, vec2 q, float g, float held, float hairW, out float core) {
  core = 0.0;
  float time = uF[5];
  float glow = uF[11];
  float rim = uF[13];
  vec2 c = p - uSize * 0.5;
  float inset = max(-edgeSDF(c, uSize * 0.5, uCorner), 0.0);
  bool nearEdge = rim > 0.0 && inset < max(uRimWidth * 2.2 * (1.0 + 1.9 * uUneven), hairW * 0.5 + 0.75);
  if (glow <= 0.0 && !nearEdge) return vec4(0.0);
  bool ring = uF[15] > 0.5;
  float turn = atan(q.y, q.x);
  float along = q.x * 0.0068;
  float lobes = ring
    ? 0.5 + 0.5 * sin(2.0 * turn + time * 1.4) * cos(turn - time * 0.7 + 1.2)
    : 0.5 + 0.5 * sin(along * 1.3 + time * 1.4) * cos(along * 0.6 - time * 0.7 + 1.2);
  float bandA = 0.0;
  if (glow > 0.0 && d < uLead) {
    if (d >= 0.0) {
      float k = 1.0 - d / uLead;
      bandA = k * k * k * (k * (k * 6.0 - 15.0) + 10.0);
    } else {
      bandA = pow(1.0 - clamp(-d / (uTail * mix(0.6, 1.3, lobes)), 0.0, 1.0), 2.3);
    }
    bandA *= glow * uStrength * mix(0.6, 1.0, exp(-inset / 140.0)) * held;
  }
  float aroundA = atan(c.y / uSize.y, c.x / uSize.x);
  float rimA = 0.0;
  float hairA = 0.0;
  float shimmer = 0.5;
  if (nearEdge) {
    vec2 edge = perimeterAt(c, uSize * 0.5, uCorner);
    float thickness = 1.0;
    if (uUneven > 0.0) thickness = max(1.0 + (rimThickness(edge.x, edge.y) - 1.0) * uUneven, 0.04);
    float hk = inset / (uRimWidth * thickness);
    float hug = exp(-hk * hk);
    float reached = 1.0 - smoothstep(-uLead * 0.7, uLead * 0.5, d);
    float kept = smoothstep(-uRimSoftness, uRimSoftness, d + (uF[3] - uF[12]) / g);
    shimmer = 0.5 + 0.5 * sin(time * 3.4 - edge.x / edge.y * 4.0 * PI);
    rimA = hug * reached * kept * rim * mix(1.0, 0.7 + 0.3 * shimmer, uPulse);
    if (hairW > 0.0) {
      float line = 1.0 - smoothstep(hairW * 0.5, hairW * 0.5 + 0.75 / uK, inset);
      float hairKept = smoothstep(-uRimSoftness, uRimSoftness, d + (uF[3] - uF[18]) / g);
      hairA = line * reached * hairKept * rim * uHairO
        * mix(0.5, 1.0, smoothstep(0.1, 1.5, thickness))
        * mix(1.0, 0.55 + 0.45 * shimmer, uPulse);
    }
  }
  float a = 1.0 - (1.0 - bandA) * (1.0 - rimA);
  float total = 1.0 - (1.0 - a) * (1.0 - hairA);
  if (total <= 0.0005) return vec4(0.0);
  vec3 lab = bandLab(q, d, time);
  float kc = (d + 8.0) / 26.0;
  float line = exp(-kc * kc);
  vec3 rimLab = paletteAt(aroundA / (2.0 * PI) + time * (0.12 + 0.25 * uPulse) + inset * 0.0012);
  rimLab.yz *= 1.1;
  lab = mix(lab, rimLab, rimA / (rimA + bandA + 1e-4));
  vec3 rgb = oklabToSRGB(lab);
  if (hairA > 0.0) {
    // the edge line leans to white on a dark surface, to near-black on a light one
    vec3 hair = mix(oklabToSRGB(rimLab), mix(vec3(1.0), vec3(0.05), uLight), uHairWhite * (0.5 + 0.5 * shimmer));
    rgb = (rgb * a * (1.0 - hairA) + hair * hairA) / total;
  }
  core = line * bandA / max(total, 1e-4);
  return vec4(rgb, total);
}

// ─── The dither (look="dither") ───
//
// voice-glow's dither, for the wave: its colour sampled on a grid of square
// pixels, each on or off by a 4×4 ordered dither of the colour's strength,
// the colour pushed vivid and cut to six levels on the same threshold so the
// steps between hues dither instead of banding; the pixels left off still
// show, faintly, as a grid where the colour is strong; and under it all a
// soft halo of the same colours.
//
// Its pixels are the voice's on a phone: a 3.2pt pitch, crisp, on or off by
// the voice's own lift of the colour's strength, and its halo — a blurred
// copy of the pixels — laid over them, so the gaps between them glow. The
// voice's glow always varies (its lobes move), so it never settles into an
// even screen; the wave's colour runs even for long stretches, along its band
// and its edges, so its strength is varied slowly as the voice's is.
//
// And the voice's dust. Its gathered beam travels along the bottom edge and
// leaves a strip of specks behind it: the cells it lit keep a charge that
// fades, and a cell shows a speck while its charge is above its own fixed
// threshold, so the trail thins out pixel by pixel. The wave's light that
// travels along the edges is the wipe that takes their colour away: the edge
// pixels it passes leave their dust. Worked out from when the wipe passed
// each cell, so it scrubs and reverses with the rest of the wave.

vec3 vivid(vec3 c, float k) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return clamp(l + (c - l) * k, 0.0, 1.0);
}

// How many of the pixels light for a colour this strong, 0–1: the voice's lift.
float density(float a) {
  return min(1.0, pow(a, 0.65) * 1.15);
}

// A variation of the colour's strength, 0.4–1.2 in patches about 120pt
// across, drifting as the voice's lobes do, so an even colour reads as an
// organic scatter rather than an even screen.
float organic(vec2 p, float time) {
  float a = sin(p.x * 0.047 + time * 0.9) * sin(p.y * 0.041 - time * 0.7);
  float b = sin((p.x - p.y) * 0.029 + time * 0.5 + 1.3);
  return 0.8 + 0.4 * (0.55 * a + 0.45 * b);
}

// Before the launch the colour is a faint haze round the ring that falls onto
// the source. Evenly faint, it would dither into an even screen; gathered
// onto the ring, as the voice gathers its faint glow into a lit core, it is a
// band of pixels closing onto the source with a scatter either side.
float gathered(float a, float d) {
  if (uF[17] > 0.5) return a;
  float k = d / 45.0;
  return min(1.0, a * exp(-k * k) * 4.5);
}

float hash21(vec2 c) {
  return fract(sin(dot(c + vec2(17.0, 31.0), vec2(127.1, 311.7))) * 43758.5453);
}

// A cell's dust on the edges: the charge the edge colour left it when the
// wipe went past, faded by the time since; its colour into rgb.
float edgeDust(vec2 p, float d, float g, float inset, out vec3 rgb) {
  rgb = vec3(0.0);
  if (uDust <= 0.0 || uF[17] < 0.5 || uF[13] <= 0.0) return 0.0;
  if (inset > uRimWidth * 4.0 * (1.0 + 1.9 * uUneven)) return 0.0;
  // When the wipe reached the cell: clearRadius = the cell's distance. Its
  // ease-in-out's y is a smoothstep of the curve's parameter, inverted.
  float m = (uF[3] + d * g - uClearStart) / max(uClearEnd - uClearStart, 1.0);
  if (m <= 0.0 || m >= 1.0) return 0.0;
  float u = 0.5 - sin(asin(1.0 - 2.0 * m) / 3.0);
  float w = 1.0 - u;
  float x = 3.0 * w * w * u * 0.42 + 3.0 * w * u * u * 0.58 + u * u * u;
  float age = uF[5] - (uAnt + uLinger + x * uRimFade);
  if (age <= 0.0) return 0.0;
  // How lit the edge was there, before the wipe (with the edges' own fade
  // in and out, so the dust goes with them as the wave ends).
  vec2 c = p - uSize * 0.5;
  vec2 edge = perimeterAt(c, uSize * 0.5, uCorner);
  float thickness = 1.0;
  if (uUneven > 0.0) thickness = max(1.0 + (rimThickness(edge.x, edge.y) - 1.0) * uUneven, 0.04);
  // The strip of dust is wider than the colour, as the voice's beam is
  // taller than its brightest row.
  float hk = inset / (uRimWidth * thickness * 1.8);
  float v = density(exp(-hk * hk) * uF[13]);
  if (v < 0.3) return 0.0;
  vec3 lab = paletteAt(atan(c.y / uSize.y, c.x / uSize.x) / (2.0 * PI) + uF[5] * (0.12 + 0.25 * uPulse) + inset * 0.0012);
  lab.yz *= 1.1;
  rgb = oklabToSRGB(lab);
  return v * exp(-age / uDust);
}

// A colour as the pixels show it: vivid, whiter toward full strength, each
// channel cut to six levels on the pixel's threshold. On a light surface it
// stays its colour, as the glow loses its near-white core there: white pixels
// would be lost on white.
vec3 cutColour(vec3 rgb, float v, float t) {
  vec3 c = vivid(rgb, 1.35);
  float lift = (1.0 - uLight) * max(0.0, v - 0.7) / 0.3;
  return min(vec3(5.0), floor((c + (1.0 - c) * lift * 0.6) * 5.0 + t)) / 5.0;
}

float bayer2(float x, float y) {
  return x < 0.5 ? (y < 0.5 ? 0.0 : 3.0) : (y < 0.5 ? 2.0 : 1.0);
}

// The 4×4 Bayer threshold of a cell, in (0, 1).
float bayer4(vec2 cell) {
  float x = mod(cell.x, 4.0);
  float y = mod(cell.y, 4.0);
  float m = 4.0 * bayer2(mod(x, 2.0), mod(y, 2.0)) + bayer2(floor(x / 2.0), floor(y / 2.0));
  return (m + 0.5) / 16.0;
}

// 1 inside a square of size device pixels centred in its cell.
float inSquare(vec2 local, float cell, float size) {
  vec2 o = abs(local - cell * 0.5);
  return (o.x < size * 0.5 && o.y < size * 0.5) ? 1.0 : 0.0;
}

half4 main(vec2 pos) {
  vec2 p = pos / uK;
  vec2 fragPx = pos * uPx;

  vec2 n;
  vec2 q;
  vec2 raw;
  float g;
  float d = fieldAt(p, n, q, raw, g);
  float energy = uF[6];
  float gravity = uF[10];
  float held = heldAt(p);

  // ─── The two screens, through the swell (waveLens) ───
  vec2 s = p;
  vec2 split = vec2(0.0);
  if (uLens > 0.5) {
    float u = d / (uLensWidth * (d > 0.0 ? 0.85 : 1.5));
    float lift = exp(-u * u);
    float r = max(length(raw), 1.0);
    vec2 swollen = n * energy * uAmplitude * lift * held;
    vec2 inward = raw / r;
    s = p - swollen + inward * gravity * exp(-r / 900.0) * held;
    split = (swollen - inward * gravity * exp(-r / 240.0) * held) * uAberration;
  }
  // The progressive blur, read where the pixel is (waveBlurMask).
  float bu = d / (d > 0.0 ? uBlurAhead : uBlurBehind);
  float radius = energy * uBlur * exp(-bu * bu) * held;
  float tn = clamp(radius / max(uNear, 1e-3), 0.0, 1.0);
  tn = tn * tn * (3.0 - 2.0 * tn);
  float tf = clamp((radius - uNear) / max(uBlur - uNear, 1e-3), 0.0, 1.0);
  tf = tf * tf * (3.0 - 2.0 * tf);

  float cover = 1.0;
  if (uContent > 0.5 && uF[17] > 0.5) cover = smoothstep(-coverZone, coverZone, d);
  if (uContent < 0.5) cover = 0.0;

  // How much of this pixel the canvas owns: where the lens moves, splits or
  // blurs the screen, and where the screen that is not live underneath
  // shows. Each reaches 1 well before its effect can be seen, so the hand-over
  // to the live view has no seam.
  float own = uFloor;
  if (own < 1.0) {
    float moved = max(smoothstep(0.03, 0.4, length(s - p)), smoothstep(0.03, 0.4, length(split)));
    own = max(own, max(moved, smoothstep(0.0, 0.6, radius)));
    if (uSame < 0.5) {
      if (uLiveRevealed > 0.5) own = max(own, smoothstep(0.0, 0.1, cover));
      else if (uRevealedOn > 0.5) own = max(own, 1.0 - smoothstep(0.9, 1.0, cover));
    }
  }

  vec4 col = vec4(0.0);
  if (own > 0.0) {
    if (uSame > 0.5) {
      col = lensedC(s, split, tn, tf);
    } else {
      bool showRevealed = uRevealedOn > 0.5 && d <= coverZone + 6.0 && cover < 1.0;
      if (showRevealed) col = lensedR(s, split, tn, tf);
      if (cover > 0.0) col = mix(col, lensedC(s, split, tn, tf), cover);
    }
  }
  // Where the canvas does not own the pixel the live view shows through it —
  // all but the live layers, which only the canvas draws: those it draws as
  // they are.
  vec4 live = vec4(0.0);
  if (own < 1.0 && (uLiveC > 0.5 || uLiveR > 0.5)) {
    vec2 uv = p * uK;
    vec4 lc = uLiveC > 0.5 ? vec4(lc0.eval(uv)) : vec4(0.0);
    vec4 lr = uLiveR > 0.5 ? vec4(lr0.eval(uv)) : vec4(0.0);
    live = uSame > 0.5 ? lc : mix(lr, lc, cover);
  }
  col = col * own + live * (1.0 - own);

  // ─── The colour (waveBand) ───
  float core;
  if (uPixel < 0.5) {
    vec4 cl = colourAt(p, d, q, g, held, uHairW, core);
    if (cl.a <= 0.0005) return half4(col + vec4(vec3(dither(fragPx) / 255.0), 0.0) * col.a);
    float noise = dither(fragPx) * 2.0 / 255.0;
    // The colour over the screens, premultiplied, so it lies as well over the
    // live view where the canvas is clear.
    float over = clamp(cl.a + noise, 0.0, 1.0);
    return half4(col.rgb * (1.0 - over) + clamp(cl.rgb + noise, 0.0, 1.0) * over, col.a * (1.0 - over) + over);
  }

  // ─── The dither ───
  vec4 outc = col;
  float time = uF[5];
  // The pixel: the colour at its cell's centre, in device pixels so every
  // square has the same crisp size. The hairline is the cells on the edge.
  vec2 cellI = floor(fragPx / uCellPx);
  vec2 local = fragPx - cellI * uCellPx;
  vec2 pc = (cellI + 0.5) * uCellPx / uPx / uK;
  float sdfC = edgeSDF(pc - uSize * 0.5, uSize * 0.5, uCorner);
  if (sdfC <= 0.0) {
    vec2 nc;
    vec2 qc;
    vec2 rawc;
    float gc;
    float dc = fieldAt(pc, nc, qc, rawc, gc);
    float corec;
    vec4 cc = colourAt(pc, dc, qc, gc, heldAt(pc), max(uHairW, uCellPx / uPx / uK), corec);
    float v = density(gathered(cc.a, dc) * organic(pc, time));
    float t = bayer4(cellI);
    float lit = 0.0;
    vec3 pix = vec3(0.0);
    if (cc.a > 0.004 && v >= t * 0.92 + 0.03) {
      // Pixels on the front's bright line swell with it, up to the cell,
      // so the line reads solid.
      float grow = 0.6 * corec * smoothstep(0.6, 1.0, v);
      lit = inSquare(local, uCellPx, min(uCellPx, uLitPx + 2.0 * floor(uLitPx * grow * 0.5 + 0.5)));
      pix = cutColour(cc.rgb, v, t);
    } else {
      // Where the edges' colour has been wiped, its dust, in place of the
      // faint grid.
      vec3 drgb;
      float charge = edgeDust(pc, dc, gc, -sdfC, drgb);
      float th = 0.22 + 0.78 * hash21(cellI);
      if (charge > th) {
        lit = inSquare(local, uCellPx, uDustPx) * min(1.0, (charge - th) * 5.0) * 0.9;
        // Left by the edge's brightest pixels, which the voice whitens.
        pix = cutColour(drgb, 0.92, t);
      } else if (cc.a > 0.004 && v >= 0.06) {
        lit = inSquare(local, uCellPx, uGhostPx) * 0.16;
        pix = cutColour(cc.rgb, v, t);
      }
    }
    if (lit > 0.0) outc = vec4(outc.rgb * (1.0 - lit) + pix * lit, outc.a * (1.0 - lit) + lit);
  }
  // The halo, over the pixels as the voice lays its blurred copy of them:
  // the gaps between dense pixels glow with their colour.
  vec4 hl = colourAt(p, d, q, g, held, uHairW, core);
  if (hl.a > 0.0005) {
    float ha = clamp(uHalo * 0.61 * density(gathered(hl.a, d) * organic(p, time)), 0.0, 1.0);
    outc = vec4(outc.rgb * (1.0 - ha) + vivid(hl.rgb, 1.3) * ha, outc.a * (1.0 - ha) + ha);
  }
  return half4(outc);
}
`;

/** The wave's runtime effect, compiled once for the app. */
export const WAVE_EFFECT = (() => {
  const effect = Skia.RuntimeEffect.Make(SKSL);
  if (!effect) throw new Error("distortion-waves: the wave shader did not compile");
  return effect;
})();

/** The order the shader declares its uniforms in, each with its float count. */
export const UNIFORM_FLOATS = 19 + 2 + 1 + 1 + 9 + 7 + 27 + 1 + 3 + 3 + 11 + 5 + 8 + LUMPS * 3;
