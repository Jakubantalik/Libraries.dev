/* Studio agent — the parameter surface the agent is allowed to touch.
 *
 * One spec per library. It is the single source of truth for three things
 * that must never drift apart: the JSON Schema handed to the model, the
 * server-side validation of what comes back, and the prose the model reads
 * to know what a prop *means* ("duration" is not self-explanatory when the
 * request is "calmer").
 *
 * Ranges here mirror the Studio's own sliders exactly (see
 * sites/home/src/studio/beam.tsx). A range that drifts wider than the knob
 * lets the agent set a value the user cannot then nudge by hand.
 */

export type ParamSpec =
  | {
      kind: "number";
      /** Inclusive bounds, matching the knob. */
      min: number;
      max: number;
      /** Knob step. Applied values are snapped to it. */
      step: number;
      /** What this prop does, in the vocabulary a designer would use. */
      describe: string;
      /** Only meaningful while this predicate holds; see `relevant`. */
      when?: string;
    }
  | { kind: "enum"; values: readonly string[]; describe: string; when?: string }
  | { kind: "boolean"; describe: string; when?: string }
  /** Any #rgb / #rrggbb colour. The knob offers swatches plus a picker, so
      the agent gets the same reach: name a few good swatches in `describe`
      but accept any hex the request calls for. */
  | { kind: "color"; describe: string; when?: string }
  /** The library's core, as source the agent may rewrite: the orb's frame
      function, the beam's stylesheet, the goo filter chain, a fragment
      shader. `contract` is the whole brief for writing one — what it
      receives, what it must return, what it must keep. An empty string
      restores the stock core. Validation is static (size and a hygiene
      blocklist); the browser compiles it and reports a failure back on the
      next turn. */
  | { kind: "code"; lang: CodeLang; describe: string; contract: string; when?: string };

export type CodeLang = "js" | "css" | "glsl" | "svg" | "path";

export interface LibrarySpec {
  /** Display name, used in the system prompt. */
  label: string;
  /** One paragraph on what the library renders, so the model can reason
      about which props serve a mood word. */
  about: string;
  params: Record<string, ParamSpec>;
  /** Which params actually do something given the current settings. A prop
      that is inert right now is dropped from the schema entirely, so the
      model never spends a turn setting something with no visible effect. */
  relevant: (params: Record<string, unknown>) => string[];
}

export const BEAM_SPEC: LibrarySpec = {
  label: "Beam",
  about:
    "BorderBeam draws an animated light beam travelling around a card's border. " +
    "The 'rotate' family (types md, sm, line) sweeps a gradient around the edge; " +
    "the 'pulse' family (pulse-inner, pulse-outside) breathes a glow in or out from it. " +
    "Perceived calm comes mostly from duration (longer is calmer) and strength; " +
    "perceived warmth or coolness comes from hueShift and colorVariant; " +
    "perceived weight comes from brightness, saturation and the glow spreads. " +
    "Every type is built from three stacked layers, each with its own opacity multiplier: the stroke " +
    "(a crisp 1px hairline running along the card's edge), the inner glow (soft light hugging the edge) " +
    "and the bloom (the wide, diffuse outer halo). A request about one part of the glow — 'drop the thin " +
    "line', 'less halo', 'only the hairline' — is a per-layer move on those multipliers, not a strength change.",
  params: {
    size: {
      kind: "enum",
      values: ["md", "sm", "line", "pulse-inner", "pulse-outside"],
      describe:
        "Beam type. md = large rotating sweep, sm = small dot-lit card, line = thin travelling line, " +
        "pulse-inner = glow breathing inward, pulse-outside = glow blooming outward. " +
        "Changing this also switches family, so pick it first when the request is about the effect's character.",
    },
    colorVariant: {
      kind: "enum",
      values: ["colorful", "mono", "ocean", "sunset", "forest", "candy", "ice", "gold"],
      describe:
        "Palette. colorful = full spectrum, mono = single neutral, ocean = blues/teals (reads cool), " +
        "sunset = oranges/pinks (reads warm), forest = greens/teals, candy = pinks/magentas, " +
        "ice = cyans and pale blues (reads crisp), gold = ambers and yellows (reads premium).",
    },
    strength: {
      kind: "number",
      min: 0,
      max: 100,
      step: 1,
      describe: "Overall intensity of the beam, in percent. Lower reads subtler and calmer.",
    },
    duration: {
      kind: "number",
      min: 0.5,
      max: 6,
      step: 0.02,
      describe:
        "Seconds for one full travel. This is the strongest lever on how frantic or calm the effect feels — " +
        "raise it for 'calmer', 'slower', 'more relaxed'; lower it for 'snappier', 'more urgent'.",
    },
    glowSize: {
      kind: "number",
      min: 0.25,
      max: 3,
      step: 0.05,
      describe:
        "Multiplies the blur radius of every glow layer. Below 1 reads tighter and crisper; above 1 the halo " +
        "spreads wider and softer.",
    },
    strokeOpacity: {
      kind: "number",
      min: 0,
      max: 2,
      step: 0.05,
      describe:
        "Opacity multiplier for the stroke layer — the crisp 1px hairline along the card's edge. " +
        "0 removes the hairline entirely and leaves only the soft glow; above 1 hardens the edge.",
    },
    innerOpacity: {
      kind: "number",
      min: 0,
      max: 2,
      step: 0.05,
      describe:
        "Opacity multiplier for the inner glow — the soft light hugging the edge just inside the hairline. " +
        "0 removes it; above 1 makes the edge read lit from within.",
    },
    bloomOpacity: {
      kind: "number",
      min: 0,
      max: 2,
      step: 0.05,
      describe:
        "Opacity multiplier for the bloom — the wide, diffuse outer halo. 0 removes the halo and keeps the " +
        "beam tight to the edge; above 1 spills more light onto the surroundings.",
    },
    brightness: {
      kind: "number",
      min: 0.5,
      max: 2.2,
      step: 0.05,
      describe: "Glow brightness multiplier. Above ~1.6 reads hot and attention-grabbing.",
    },
    saturation: {
      kind: "number",
      min: 0.4,
      max: 2.2,
      step: 0.05,
      describe: "Colour saturation multiplier. Low values read muted and expensive; high values read neon.",
    },
    hueRange: {
      kind: "number",
      min: 0,
      max: 120,
      step: 1,
      describe:
        "Degrees of hue the gradient spans. Narrow (under ~20) reads as one considered colour; " +
        "wide reads rainbow.",
      when: "staticColors is false",
    },
    hueShift: {
      kind: "number",
      min: -180,
      max: 180,
      step: 5,
      describe:
        "Rotates the whole palette, in degrees. Negative shifts toward cool blues/violets, " +
        "positive toward warm oranges/reds. The main lever for 'cooler' or 'warmer'.",
      when: "staticColors is false",
    },
    staticColors: {
      kind: "boolean",
      describe: "Freeze the palette instead of cycling hues. Reads calmer and more restrained.",
    },
    radius: {
      kind: "number",
      min: 0,
      max: 32,
      step: 1,
      describe: "Card corner radius in px. Higher reads softer and friendlier; 0 reads technical.",
    },
    spikes: {
      kind: "number",
      min: 0,
      max: 2,
      step: 0.05,
      describe: "How pronounced the line's leading spike is. 0 is a flat line, 2 is a sharp comet head.",
      when: "size is line",
    },
    glowSx: {
      kind: "number",
      min: 0.5,
      max: 2,
      step: 0.05,
      describe: "Horizontal spread of the pulse glow.",
      when: "size is pulse-inner or pulse-outside",
    },
    glowSy: {
      kind: "number",
      min: 0.5,
      max: 2,
      step: 0.05,
      describe: "Vertical spread of the pulse glow.",
      when: "size is pulse-inner or pulse-outside",
    },
    glowBoost: {
      kind: "number",
      min: 0.5,
      max: 2,
      step: 0.05,
      describe: "Overall gain on the pulse glow.",
      when: "size is pulse-inner or pulse-outside",
    },
    core: {
      kind: "code",
      lang: "css",
      describe:
        "The beam's stylesheet, rebuilt. Use it when the request changes what the beam IS — a different " +
        "shape of light, a layer the library does not draw, motion the knobs cannot express — while keeping " +
        "the selected type.",
      contract:
        "Write CSS that is appended after the library's generated stylesheet for this instance, so it can " +
        "override any rule or add new ones. Write {id} wherever the instance id belongs and it is " +
        "substituted per instance: the root is [data-beam=\"{id}\"], the light layers are its ::before " +
        "and ::after pseudo-elements plus the child [data-beam-bloom], and every keyframe is named " +
        "<name>-{id}. The stock stylesheet you are shown uses the same {id} placeholder. Keep the " +
        "--beam-* custom properties meaningful where you can (strength, hue, the per-layer opacities), " +
        "keep the layers pointer-events: none and inside the root, and keep to plain CSS: no url(), " +
        "@import or vendor hacks. Redefine a keyframe under the same name to change its motion.",
    },
    cardScale: {
      kind: "enum",
      values: ["s", "m", "l"],
      describe: "Preview card size. Cosmetic to the preview only — it is not a library prop.",
      when: "size is not sm",
    },
    active: {
      kind: "boolean",
      describe: "Whether the animation is running. Set false only if the user asks to pause or freeze it.",
    },
    look: {
      kind: "enum",
      values: ["glow", "dither"],
      describe:
        "How the beam is drawn. glow = soft CSS gradients (every styling knob applies). dither = small square " +
        "pixels on a canvas, in each type's own tuned dither (sm the comet on a pill, md lenses of light along " +
        "the edge, line the sweep along the bottom, the pulses an exhale with drifting dust), with dust where " +
        "the light has been and lit pixels that fly to the pointer. In dither only strength, duration, " +
        "colorVariant and radius apply.",
    },
    mood: {
      kind: "enum",
      values: ["off", "on", "confused", "frustrated"],
      describe:
        "Pairing with Libraries' Mood recognition model (dither only). off = always the calm look; on = the " +
        "beam follows the model's live reading of the pointer; confused / frustrated hold that look to preview " +
        "it (confused is calmer and less dense, frustrated calmer still with muted colours).",
      when: "look is dither",
    },
  },
  relevant(params) {
    const size = String(params.size ?? "md");
    const isPulse = size === "pulse-inner" || size === "pulse-outside";
    const staticColors = params.staticColors === true;
    if (params.look === "dither") {
      const keys = ["size", "look", "mood", "colorVariant", "strength", "duration", "radius", "active"];
      if (size !== "sm") keys.push("cardScale");
      return keys;
    }
    const keys: string[] = [
      "size",
      "colorVariant",
      "strength",
      "duration",
      "glowSize",
      "strokeOpacity",
      "innerOpacity",
      "bloomOpacity",
      "brightness",
      "saturation",
      "staticColors",
      "radius",
      "active",
    ];
    keys.push("core", "look");
    if (!staticColors) keys.push("hueRange", "hueShift");
    if (size === "line") keys.push("spikes");
    if (isPulse) keys.push("glowSx", "glowSy", "glowBoost");
    if (size !== "sm") keys.push("cardScale");
    return keys;
  },
};

export const ORB_SPEC: LibrarySpec = {
  label: "Orb",
  about:
    "ThinkingOrb is the small animated blob an assistant shows while it is working. " +
    "Nine hand-authored states each have their own character — the state is the effect, " +
    "not a parameter of it, so a request about what the orb is 'doing' usually means changing state. " +
    "Speed governs urgency, ink governs mood, dots governs how dense and busy it reads. " +
    "Beyond those, each state exposes its own engine knobs (listed with the state they apply to): the " +
    "orbit paths and particle count of working, the scan of searching, the wiring of connecting, the " +
    "plait of weaving, the sash of composing and breathing, and the outline of shaping — which can hold " +
    "a circle, triangle or square instead of cycling. A request for a shape the orb does not have " +
    "('square', 'triangle') means switching to shaping and holding that shape, in one call.",
  params: {
    state: {
      kind: "enum",
      values: [
        "working", "searching", "solving", "listening",
        "connecting", "weaving", "composing", "breathing", "shaping",
      ],
      describe:
        "The orb's animation. breathing is the calmest and most idle; listening is attentive and gentle; " +
        "working and solving read busy and effortful; searching and connecting sweep outward; " +
        "weaving, composing and shaping are the more intricate, crafted-looking ones. " +
        "Pick the state first when the request describes a mood or an activity.",
    },
    size: {
      kind: "enum",
      values: ["64", "32", "20"],
      describe:
        "Pixel size. 64 is the standalone orb and 20 the inline-with-text size, each hand-tuned; " +
        "32 is the compact avatar size interpolated between them. Nothing in between these three.",
    },
    speed: {
      kind: "number",
      min: 25,
      max: 300,
      step: 5,
      describe:
        "Animation speed as a percentage of normal. Below ~70 reads calm and deliberate, " +
        "above ~150 reads urgent or frantic. The main lever for 'calmer' and 'more energetic'.",
    },
    ink: {
      kind: "color",
      describe:
        "Ink colour as a hex value; the depth shading is kept on top of it. The panel's swatches are " +
        "#ededed neutral grey (stock, most restrained), #7cd4ff sky blue (cool, technical), #ffd28f amber (warm), " +
        "#ff9ec9 pink (playful), #9fe8a8 mint (fresh, calm) — but any hex works, so a named colour " +
        "('deep purple', 'brand red') gets the hex that matches it, not the nearest swatch.",
    },
    dots: {
      kind: "number",
      min: 0.4,
      max: 2,
      step: 0.05,
      describe:
        "Density multiplier for the particles. Below 1 reads sparse and minimal; above 1 reads dense and busy.",
    },
    dotSize: {
      kind: "number",
      min: 0.5,
      max: 2,
      step: 0.05,
      describe:
        "Radius multiplier for every dot. Below 1 reads finer and more delicate; above 1 reads bolder " +
        "and heavier. Independent of dots, which sets how many there are.",
    },
    shape: {
      kind: "enum",
      values: ["cycle", "circle", "triangle", "square"],
      describe:
        "What the dotted outline holds. cycle is the tuned circle → triangle → square loop; the other " +
        "three freeze on that one shape (it still breathes). The only way to get a square or triangle orb.",
      when: "state is shaping",
    },
    spread: {
      kind: "number",
      min: 0.8,
      max: 2,
      step: 0.05,
      describe: "How far the figure spreads from the centre — its overall footprint inside the canvas.",
      when: "state is shaping or connecting",
    },
    ghostOpacity: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.05,
      describe:
        "Opacity of the faint orbit paths the particles run on. 0 leaves only the moving particles, " +
        "which reads sparser and more mysterious; 1 draws the full cage of rings.",
      when: "state is working",
    },
    particles: {
      kind: "number",
      min: 1,
      max: 8,
      step: 1,
      describe: "Particles per orbit. More reads busier and more effortful.",
      when: "state is working",
    },
    scanSpeed: {
      kind: "number",
      min: 0.5,
      max: 8,
      step: 0.1,
      describe: "How fast the scan meridian sweeps the globe relative to its spin. Higher reads more urgent.",
      when: "state is searching",
    },
    scanDim: {
      kind: "number",
      min: 0.1,
      max: 1,
      step: 0.05,
      describe:
        "Brightness of the dots the scan is not touching. Low values fade the globe so only the sweep " +
        "reads; 1 shows the whole globe evenly.",
      when: "state is searching",
    },
    linkThreshold: {
      kind: "number",
      min: 0.3,
      max: 1.2,
      step: 0.02,
      describe:
        "How close two nodes must be to grow an edge. Low values give a sparse, barely-connected " +
        "constellation; high values a dense mesh.",
      when: "state is connecting",
    },
    signals: {
      kind: "number",
      min: 0,
      max: 12,
      step: 1,
      describe: "Bright packets running along the wiring. 0 is a still constellation.",
      when: "state is connecting",
    },
    lineWidth: {
      kind: "number",
      min: 0.3,
      max: 2.5,
      step: 0.1,
      describe: "Thickness of the edges between nodes.",
      when: "state is connecting",
    },
    turns: {
      kind: "number",
      min: 1,
      max: 6,
      step: 0.5,
      describe: "How many times each strand wraps pole to pole. Fewer reads looser; more reads tightly plaited.",
      when: "state is weaving",
    },
    wobble: {
      kind: "number",
      min: 0,
      max: 2.5,
      step: 0.05,
      describe:
        "Depth of the undulation running through the band. 0 is a clean, still band or ring; " +
        "high values read stormy.",
      when: "state is composing or breathing",
    },
    bandWidth: {
      kind: "number",
      min: 1,
      max: 6,
      step: 0.1,
      describe: "Width of the band, as a multiplier on its lanes. Narrow reads as a thin ring; wide as a sash.",
      when: "state is composing or breathing",
    },
    spin: {
      kind: "number",
      min: 0,
      max: 2,
      step: 0.05,
      describe:
        "3D tumble of the band's plane. 0 (the tuned default) keeps it fixed with only the undulation " +
        "travelling; above 0 sets the whole band precessing.",
      when: "state is composing or breathing",
    },
    paused: {
      kind: "boolean",
      describe: "Freeze the animation. Set true only if the user asks to pause or stop it.",
    },
    gravity: {
      kind: "boolean",
      describe:
        "The orb pulls at the pointer: as the cursor nears, the side of it facing the orb trails toward the " +
        "orb's centre — the pointer itself stays exactly where it is, nothing rotates or scales. An interaction " +
        "effect, not a look — turn it on when the request is about the cursor, hover, or the orb feeling " +
        "physical or magnetic.",
    },
    gravityReach: {
      kind: "number", min: 24, max: 240, step: 4,
      describe: "How far outside the orb's edge the pull is felt, in px.",
      when: "gravity is true",
    },
    gravityPull: {
      kind: "number", min: 0, max: 48, step: 1,
      describe: "How far the pointer trails toward the orb on contact, in px. The pointer itself never moves.",
      when: "gravity is true",
    },
    gravityBend: {
      kind: "number", min: 0, max: 24, step: 0.5,
      describe: "How far the pointer's body leans toward the orb on contact, in px. The tip stays pinned.",
      when: "gravity is true",
    },
    gravityTaper: {
      kind: "number", min: 1, max: 4, step: 0.05,
      describe: "How the bend is spread along the body: 1 bends evenly from the tip out; higher keeps the tip end firm and bends the far end hardest.",
      when: "gravity is true",
    },
    gravityCurve: {
      kind: "number", min: 1, max: 4, step: 0.05,
      describe: "How late the pull builds: higher keeps the pointer free until it is close, then grabs.",
      when: "gravity is true",
    },
    gravityFalloff: {
      kind: "number", min: 2, max: 120, step: 2,
      describe: "Width in px of the band across the pointer over which the tail fades from the side facing the orb to the far side: small keeps it to the facing edge, large lets the whole body trail.",
      when: "gravity is true",
    },
    gravityInertia: {
      kind: "number", min: 0, max: 1, step: 0.05,
      describe: "How much the pointer lags behind the pull. 0 follows instantly; higher reads heavier.",
      when: "gravity is true",
    },
    gravityHandover: {
      kind: "number", min: 0, max: 1, step: 0.05,
      describe: "How slowly the pull swings to the next orb when the nearest changes. 0 flips at once; higher glides.",
      when: "gravity is true",
    },
    gravitySquash: {
      kind: "number", min: 0, max: 3, step: 0.05,
      describe: "Extra bend and tail when the orb lies off the pointer tip's side (up-left), where the pull shortens the body and reads weaker than a stretch. 0 leaves both sides equal in pixels; higher evens the feel.",
      when: "gravity is true",
    },
    gravityBlur: {
      kind: "number", min: 0, max: 24, step: 0.5,
      describe: "Progressive blur along the pointer's tail, in px: crisp at the pointer, this soft at the far end. 0 keeps the tail sharp.",
      when: "gravity is true",
    },
    core: {
      kind: "code",
      lang: "js",
      describe:
        "The selected state's geometry, rebuilt as a new frame function. Use it when the request changes " +
        "what the orb IS — a cube instead of a sphere, a spiral, a different figure — while keeping the " +
        "selected state's character and motion. Prefer this over switching state.",
      contract:
        "Write the BODY of a JavaScript function with the signature (size, t, o, h): `size` is the canvas " +
        "size in CSS px, `t` the animation clock in seconds (already multiplied by the state's speed), `o` " +
        "the resolved draw options (the same keys the stock function reads — keep honouring them), and `h` " +
        "a helper object with finalizeFrame(dots, lines, rMin), makeProj(yaw, tilt, cx, cy, scale) -> " +
        "(x, y, z) => [px, py, z], radiusScale(size, pow), fibDir(i, n), hashD(a, b), vnoise(x, y), " +
        "lerp(a, b, f), frac(x) and angleDelta(a, b) — exactly the toolkit the stock function is written " +
        "with, called as h.finalizeFrame(...) and so on. Return h.finalizeFrame(dots, lines, o.rMin), where " +
        "each dot is {x, y, z, r, white, a?} in canvas pixels (white 0..1 is the ink value, 0 darkest on " +
        "paper; a is optional alpha) and each line is {x1, y1, x2, y2, white, a?, w}. Plain JavaScript, " +
        "no types, no imports, no DOM or globals, Math only; keep it under ~120 lines and start from the " +
        "stock source you are shown so the state's motion survives the new geometry.",
    },
  },
  relevant(params) {
    const state = String(params.state ?? "working");
    const keys = ["state", "size", "speed", "ink", "dots", "dotSize", "paused", "core", "gravity"];
    if (params.gravity === true) keys.push("gravityReach", "gravityPull", "gravityBend", "gravityTaper", "gravityCurve", "gravityFalloff", "gravityInertia", "gravityHandover", "gravitySquash", "gravityBlur");
    if (state === "shaping") keys.push("shape", "spread");
    if (state === "connecting") keys.push("spread", "linkThreshold", "signals", "lineWidth");
    if (state === "working") keys.push("ghostOpacity", "particles");
    if (state === "searching") keys.push("scanSpeed", "scanDim");
    if (state === "weaving") keys.push("turns");
    if (state === "composing" || state === "breathing") keys.push("wobble", "bandWidth", "spin");
    return keys;
  },
};

export const METAL_SPEC: LibrarySpec = {
  label: "Metal",
  about:
    "MetalFx renders a liquid-metal shader behind a button or a circular icon button, with a glow and " +
    "a reflection of nearby elements. Perceived expense comes from restraint — lower strength and glow " +
    "read more premium than the maximum, which reads like a demo.",
  params: {
    variant: {
      kind: "enum",
      values: ["button", "circle"],
      describe:
        "Shape. button is a wide pill with a label; circle is a round icon button. " +
        "Changing this resets shaderScale and ringCssPx to that shape's tuned baseline, so if you are " +
        "changing both, send the variant and the values you want in the same call.",
    },
    preset: {
      kind: "enum",
      values: ["chromatic", "silver", "gold"],
      describe:
        "Metal colour. chromatic is iridescent and colourful, silver is neutral and restrained (the most " +
        "'premium' of the three), gold is warm and showy.",
    },
    strength: {
      kind: "number",
      min: 0,
      max: 100,
      step: 1,
      describe:
        "Intensity of the metal effect, in percent. The single strongest lever on how loud the whole thing " +
        "reads — drop it for 'subtler', 'calmer', 'more premium'.",
    },
    shaderScale: {
      kind: "number",
      min: 0.6,
      max: 3,
      step: 0.05,
      describe:
        "Zoom on the shader pattern. Low values give large, slow, liquid shapes; high values give a fine, " +
        "busy, metallic grain. Baselines are 1.6 for button and 1.3 for circle.",
    },
    ring: {
      kind: "number",
      min: 0.5,
      max: 4,
      step: 0.25,
      describe:
        "Width of the bright rim around the edge, in px. Thicker reads chunkier and more toy-like; " +
        "thinner reads sharper. Baselines are 1 for button and 2 for circle.",
    },
    disableGlow: {
      kind: "boolean",
      describe: "Turn the glow off entirely. Reads flatter and more restrained than merely lowering it.",
    },
    disableReflection: {
      kind: "boolean",
      describe:
        "Stop reflecting nearby elements. The reflection is what sells the material, so turning it off " +
        "makes it read more like flat colour — only do this if asked.",
    },
    paused: {
      kind: "boolean",
      describe: "Freeze the shader. Set true only if the user asks to pause or stop it.",
    },
    core: {
      kind: "code",
      lang: "glsl",
      describe:
        "The metal's fragment shader, rebuilt. Use it when the request changes the material itself — a " +
        "different flow, pattern or lighting the knobs cannot express — while keeping the selected shape " +
        "and colour preset.",
      contract:
        "Write a complete WebGL 1 fragment shader (GLSL ES 1.00: `precision highp float;`, `gl_FragColor`, " +
        "`texture2D`). Keep every uniform declaration from the stock source with the same names and types " +
        "— the engine uploads exactly those — and keep writing gl_FragColor with alpha multiplied by " +
        "u_shaderOpacity so strength still works. Start from the stock source you are shown; it is the " +
        "material the presets were tuned on.",
    },
  },
  relevant(params) {
    const keys = [
      "variant", "preset", "strength", "shaderScale", "ring",
      "disableGlow", "disableReflection", "paused", "core",
    ];
    return keys;
  },
};

export const IMAGE_SPEC: LibrarySpec = {
  label: "Image",
  about:
    "ImageGeneration is the shader that plays while an image is being generated, then reveals it. " +
    "The preset is the effect's whole character; strength, speed and pixelScale tune it. " +
    "The card background is the colour the shader reasons against, so it changes the mood of the whole tile.",
  params: {
    preset: {
      kind: "enum",
      values: ["pixels-organic", "pixels-mechanic", "sweep-gradient"],
      describe:
        "The effect. pixels-organic is soft and cloud-like, pixels-mechanic is sharp and grid-locked " +
        "(reads technical), sweep-gradient is a smooth wash with no pixel structure (the calmest). " +
        "Pick this first when the request is about the effect's character rather than its intensity.",
    },
    strength: {
      kind: "number",
      min: 0,
      max: 100,
      step: 1,
      describe:
        "Effect intensity in percent, where 50 is the preset's own default look and 100 is its full boost. " +
        "Below 50 is subtler than the preset intends.",
    },
    speed: {
      kind: "number",
      min: 25,
      max: 300,
      step: 5,
      describe:
        "Animation speed as a percentage of normal. Lower reads calmer and more considered; " +
        "higher reads urgent.",
    },
    palette: {
      kind: "enum",
      values: ["preset", "ocean", "ember", "mono"],
      describe:
        "Colour override. preset keeps the effect's own palette; ocean is cool blues; ember is warm " +
        "oranges and reds; mono is greyscale (the most restrained). The lever for 'warmer' and 'cooler'.",
    },
    cardBg: {
      kind: "color",
      describe:
        "Card background the shader sits on, as a hex value. It shows as \"default\" while untouched — the " +
        "theme's own card colour (#242424 dark, #EEEEEF light). The panel's swatches are #1B1B1B neutral " +
        "charcoal, #101018 near-black ink (deepest), #1a2330 navy (cool), #241a2e plum (warm), but any hex " +
        "works. Keep it dark on the dark theme and light on the light one, or the reveal loses contrast.",
    },
    pixelScale: {
      kind: "number",
      min: 0.5,
      max: 2,
      step: 0.05,
      describe:
        "Size of the pixel cells. Below 1 gives finer, denser cells; above 1 gives chunkier, more obvious " +
        "blocks. Barely visible on sweep-gradient, which has no pixel structure.",
    },
    paused: {
      kind: "boolean",
      describe: "Freeze the animation. Set true only if the user asks to pause or stop it.",
    },
    core: {
      kind: "code",
      lang: "glsl",
      describe:
        "The effect's fragment shader, rebuilt. Use it when the request changes what the effect IS — a " +
        "different cell shape, a new pattern, a different reveal texture — while keeping the selected preset.",
      contract:
        "The stock shader you are shown has two halves: a prelude (uniforms, noise, palette, and " +
        "computeEffect(), which colours a point for the selected preset) and main(), which lays that " +
        "colour onto the card as the cell mosaic — grid, cell mask, highlight, edge fade, alpha. You send " +
        "ONLY the second half: your source must start at `void main() {` (any new helper functions you " +
        "need go before it, in your source) and it is appended after the stock prelude, so every uniform " +
        "and helper the prelude declares is already in scope — do not redeclare them. GLSL ES 1.00 " +
        "syntax (`gl_FragColor`; three.js adds the version line and precision — do not write them). Keep " +
        "writing gl_FragColor with alpha multiplied by u_shaderOpacity, keep computeEffect() as the colour " +
        "source and honour u_dotMode, u_cellSize and u_gap so the knobs still act. A different cell " +
        "shape, mask or layout is a rewrite of main()'s mosaic block; a different colour field is a new " +
        "helper called from main() in place of computeEffect().",
    },
  },
  relevant(params) {
    const keys = ["preset", "strength", "speed", "palette", "cardBg", "paused", "core"];
    // The gradient preset has no pixel grid for this to act on.
    if (params.preset !== "sweep-gradient") keys.push("pixelScale");
    return keys;
  },
};

export const GOOEY_SPEC: LibrarySpec = {
  label: "Gooey",
  about:
    "liquid-gooey makes elements behave like drops of liquid that merge and stretch. It has four distinct " +
    "effects and the effect decides which knobs exist at all: morph (a menu blooming out of a button), " +
    "move (a slider thumb that stretches and trails), bend (a card that bows as it is dragged), and " +
    "melt (two cards that fuse into one another). Surface knobs — blur, contrast, waviness, fill — are " +
    "shared by morph, move and bend; melt carries its own complete set instead. " +
    "Gooiness is blur and contrast together: more blur with less contrast reads soft and syrupy, " +
    "less blur with more contrast reads tight and beady.",
  params: {
    effect: {
      kind: "enum",
      values: ["morph", "move", "bend", "melt"],
      describe:
        "Which of the four effects is shown. This changes the entire knob set, so change it only when the " +
        "user is asking for a different effect, not merely a different feel.",
    },
    blur: {
      kind: "number",
      min: 0,
      max: 16,
      step: 0.5,
      describe: "Goo blur. Higher fuses shapes together sooner and reads softer and more liquid.",
      when: "effect is morph, move or bend",
    },
    contrast: {
      kind: "number",
      min: 4,
      max: 40,
      step: 1,
      describe:
        "Threshold sharpness of the goo. Higher gives crisp, defined edges; lower lets shapes stay hazy.",
      when: "effect is morph, move or bend",
    },
    waviness: {
      kind: "number",
      min: 0,
      max: 8,
      step: 0.5,
      describe: "Ripple along the liquid's edge. 0 is a clean contour; higher reads unstable and organic.",
      when: "effect is morph, move or bend",
    },
    fill: {
      kind: "enum",
      values: ["default", "#e9e9e9", "#7cd4ff", "#ffd28f"],
      describe:
        "Liquid colour. default is the effect's own dark surface, #e9e9e9 light grey, #7cd4ff sky (cool), " +
        "#ffd28f amber (warm). Use the literal value, not the name.",
      when: "effect is morph, move or bend",
    },
    morphDuration: {
      kind: "number",
      min: 80,
      max: 1200,
      step: 10,
      describe: "Milliseconds for the menu to open. Longer reads calmer and more deliberate.",
      when: "effect is morph",
    },
    morphEasing: {
      kind: "enum",
      values: ["Bouncy", "Smooth", "Snappy"],
      describe:
        "Opening curve. Bouncy overshoots and reads playful; Smooth is even and neutral; " +
        "Snappy decelerates hard and reads precise and expensive.",
      when: "effect is morph",
    },
    morphStagger: {
      kind: "number",
      min: 0,
      max: 200,
      step: 5,
      describe:
        "Milliseconds between each item appearing. 0 makes them arrive together; higher reads more " +
        "choreographed and unhurried.",
      when: "effect is morph",
    },
    morphSpread: {
      kind: "number",
      min: 0.4,
      max: 2,
      step: 0.05,
      describe: "How far the items travel from the button. Lower is tighter and more compact.",
      when: "effect is morph",
    },
    morphAnticipation: {
      kind: "number",
      min: 0,
      max: 24,
      step: 1,
      describe:
        "Pixels the items pull back before launching. Anticipation is what makes motion read " +
        "characterful rather than mechanical; 0 removes it entirely.",
      when: "effect is morph",
    },
    moveSpringiness: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.05,
      describe: "How much the thumb springs toward the cursor. Higher reads bouncier and more alive.",
      when: "effect is move",
    },
    moveWobble: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.05,
      describe: "Residual wobble after it settles. 0 stops dead; higher keeps jiggling.",
      when: "effect is move",
    },
    moveStretch: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.02,
      describe: "How far the liquid stretches while moving. The main lever on how gooey the drag feels.",
      when: "effect is move",
    },
    moveTrail: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.025,
      describe: "How much liquid is left trailing behind the thumb. Higher reads thicker and more viscous.",
      when: "effect is move",
    },
    bendVertical: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.05,
      describe: "How much the card bows along its vertical axis as it is dragged. Higher reads floppier.",
      when: "effect is bend",
    },
    bendHorizontal: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.05,
      describe: "How much the left and right edges curve. Higher reads rubbery.",
      when: "effect is bend",
    },
    bendContent: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.05,
      describe:
        "How much the content inside bends with the card. 0 keeps text flat and readable while the card " +
        "deforms around it.",
      when: "effect is bend",
    },
    meltBlur: {
      kind: "number",
      min: 0,
      max: 20,
      step: 0.5,
      describe: "Goo blur for melt. Higher makes the two cards fuse from further apart.",
      when: "effect is melt",
    },
    meltContrast: {
      kind: "number",
      min: 10,
      max: 80,
      step: 1,
      describe: "Edge sharpness of the melt. Higher gives a crisp boundary as they merge.",
      when: "effect is melt",
    },
    meltReach: {
      kind: "number",
      min: 0,
      max: 2,
      step: 0.05,
      describe: "Distance at which the cards start reaching for each other. Higher fuses them sooner.",
      when: "effect is melt",
    },
    meltFade: {
      kind: "number",
      min: 0,
      max: 40,
      step: 1,
      describe: "How softly the merged edge fades out. Higher reads more vaporous.",
      when: "effect is melt",
    },
    meltWarp: {
      kind: "number",
      min: 0,
      max: 40,
      step: 1,
      describe: "Distortion of the surfaces as they meet. 0 keeps them undistorted; higher reads molten.",
      when: "effect is melt",
    },
    meltMarbling: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.05,
      describe: "How much the two cards' contents swirl into each other rather than simply overlapping.",
      when: "effect is melt",
    },
    meltGravity: {
      kind: "number",
      min: 0,
      max: 4,
      step: 0.1,
      describe: "Downward pull on the liquid. Higher makes it sag and drip; 0 leaves it weightless.",
      when: "effect is melt",
    },
    core: {
      kind: "code",
      lang: "svg",
      describe:
        "The liquid's SVG filter chain, rebuilt. Use it when the request changes the surface itself — a " +
        "different edge, a texture, a lighting model, a shape the goo maths cannot make — while keeping " +
        "the selected effect.",
      contract:
        "Write the SVG filter primitives that replace the library's goo chain inside its <filter>. The " +
        "input is SourceGraphic (the crisp silhouettes of every piece); the LAST primitive's output is " +
        "what paints, so end with the result you want shown. The stock chain you are shown blurs, then " +
        "raises alpha contrast (the goo), then optionally displaces (waviness), then composites the " +
        "silhouette back and layers shadows; keep the result name `shape` for the merged silhouette if " +
        "you keep shadows, since inset and spread passes read a binarised copy of it. Only fe* elements " +
        "(feGaussianBlur, feColorMatrix, feComposite, feMorphology, feOffset, feFlood, feTurbulence, " +
        "feDisplacementMap, feDiffuseLighting, feSpecularLighting, feMerge/feMergeNode, feImage is NOT " +
        "allowed) with plain attributes — no scripts, no hrefs, no event attributes.",
    },
  },
  relevant(params) {
    const effect = String(params.effect ?? "morph");
    const keys = ["core", "effect"];
    if (effect !== "melt") keys.push("blur", "contrast", "waviness", "fill");
    if (effect === "morph") {
      keys.push("morphDuration", "morphEasing", "morphStagger", "morphSpread", "morphAnticipation");
    }
    if (effect === "move") keys.push("moveSpringiness", "moveWobble", "moveStretch", "moveTrail");
    if (effect === "bend") keys.push("bendVertical", "bendHorizontal", "bendContent");
    if (effect === "melt") {
      keys.push("meltBlur", "meltContrast", "meltReach", "meltFade", "meltWarp", "meltMarbling", "meltGravity");
    }
    return keys;
  },
};

export const VOICE_SPEC: LibrarySpec = {
  label: "Voice",
  about:
    "VoiceBeam paints a colourful glow along the bottom edge of the element it wraps — a chat input, a " +
    "recording pill or a phone screen — that rises and blooms with the voice. Three layers stack inside " +
    "the box: a 1px edge stroke, a soft inner light, and a blurred bloom, all shaped by the same beam. A " +
    "thin band of light traces the glow's ceiling and the colours warp underneath it. While the reply is " +
    "being thought through (the Processing source) the glow gathers into one travelling beam that sweeps " +
    "the range. The type sets the host it is tuned for; every other prop is a multiplier on that tuning, " +
    "so reach for the response and shape props for mood words and the styling props for intensity.",
  params: {
    type: {
      kind: "enum",
      values: ["default", "pill", "mobile"],
      describe:
        "Which host the effect is tuned for: default is a chat input, pill a small recording pill, mobile " +
        "a full phone screen. Changing it re-tunes every other prop to that type's defaults, so set it " +
        "alone on a turn unless the user asked for both at once.",
    },
    look: {
      kind: "enum",
      values: ["glow", "dots", "lines"],
      describe:
        "How the voice is drawn. glow is coloured light — gradients, a band of light and a blurred bloom. " +
        "dots is a gently domed sheet of white dots seen in perspective (near-black ink on the light theme), " +
        "in the dotted language of the Thinking orbs: the voice raises hills out of it, one per spectrum band, " +
        "and when the voice drops the dots fall back under gravity with a small bounce. lines is the same " +
        "sheet drawn as lines — rows across it like a ridgeline landscape, columns into the depth, or a grid — " +
        "solid, so a raised ridge hides the lines behind it. The palette, saturation, hue and band props do " +
        "nothing in dots or lines. Reach for dots when the request is monochrome, minimal, physical, 3D, " +
        "textured or 'like the orbs'; for lines when it is graphic, technical, terrain, wireframe or " +
        "'like a sound wave'.",
    },
    dotSize: {
      kind: "number",
      min: 0.4,
      max: 2.5,
      step: 0.05,
      describe: "Dot radius, as a multiplier. Larger reads bolder and brighter; smaller finer and more delicate.",
      when: "look is dots",
    },
    dotGap: {
      kind: "number",
      min: 0.6,
      max: 2.5,
      step: 0.05,
      describe: "Spacing between dots, as a multiplier. Below 1 is a denser, finer sheet; above 1 sparser and more graphic.",
      when: "look is dots",
    },
    dotShape: {
      kind: "enum",
      values: ["round", "square"],
      describe: "The dots' shape: round, or square for a pixel grid.",
      when: "look is dots",
    },
    lineWidth: {
      kind: "number",
      min: 0.3,
      max: 3,
      step: 0.05,
      describe: "Line width, as a multiplier (the lines thin out into the distance). Higher reads bolder and brighter.",
      when: "look is lines",
    },
    lineGap: {
      kind: "number",
      min: 0.5,
      max: 3,
      step: 0.05,
      describe: "Spacing between the lines, rows and columns alike. Below 1 is a dense, fine sheet; above 1 sparse and graphic.",
      when: "look is lines",
    },
    linePattern: {
      kind: "enum",
      values: ["rows", "columns", "grid"],
      describe:
        "Which way the lines run: rows across the sheet (a ridgeline landscape, the default), columns into the " +
        "depth (converging with the perspective), or a grid of both (a wireframe terrain).",
      when: "look is lines",
    },
    seeThrough: {
      kind: "boolean",
      describe: "Draw the lines as a see-through wireframe: the lines behind a raised ridge show through it instead of being hidden.",
      when: "look is lines",
    },
    texture: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.01,
      describe: "A slow ripple the flow carries across the sheet, 0–1. 0 is a still sheet only the voice moves.",
      when: "look is dots or lines",
    },
    gravity: {
      kind: "number",
      min: 0.2,
      max: 3,
      step: 0.05,
      describe: "How hard the sheet falls when the voice drops. Lower floats down softly; higher drops like sand.",
      when: "look is dots or lines",
    },
    surfaceHeight: {
      kind: "number",
      min: 0.4,
      max: 3,
      step: 0.05,
      describe: "How tall the sheet stands along the bottom, as a multiplier: how far back it runs, so how much of the host it covers.",
      when: "look is dots or lines",
    },
    surfaceCurve: {
      kind: "number",
      min: -1,
      max: 3,
      step: 0.05,
      describe: "How far the sheet arcs, as a multiplier: its sides and far edge fall away like a horizon. 0 is flat; below 0 it cups upward.",
      when: "look is dots or lines",
    },
    surfaceTail: {
      kind: "number",
      min: -1,
      max: 1.5,
      step: 0.01,
      describe:
        "The sheet's tails: how far its ends rise toward the host's corners, as a share of its height — the ends " +
        "curl up into the corners instead of running flat into the sides. Below 0 they drop away. 0 is off.",
      when: "look is dots or lines",
    },
    surfaceTailPosition: {
      kind: "number",
      min: 0,
      max: 0.95,
      step: 0.01,
      describe: "Where the tails start, as a share of the way from the centre to the side; low is a long gentle curl, high only the very ends.",
      when: "look is dots or lines and surfaceTail is not 0",
    },
    surfaceTailCurve: {
      kind: "number",
      min: 1,
      max: 6,
      step: 0.1,
      describe: "The tails' shape: 1 a straight ramp, 2 a parabola, higher a hook that stays low and whips up at the edge.",
      when: "look is dots or lines and surfaceTail is not 0",
    },
    surfaceFade: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.01,
      describe: "How far in from the sides the sheet dissolves, as a share of its half-width. 0 runs it hard into the edges; 1 fades it from the centre out.",
      when: "look is dots or lines",
    },
    colorVariant: {
      kind: "enum",
      values: ["colorful", "mono", "ocean", "sunset", "forest", "candy", "ice", "gold"],
      describe:
        "The palette. colorful is the full spectrum, mono a neutral grey (the most restrained), ocean cool " +
        "blues and teals, sunset warm pinks and oranges, forest greens, candy bright pastels, ice pale " +
        "blues, gold warm ambers. The first lever for 'warmer', 'cooler' or 'calmer'.",
    },
    sensitivity: {
      kind: "number",
      min: 0.2,
      max: 4,
      step: 0.05,
      describe:
        "How strongly the incoming level drives the glow. Higher makes a quiet voice bloom; lower needs a " +
        "loud one. The lever for 'more reactive' or 'less twitchy'.",
    },
    threshold: {
      kind: "number",
      min: 0,
      max: 0.3,
      step: 0.005,
      describe: "Level below which the glow stays at rest, so room noise does not light it up. Raise it if the effect flickers when nobody is speaking.",
    },
    attack: {
      kind: "number",
      min: 0,
      max: 0.5,
      step: 0.005,
      describe: "Seconds the glow takes to rise to a new level. Near 0 snaps with the voice; higher reads softer and more considered.",
    },
    release: {
      kind: "number",
      min: 0.02,
      max: 1.5,
      step: 0.01,
      describe: "Seconds the glow takes to fall back. Long release leaves a trail after a word; short cuts it off with the voice.",
    },
    reach: {
      kind: "number",
      min: 0,
      max: 3,
      step: 0.05,
      describe: "How far up the box the glow climbs at full voice. The main lever for a taller or shorter effect.",
    },
    spread: {
      kind: "number",
      min: 0,
      max: 1.5,
      step: 0.05,
      describe: "How much wider the glow grows with the voice. Higher fills the width as it rises; 0 keeps it the same width throughout.",
    },
    scale: {
      kind: "number",
      min: 0.3,
      max: 3,
      step: 0.05,
      describe: "Overall size of the whole effect, as a multiplier. Use it when the host is much larger or smaller than the type assumes.",
    },
    glowSize: {
      kind: "number",
      min: 0.25,
      max: 3,
      step: 0.05,
      describe: "Size of the soft layers only — the inner light and the bloom — leaving the band and stroke alone. Higher reads hazier.",
    },
    idle: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.01,
      describe: "How present the glow stays in silence, 0 to 1. 0 goes dark between words; higher keeps a resting shimmer that breathes.",
    },
    breathe: {
      kind: "number",
      min: 1,
      max: 8,
      step: 0.1,
      describe: "Seconds of one breath of the resting shimmer. Only visible when idle presence is above 0.",
      when: "idle is above 0",
    },
    flow: {
      kind: "number",
      min: -200,
      max: 200,
      step: 4,
      describe: "Sideways drift of the colours in px/s: negative flows left, positive right, 0 holds still.",
    },
    bend: {
      kind: "number",
      min: 0,
      max: 80,
      step: 1,
      describe: "How far the glow's ceiling humps up at the centre with the voice, in px. 0 is a flat ceiling.",
    },
    bandStrength: {
      kind: "number",
      min: 0,
      max: 3,
      step: 0.05,
      describe: "Brightness of the thin band of light tracing the glow's ceiling. 0 removes the line and leaves only the soft glow.",
    },
    bandWidth: {
      kind: "number",
      min: 0.3,
      max: 3,
      step: 0.05,
      describe: "Thickness of that band. Thin reads like a filament, thick like a ribbon of light.",
    },
    bandPosition: {
      kind: "number",
      min: 0.1,
      max: 1.3,
      step: 0.01,
      describe: "Where the band sits on the glow's height, as a fraction. Low keeps it near the edge; high rides the top of the bloom.",
    },
    bandAberration: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.01,
      describe: "Chromatic split of the band: a red fringe above and a blue one below. 0 is a clean line; high reads like a prism.",
    },
    distortion: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.01,
      describe: "How much the colours under the band warp sideways, as if seen through moving glass. 0 is smooth; high shimmers. Costly on phones — keep it low when the request is about performance.",
    },
    coreLight: {
      kind: "number",
      min: 0,
      max: 3,
      step: 0.05,
      describe: "A white wash at the beam's source, so the centre reads brighter than the band. 0 is off; around 1.8 is the light theme's own default. Use it when the middle should feel hotter.",
    },
    coreSize: {
      kind: "number",
      min: 0,
      max: 3,
      step: 0.05,
      describe: "Size of the bright core at the base of the beam. 0 removes it.",
    },
    softness: {
      kind: "number",
      min: 0.6,
      max: 1.35,
      step: 0.01,
      describe: "How soft the glow's edges fade out. Higher is hazier and more diffuse; lower is crisper.",
    },
    strength: {
      kind: "number",
      min: 0,
      max: 100,
      step: 1,
      describe: "Overall opacity of the whole effect in percent. The blunt lever for 'subtler' or 'stronger'.",
    },
    brightness: {
      kind: "number",
      min: 0.5,
      max: 2.2,
      step: 0.05,
      describe: "Brightness multiplier on every layer. Above 1 pushes the colours toward white.",
    },
    saturation: {
      kind: "number",
      min: 0.4,
      max: 2.2,
      step: 0.05,
      describe: "Colour saturation. Below 1 washes toward grey; above 1 makes the palette vivid.",
    },
    strokeOpacity: {
      kind: "number",
      min: 0,
      max: 2,
      step: 0.05,
      describe: "Opacity of the 1px edge stroke on its own. 0 removes the lit rim and leaves the glow inside the box.",
    },
    innerOpacity: {
      kind: "number",
      min: 0,
      max: 2,
      step: 0.05,
      describe: "Opacity of the soft inner light on its own.",
    },
    bloomOpacity: {
      kind: "number",
      min: 0,
      max: 2,
      step: 0.05,
      describe: "Opacity of the blurred halo on its own. Lower it for a tighter effect, raise it for more atmosphere.",
    },
    radius: {
      kind: "number",
      min: 0,
      max: 120,
      step: 1,
      describe: "Corner radius of the host in px, so the effect follows the element's own corners. Match it to the element you wrap.",
    },
    staticColors: {
      kind: "boolean",
      describe: "Hold the palette still instead of letting the hue drift. Set true when the request asks for a fixed or calmer colour.",
    },
    hueRange: {
      kind: "number",
      min: 0,
      max: 120,
      step: 1,
      describe: "How far the hue drifts either way, in degrees. 0 is no drift at all.",
      when: "staticColors is false",
    },
    hueDuration: {
      kind: "number",
      min: 2,
      max: 40,
      step: 0.5,
      describe: "Seconds for one full hue cycle. Longer is calmer.",
      when: "staticColors is false",
    },
    hueShift: {
      kind: "number",
      min: -180,
      max: 180,
      step: 5,
      describe: "Rotates the whole palette by this many degrees. The lever for shifting a preset's colour without leaving it.",
      when: "staticColors is false",
    },
    processingDuration: {
      kind: "number",
      min: 0.3,
      max: 3,
      step: 0.05,
      describe: "Seconds for one pass of the travelling beam while processing. Longer reads more patient.",
      when: "the Processing source is selected",
    },
    processingLevel: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.01,
      describe: "How lit the glow is held while processing, 0 to 1, since there is no voice to drive it.",
      when: "the Processing source is selected",
    },
    processingTravel: {
      kind: "number",
      min: 0,
      max: 2,
      step: 0.05,
      describe: "How far the travelling beam sweeps across the range. 0 keeps it centred; 2 runs the full width.",
      when: "the Processing source is selected",
    },
    processingCurve: {
      kind: "number",
      min: 1,
      max: 4,
      step: 0.05,
      describe: "Ease of the sweep's turn at each end. 1 is linear and mechanical; higher dwells at the edges and reads softer.",
      when: "the Processing source is selected",
    },
    cornerFollow: {
      kind: "number",
      min: 0,
      max: 1,
      step: 0.05,
      describe: "How much the travelling beam rides the host's corner arcs rather than being cut off by them.",
      when: "the Processing source is selected",
    },
    paused: {
      kind: "boolean",
      describe: "Freeze the effect on its current frame. Set true only if the user asks to pause or stop it.",
    },
    core: {
      kind: "code",
      lang: "css",
      describe:
        "The effect's stylesheet, rebuilt. Use it when the request changes what the glow IS — a different " +
        "shape of light, a layer the library does not draw, motion the knobs cannot express — while keeping " +
        "the voice still driving it.",
      contract:
        "Write CSS that is appended after the library's generated stylesheet for this instance, so it can " +
        "override any rule or add new ones. Write {id} wherever the instance id belongs and it is " +
        "substituted per instance. The root is [data-voice-beam=\"{id}\"], and it carries [data-active] " +
        "while the effect is on and [data-fading] as it leaves — most rules are written under those. Its " +
        "layers are, bottom to top: ::after (the 1px edge stroke), ::before (the soft light inside the " +
        "box), the child [data-voice-beam-bloom] (a blurred halo), [data-voice-beam-warp] mirrors (the " +
        "distorted copies below the band line), the [data-voice-beam-band] and [data-voice-beam-band-halo] " +
        "canvases (the band, painted by the driver — style them, do not try to draw them), and " +
        "[data-voice-beam-core] (the epicentre wash). " +
        "The driver writes per-instance custom properties on the root every frame, all suffixed -{id}: " +
        "--vb-level (the shaped voice level, 0-1), --vb-glow (presence), --vb-h / --vb-w (the beam's " +
        "height and spread), --vb-x0..--vb-x6 and --vb-l0..--vb-l6 (each lobe's offset along the flow and " +
        "its amplitude), --vb-bh / --vb-bendA (the bend's extra height at the centre and its strength), " +
        "--vb-cx / --vb-cy / --vb-mw (where the beam sits and how narrow its range is while processing), " +
        "--vb-hue (the hue drift) and --vb-clip-below / --vb-clip-above (the polygons either side of the " +
        "band line). Read them with var(--vb-level-{id}) and the glow keeps following the voice; ignore " +
        "them and it goes static, which is almost never what the user meant. Keep the layers " +
        "pointer-events: none, inside the root and behind the content (z-index 1-4; the mock sits at 5), " +
        "and keep to plain CSS: no url(), @import or vendor hacks. Blur and large filters on a layer that " +
        "covers the whole box are what make this effect expensive on a phone — prefer gradients and " +
        "transforms.",
    },
  },
  relevant(params) {
    const surface = params.look === "dots" || params.look === "lines";
    const keys = [
      "look",
      "type", "sensitivity", "threshold", "attack", "release",
      "reach", "spread", "scale", "idle", "flow", "strength", "radius", "paused",
    ];
    // The resting shimmer's breath is invisible when nothing rests.
    if (Number(params.idle) > 0) keys.push("breathe");
    if (surface) {
      // The surface has no palette, no glow layers and no stylesheet to
      // rebuild: its shape and its own style are the knobs.
      keys.push("texture", "gravity", "surfaceHeight", "surfaceCurve", "surfaceTail", "surfaceFade");
      if (Number(params.surfaceTail) !== 0) keys.push("surfaceTailPosition", "surfaceTailCurve");
      if (params.look === "dots") keys.push("dotSize", "dotGap", "dotShape");
      else keys.push("lineWidth", "lineGap", "linePattern", "seeThrough");
    } else {
      keys.push(
        "glowSize", "bend", "bandStrength", "bandWidth", "bandPosition", "bandAberration", "distortion",
        "coreSize", "softness", "brightness", "strokeOpacity", "innerOpacity", "bloomOpacity",
        "core", "colorVariant", "saturation", "coreLight", "staticColors"
      );
      // The hue only drifts when the palette is not held still.
      if (!params.staticColors) keys.push("hueRange", "hueDuration", "hueShift");
    }
    // The travelling beam exists only while processing.
    if (params.processing) {
      keys.push("processingDuration", "processingLevel", "processingTravel", "processingCurve", "cornerFollow");
    }
    return keys;
  },
};

export const AVATARS_SPEC: LibrarySpec = {
  label: "Bot avatars",
  about:
    "BotAvatar draws a small 3D bot like a plush toy: a soft body shape, inflated like a cushion, with a " +
    "living face (two eyes, optionally a mouth) that blinks, glances, turns side to side, follows the " +
    "pointer and now and then hops and flips. By default it is made of faux fur (shading fabric): a " +
    "pillowy form under a studio key light, with a back light rimming the top and far side, fine strands " +
    "combed down the form and gathered into lit locks, the silhouette breaking into soft tufts and a haze " +
    "of hairs, and the eyes turned into glossy beads. shading plastic makes the same form a glossy, " +
    "physical plastic instead. The type picks the body shape and its palette colour; the state is what " +
    "the bot is doing (idle, working — hopping and spinning — or sleeping); it can wear a hat, glasses, " +
    "headphones and a bow tie. Perceived character comes from the shape, the colour and what it wears; " +
    "perceived energy from speed, the side turn and the jump (how high, how often, how much it squashes " +
    "and stretches); perceived material from the shading — fabric is soft and touchable, and its fur " +
    "style (length, density, fuzz, clumps, curl, gravity) decides whether it reads as a neat velvety " +
    "plush or a shaggy, scruffy one; plastic is glossy and physical, crisp a vector-style lit rim, smooth " +
    "a soft airbrush, flat no lighting at all. A shape the library does not ship — a heart, a robot " +
    "head, a letter — is a core rebuild: a new body outline.",
  params: {
    type: {
      kind: "enum",
      values: [
        "clover", "flower", "triangle", "square", "blob", "ghost", "circle", "drop", "star",
        "droid", "mech", "alien", "hexagon", "cat", "cloud", "pill", "pebble", "puddle",
      ],
      describe:
        "The body shape, which also brings its own palette colour and face placement, and its own " +
        "brightness and saturation where it has them (clover, star and cat do) unless those were moved. " +
        "droid and mech are robot heads with antennae; ghost, cat, alien and cloud are characters; the rest " +
        "are soft geometric or organic blobs. Changing it drops a custom outline (core). Send color in the " +
        "same call if the user wants to keep a colour they chose.",
    },
    face: {
      kind: "enum",
      values: ["eyes", "mouth"],
      describe: "eyes is the two dot eyes alone; mouth adds a small mouth that changes with the state.",
    },
    state: {
      kind: "enum",
      values: ["default", "working", "sleeping"],
      describe: "default is idle (blinks, glances, the odd hop); working hops and spins busily; sleeping closes the eyes and breathes slowly.",
    },
    size: { kind: "number", min: 16, max: 200, step: 2, describe: "Rendered size in px." },
    color: {
      kind: "color",
      describe:
        "Body colour. The palette: #41C4FF sky, #35B8FF blue, #2FCB7A green, #9CD66A lime, #ABC793 sage, " +
        "#1ED3C6 teal, #DC48FF magenta, #9A62FF violet, #ACAAF3 lavender, #EE8BDB pink, #EB7575 coral, " +
        "#EAA06F apricot, #EFDB8E pale gold, #F4F2FA white, #D5DBEA silver, #CFD5E4 cloud grey, #95A6C4 " +
        "steel — but any hex works.",
    },
    ink: {
      kind: "color",
      describe: "Face ink (eyes and mouth). #1F1B2E dark and #F6F4F0 light are the stock inks; pick whichever reads on the body.",
    },
    brightness: {
      kind: "number",
      min: 50,
      max: 150,
      step: 1,
      describe: "Lightness of the body colour, in %. 100 is the colour as the palette has it; a few types start a little lighter.",
    },
    saturation: {
      kind: "number",
      min: 50,
      max: 250,
      step: 1,
      describe:
        "Saturation of the body colour, in %. 100 is the colour as the palette has it, lower is duller and more " +
        "muted; most types start at 150. Past 150, where most of the palette is already as saturated as a " +
        "screen shows it, it gets richer and more vivid: the colour is pushed along its own hue toward its most " +
        "vivid shade (a sky blue toward an electric one), the shade side and the gaps in the fur grow richer, " +
        "and fabric and plastic keep more of the colour in the light — highlights, sheen, rim and fur tips stay " +
        "coloured instead of paling toward white.",
    },
    shading: {
      kind: "enum",
      values: ["fabric", "plastic", "crisp", "smooth", "flat"],
      describe:
        "How the body is lit. fabric (the default): a plush faux fur under a studio light — fine strands " +
        "gathered into lit locks, a back light rimming the top and far side, a silhouette of soft tufts, the " +
        "eyes glossy beads; the fur style and the fabric light below apply only here. plastic: the same form " +
        "as a glossy material — a hot spot and a sheen, a Fresnel rim, a window reflection. crisp: a lit rim " +
        "with a clean edge, vector-style. smooth: a soft shadow and highlight across the whole form, no edge. " +
        "flat: the depth alone, no lighting. Switching moves shadow, highlight, light, rim and spread to the " +
        "new material's own defaults, unless any of them had been moved; values sent in the same call still " +
        "win. A call that switches cannot yet set what only the new shading uses (the fur style and the " +
        "fabric light on a switch to fabric; any light knob or roundness the old shading did not have): " +
        "switch, then set them in a second call.",
    },
    shadow: {
      kind: "number",
      min: 0,
      max: 200,
      step: 5,
      describe: "Strength of the shadow side, in %. 115 on fabric (a strong key against a deep shade side), 35 on the others.",
      when: "shading is not flat",
    },
    highlight: {
      kind: "number",
      min: 0,
      max: 200,
      step: 5,
      describe: "Strength of the lit side, in %. 145 on fabric, 130 on the others.",
      when: "shading is not flat",
    },
    light: {
      kind: "number",
      min: 0,
      max: 360,
      step: 5,
      describe:
        "Where the key light comes from, degrees clockwise from the top: 90 is from the right, 270 from the " +
        "left. 295 on fabric and 300 on the others, the upper left like a studio key.",
      when: "shading is not flat",
    },
    lightFront: {
      kind: "number",
      min: 0,
      max: 85,
      step: 1,
      describe:
        "How far round to the front the key light sits, in degrees. 0 grazes the toy from the side (dramatic), " +
        "85 lights it nearly from the camera (flat and even). Default 32.",
      when: "shading is fabric",
    },
    rim: {
      kind: "number",
      min: 0,
      max: 200,
      step: 5,
      describe:
        "Width of the lit rim (crisp), strength of the Fresnel rim (plastic), or strength of the back light " +
        "(fabric, where the knob is called Back light) — the bright rim it wraps round the top and far side " +
        "and the glow of the edge's hairs — in %. 60 on fabric, 50 on the others.",
      when: "shading is fabric, plastic or crisp",
    },
    backSoftness: {
      kind: "number",
      min: 0,
      max: 100,
      step: 5,
      describe:
        "How soft the back light is, in %. 0 is a small source caught on single fibres as crisp bright hairs; " +
        "100 (default) a large one, an even glow reaching further in from the edge and fading out gently.",
      when: "shading is fabric",
    },
    backLight: {
      kind: "number",
      min: 0,
      max: 360,
      step: 5,
      describe:
        "Where the back light comes from, degrees clockwise from the top. While backLightAuto is true this is " +
        "where it follows the key to (above the toy, toward the side away from light); setting it holds the " +
        "back light there and turns backLightAuto off.",
      when: "shading is fabric",
    },
    backLightAuto: {
      kind: "boolean",
      describe:
        "true (default) lets the back light follow the key light, moving with light; false holds it at " +
        "backLight. Send true alone to hand it back to the key; it wins over a backLight in the same call.",
      when: "shading is fabric",
    },
    shine: {
      kind: "number",
      min: 0,
      max: 200,
      step: 5,
      describe:
        "Highlights along single fibres where the key grazes the pile, in %. 0 (default) is a soft, matte " +
        "pile; higher reads silkier, like a glossy faux fur.",
      when: "shading is fabric",
    },
    sheen: {
      kind: "number",
      min: 0,
      max: 200,
      step: 5,
      describe:
        "A smooth, satin sheen over the body's edge — the key's sheen and the back light's band as even " +
        "gradients, a shine of the material rather than of the fur's own fibres — in %. 0 (default) is matte, " +
        "only the fibres shine.",
      when: "shading is fabric",
    },
    spread: {
      kind: "number",
      min: 40,
      max: 250,
      step: 5,
      describe:
        "How far the light wraps round the form (fabric), width of the highlight (plastic), or reach of the " +
        "soft shading (smooth), in %. 160 on fabric, 155 on the others.",
      when: "shading is fabric, plastic or smooth",
    },
    depth: { kind: "number", min: 20, max: 200, step: 5, describe: "Thickness of the body, in %: what shows when it turns or flips. Low reads like a flat sticker, high like a chunky toy." },
    roundness: {
      kind: "number",
      min: 0,
      max: 100,
      step: 5,
      describe:
        "The body's profile through its depth, in %. 100 (default) is inflated like a cushion or a plush toy — " +
        "thickest in the middle and rounding off to nothing at the outline, so a turn shows a round side; " +
        "toward 0 it becomes a slab with soft edges.",
      when: "shading is fabric or plastic",
    },
    furLength: {
      kind: "number",
      min: 30,
      max: 250,
      step: 5,
      describe: "Length of the pile — the strands, the locks and the tufts — in %. Default 100; low is a short, velvety plush, high a long shaggy one.",
      when: "shading is fabric",
    },
    furDensity: {
      kind: "number",
      min: 30,
      max: 200,
      step: 5,
      describe: "How many fibres, in %. Default 160; lower is a sparser pile.",
      when: "shading is fabric",
    },
    furFuzz: {
      kind: "number",
      min: 0,
      max: 100,
      step: 5,
      describe:
        "Softness of the silhouette — the tufts breaking the edge and the haze of fine hairs standing past " +
        "it — in %. Default 90; 0 is a clean edge.",
      when: "shading is fabric",
    },
    furClumps: {
      kind: "number",
      min: 0,
      max: 100,
      step: 5,
      describe: "How much the fibres gather into locks and tufts, in %. Default 40; 0 is an even pile, high shows strong locks.",
      when: "shading is fabric",
    },
    furCurl: {
      kind: "number",
      min: 0,
      max: 100,
      step: 5,
      describe: "How wavy the fibres are, in %: 0 straight, 100 curly. Default 70.",
      when: "shading is fabric",
    },
    furGravity: {
      kind: "number",
      min: 0,
      max: 100,
      step: 5,
      describe:
        "How much the pile hangs, in %: combed down from a parting at the top, lying over the top edge and " +
        "hanging off the sides and bottom, rather than standing out evenly all round (0). Default 90.",
      when: "shading is fabric",
    },
    hat: {
      kind: "enum",
      values: ["none", "beret", "beanie", "party", "crown"],
      describe:
        "A hat on the top of the head, turning with it: beret (pleated felt with a stalk), beanie (knitted, " +
        "with a ribbed cuff and a pompom), party (a striped paper cone with tinsel), crown (gold, with pearls " +
        "and stones). none for no hat.",
    },
    glasses: {
      kind: "enum",
      values: ["none", "round", "square", "shades"],
      describe: "Glasses over the eyes: round or square acetate frames with clear lenses that reflect, or shades with dark lenses. none for none.",
    },
    headphones: { kind: "boolean", describe: "Over-ear headphones, a cup on either side of the head and a padded band over the top." },
    bowTie: { kind: "boolean", describe: "A bow tie under the face — satin, or felt on a fabric body." },
    accessoryColor: {
      kind: "color",
      describe:
        "Colour of the beret, the beanie, the party hat, the headphones and the bow tie (the crown stays gold " +
        "and the glasses keep their own frames). The swatches: #27272b charcoal (default), #f4efe6 cream, " +
        "#c8323c red, #2f5fd0 blue, #e9a93b mustard, #2e8b57 green — but any hex works. Send it with the item " +
        "it colours.",
    },
    speed: { kind: "number", min: 25, max: 300, step: 5, describe: "Animation speed, in % of normal." },
    turn: { kind: "number", min: 0, max: 200, step: 5, describe: "How far the head turns side to side while idle, in %. 0 keeps it facing forward." },
    interactive: { kind: "boolean", describe: "Eyes and head follow a nearby pointer, and a click makes it hop and flip." },
    whirl: { kind: "boolean", describe: "Draw a motion ring round the bot while it spins." },
    jumpEvery: { kind: "number", min: 0, max: 20, step: 1, describe: "Seconds between idle jumps (give or take 40%); 0 for none." },
    jumpHeight: { kind: "number", min: 0, max: 50, step: 1, describe: "How high a jump goes, in body units (the body is 100 tall)." },
    jumpTime: { kind: "number", min: 40, max: 140, step: 2, describe: "Air time of a jump, in hundredths of a second. Longer reads floatier." },
    jumpStretch: { kind: "number", min: 0, max: 200, step: 5, describe: "How much the body stretches in the air, in %." },
    jumpSpin: { kind: "enum", values: ["0", "1", "2"], describe: "Whole turns made in the air." },
    jumpLean: { kind: "number", min: 0, max: 15, step: 1, describe: "Degrees of lean into a jump." },
    jumpSquash: { kind: "number", min: 0, max: 200, step: 5, describe: "How much the body squashes on the ground before take-off and on landing, in %. The cartoon weight of the jump." },
    jumpSquashTime: { kind: "number", min: 100, max: 600, step: 10, describe: "Milliseconds the landing squash takes." },
    jumpSquashEase: { kind: "enum", values: ["sharp", "pulse", "soft", "bouncy"], describe: "Shape of the landing squash: sharp, pulse (default), soft, or bouncy (overshoots and settles)." },
    jumpGroundTime: { kind: "number", min: 0, max: 600, step: 10, describe: "Milliseconds the deepest squash is held on the ground. 0 for none." },
    jumpGroundEase: { kind: "enum", values: ["sharp", "pulse", "soft", "bouncy"], describe: "How the weight settles through that hold.", when: "jumpGroundTime is above 0" },
    jumpRiseTime: { kind: "number", min: 80, max: 800, step: 10, describe: "Milliseconds to rise from the deepest squash back to shape." },
    jumpRiseEase: { kind: "enum", values: ["sharp", "pulse", "soft", "bouncy"], describe: "How it rises back to shape." },
    jumpClickSquashTime: { kind: "number", min: 100, max: 1000, step: 10, describe: "Milliseconds a click's landing squash takes." },
    jumpLand: { kind: "number", min: -200, max: 150, step: 10, describe: "When the landing squash begins, in ms round touch-down: negative braces early, positive lands late." },
    paused: { kind: "boolean", describe: "Freeze the animation. Set true only if the user asks to pause or stop it." },
    core: {
      kind: "code",
      lang: "path",
      describe:
        "The body outline, redrawn. Use it when the request is for a shape none of the types has — a heart, " +
        "a letter, a robot head of a particular kind, a mascot silhouette — while keeping the bot's face, " +
        "material, what it wears and motion. The library inflates, lights, furs and animates whatever outline " +
        "it is given, and sits the wearables on it.",
      contract:
        "Write SVG path data (the d attribute only — no <path> tag, no quotes) for a closed outline in a " +
        "100×100 box centred on (50, 50), y pointing down. Keep it roughly 70–90 units across so it sits like " +
        "the stock shapes, and keep it inside 2..98 on both axes. Use absolute commands (M L H V C S Q T A Z); " +
        "close every subpath with Z. Several subpaths are allowed (ears, antennae, limbs) and are filled " +
        "non-zero, so wind them the same way and let them overlap the body. The face is drawn at the " +
        "selected type's face point (given with the stock outline you are shown), about 30 units wide — keep " +
        "the outline solid round that point. Prefer smooth rounded curves over sharp corners: the plush fur " +
        "and the glossy plastic both inflate the outline like a cushion and read best on soft forms, and fine " +
        "points soften under the fur's tufts. Keep it under ~3000 characters.",
    },
  },
  relevant(params) {
    const shading = String(params.shading ?? "fabric");
    const keys = [
      "type", "face", "state", "size", "color", "ink", "brightness", "saturation", "shading", "depth",
      "hat", "glasses", "headphones", "bowTie", "accessoryColor",
      "speed", "turn", "interactive", "whirl", "jumpEvery", "jumpHeight", "jumpTime", "jumpStretch",
      "jumpSpin", "jumpLean", "jumpSquash", "jumpSquashTime", "jumpSquashEase", "jumpGroundTime",
      "jumpRiseTime", "jumpRiseEase", "jumpClickSquashTime", "jumpLand", "paused", "core",
    ];
    if (shading !== "flat") keys.push("shadow", "highlight", "light");
    if (shading === "fabric" || shading === "plastic" || shading === "crisp") keys.push("rim");
    if (shading === "fabric" || shading === "plastic" || shading === "smooth") keys.push("spread");
    if (shading === "fabric" || shading === "plastic") keys.push("roundness");
    // The fabric light rig and the pile's own style exist only on the plush.
    if (shading === "fabric") {
      keys.push(
        "lightFront", "backLight", "backLightAuto", "backSoftness", "shine", "sheen",
        "furLength", "furDensity", "furFuzz", "furClumps", "furCurl", "furGravity"
      );
    }
    if (Number(params.jumpGroundTime) > 0) keys.push("jumpGroundEase");
    return keys;
  },
};

export const SPECS: Record<string, LibrarySpec> = {
  beam: BEAM_SPEC,
  orb: ORB_SPEC,
  gooey: GOOEY_SPEC,
  metal: METAL_SPEC,
  image: IMAGE_SPEC,
  voice: VOICE_SPEC,
  avatars: AVATARS_SPEC,
};

/* JSON Schema for the set_params tool.
 *
 * Deliberately covers the *whole* parameter surface rather than only the
 * props that are live right now. Tools render at the very front of the
 * prompt-cache prefix, so a schema that narrowed itself as the user toggled
 * staticColors would invalidate the cache on every such turn and triple the
 * input cost. Which props are currently inert is told to the model in the
 * user turn instead — after the cache breakpoint, where it is free to vary —
 * and enforced by validate(). */
export function toolSchema(spec: LibrarySpec) {
  const properties: Record<string, unknown> = {};
  for (const [key, p] of Object.entries(spec.params)) {
    const description = p.when ? `${p.describe} (Only applies while ${p.when}.)` : p.describe;
    if (p.kind === "number") {
      properties[key] = { type: "number", minimum: p.min, maximum: p.max, description };
    } else if (p.kind === "enum") {
      properties[key] = { type: "string", enum: [...p.values], description };
    } else if (p.kind === "color") {
      properties[key] = { type: "string", pattern: HEX_COLOR.source, description };
    } else if (p.kind === "code") {
      properties[key] = {
        type: "string",
        description: `${description} Send the complete ${CODE_LABEL[p.lang]}; send "" to restore the stock core.`,
      };
    } else {
      properties[key] = { type: "boolean", description };
    }
  }
  /* Not `strict: true` either. Strict mode requires every property in
     `required`, which would force the model to restate all fifteen props on
     a turn that only moves duration — more tokens, and a far higher chance
     of it clobbering something the user tuned by hand. Correctness comes
     from validate() below instead, which also enforces the conditional
     rules ("spikes only on line") that JSON Schema cannot express here. */
  return { type: "object", properties, additionalProperties: false };
}

/** #rgb or #rrggbb — what every colour knob in the Studio produces. */
export const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export const CODE_LABEL: Record<CodeLang, string> = {
  js: "JavaScript function body",
  css: "stylesheet",
  glsl: "fragment shader",
  svg: "SVG filter primitives",
  path: "SVG path data",
};

/* Static hygiene only — the browser is where the code is compiled and run,
   and it reports a failure back on the next turn. Each blocklist names
   what has no business in that kind of core: the frame function must be
   pure math, the stylesheet must not fetch, the filter chain must be
   primitives only. */
export const CODE_MAX_CHARS = 24_000;
const CODE_FORBIDDEN: Record<CodeLang, RegExp> = {
  js: /\b(import|require|fetch|XMLHttpRequest|WebSocket|document|window|globalThis|self|eval|Function|localStorage|sessionStorage|indexedDB|navigator|postMessage|setTimeout|setInterval|Promise|async|await)\b|<\s*\/?\s*script/i,
  css: /url\s*\(|@import|expression\s*\(|behavior\s*:|-moz-binding|<\s*\/?\s*script/i,
  glsl: /<\s*\/?\s*script/i,
  path: /[^MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]/,
  svg: /<\s*script|<\s*\/?\s*(?!fe[A-Z])[a-zA-Z]+[\s>\/]|\son[a-z]+\s*=|href\s*=|xlink:/,
};

export function checkCode(lang: CodeLang, code: string): string | null {
  if (code.length > CODE_MAX_CHARS) return `longer than ${CODE_MAX_CHARS} characters`;
  const hit = code.match(CODE_FORBIDDEN[lang]);
  if (hit) return `must not contain ${JSON.stringify(hit[0].trim())}`;
  if (lang === "js" && !/\breturn\b/.test(code)) return "must return a frame";
  if (lang === "path" && !/^\s*M/i.test(code)) return "must start with a moveto (M)";
  return null;
}

export interface Validated {
  applied: Record<string, unknown>;
  rejected: Array<{ key: string; reason: string }>;
}

/** Clamp, snap and drop. Never throws — the model gets told what was refused
    and can correct on the next turn. */
export function validate(
  spec: LibrarySpec,
  current: Record<string, unknown>,
  patch: Record<string, unknown>
): Validated {
  const live = new Set(spec.relevant(current));
  const applied: Record<string, unknown> = {};
  const rejected: Array<{ key: string; reason: string }> = [];

  for (const [key, raw] of Object.entries(patch)) {
    const p = spec.params[key];
    if (!p) {
      rejected.push({ key, reason: "not a parameter of this library" });
      continue;
    }
    if (!live.has(key)) {
      rejected.push({ key, reason: `inert with the current settings (${p.when ?? "unavailable"})` });
      continue;
    }
    if (p.kind === "number") {
      const n = typeof raw === "number" ? raw : Number(raw);
      if (!Number.isFinite(n)) {
        rejected.push({ key, reason: "not a number" });
        continue;
      }
      const clamped = Math.min(p.max, Math.max(p.min, n));
      /* Snap to the knob's step so the slider lands on a real detent and the
         emitted snippet matches what the user sees. */
      const snapped = Math.round(clamped / p.step) * p.step;
      applied[key] = Number(snapped.toFixed(4));
    } else if (p.kind === "enum") {
      if (typeof raw !== "string" || !p.values.includes(raw)) {
        rejected.push({ key, reason: `must be one of ${p.values.join(", ")}` });
        continue;
      }
      applied[key] = raw;
    } else if (p.kind === "color") {
      if (typeof raw !== "string" || !HEX_COLOR.test(raw.trim())) {
        rejected.push({ key, reason: "must be a hex colour like #7cd4ff" });
        continue;
      }
      applied[key] = raw.trim().toLowerCase();
    } else if (p.kind === "code") {
      if (typeof raw !== "string") {
        rejected.push({ key, reason: "must be a string of source" });
        continue;
      }
      const code = raw.trim();
      const problem = code ? checkCode(p.lang, code) : null;
      if (problem) {
        rejected.push({ key, reason: problem });
        continue;
      }
      applied[key] = code;
    } else {
      if (typeof raw !== "boolean") {
        rejected.push({ key, reason: "must be true or false" });
        continue;
      }
      applied[key] = raw;
    }
  }
  return { applied, rejected };
}
