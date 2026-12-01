import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BorderBeam, ditherPresets, type BorderBeamSize, type BorderBeamColorVariant, type BorderBeamLook, type BorderBeamMood } from "border-beam";
import { ControlsPanel, PgTabs, PgSlider, PanelSep, Snippet, num, StageBar, PgGroup } from "./controls";
import { checkCss, tpl, type CoreWiring } from "./core";
import { ChatInputMock } from "../examples/beam-mocks";
import { PRO_LOAD_NOTE } from "./pro-runtime";
import { startMoodReading, stopMoodReading, useMoodReading } from "./mood-runtime";
import { loadBeamPro, useBeamPro } from "./beam-runtime";

/* The stylesheet the library generated for the visible beam, with its
   instance id swapped for the {id} placeholder the `css` prop substitutes —
   what the agent reads before rewriting it. */
function stockBeamCss(): string {
  const root = Array.from(document.querySelectorAll<HTMLElement>(".pg-stage [data-beam]")).find((e) => e.offsetWidth > 0);
  const id = root?.getAttribute("data-beam");
  const style = root?.previousElementSibling;
  if (!root || !id || !style || style.tagName !== "STYLE") return "";
  return (style.textContent ?? "").split(id).join("{id}");
}

/* Studio — Beam workbench. The public playground exposes family/type/color/
   strength; the Studio adds the rest of the prop surface (duration,
   brightness, saturation, hue range, static colors, corner radius) plus the
   overridable CSS hooks: --beam-hue-base (palette hue shift),
   --beam-spike-mul (line-type spike prominence), the per-layer opacity
   multipliers --beam-stroke-opacity / --beam-inner-opacity /
   --beam-bloom-opacity (hairline, inner glow, outer halo — the library
   reads each with a fallback of 1) and the --pulse-glow-* glow-shaping
   vars of the pulse family. */

type BeamFamily = "rotate" | "pulse";

const FAMILY_OPTIONS = [
  { value: "rotate", label: "Rotate" },
  { value: "pulse", label: "Pulse" },
] as const;

const SIZE_OPTIONS_BY_FAMILY: Record<BeamFamily, ReadonlyArray<{ value: BorderBeamSize; label: string }>> = {
  rotate: [
    { value: "md", label: "Large" },
    { value: "sm", label: "Small" },
    { value: "line", label: "Line" },
  ],
  pulse: [
    { value: "pulse-inner", label: "Pulse Inner" },
    { value: "pulse-outside", label: "Pulse Outside" },
  ],
};

const DEFAULT_SIZE_BY_FAMILY: Record<BeamFamily, BorderBeamSize> = {
  rotate: "md",
  pulse: "pulse-inner",
};

const COLOR_OPTIONS = [
  { value: "colorful", label: "Colorful" },
  { value: "mono", label: "Mono" },
  { value: "ocean", label: "Ocean" },
  { value: "sunset", label: "Sunset" },
  { value: "forest", label: "Forest" },
  { value: "candy", label: "Candy" },
  { value: "ice", label: "Ice" },
  { value: "gold", label: "Gold" },
] as const;

/* Tuned CSS vars for the pulse-outside preview — same values the live beam
   site applies so the outward bloom reads right on a dark stage. */
const PULSE_OUTSIDE_TUNED_VARS = {
  "--sub-glow-offset-x": "1px",
  "--sub-glow-offset-y": "0px",
  "--sub-core-blur": "10px",
  "--sub-bloom-blur": "19px",
  "--sub-glow-opacity-mul": 1.71,
} as CSSProperties;

const DEFAULT_DURATION: Record<string, number> = { line: 2.4 };

/* How the beam is drawn. Dither picks each type's own tuned dither: sm the
   comet on a pill, md edge lenses, line the sweep, the pulses an exhale. */
const LOOK_OPTIONS = [
  { value: "glow", label: "Glow" },
  { value: "dither", label: "Dither" },
] as const;

/* Pairing with the Mood recognition model: off, on (the model's live
   reading of this page's pointer), or a mood held to preview its look. */
type MoodMode = "off" | "on" | "confused" | "frustrated";
const MOOD_LOOKS_NOTE = "Works with Dither";
const MOOD_TIPS: Record<MoodMode, string | undefined> = {
  off: undefined,
  on: "Follows the model's reading of your pointer",
  confused: "Preview: calmer, less dense",
  frustrated: "Preview: calmer still, muted colours",
};
const READ_NAME: Record<string, string> = { frustrated: "frustrated", confused: "confused", lost: "lost", away: "away" };

/* The success moment `done` plays (Libraries Pro, loaded at runtime): off
   (the light just fades), fall (the beam sheds its pixels as it moves) or
   wave (a ring of dust flies off the edge). */
type SuccessStyle = "off" | "fall" | "wave";
const SUCCESS_TIPS: Record<SuccessStyle, string | undefined> = {
  off: undefined,
  fall: "The beam keeps moving while its pixels drop off and fall",
  wave: "The light fades as a ring of dust flies off the edge",
};
/* The Pro module's own defaults, so the snippet names only what changed
   (the small pill's wave stays close). */
const FALL_DEFAULTS = { shedOver: 0.81, gravity: 250, scatter: 32 };
const waveReachFor = (size: BorderBeamSize) => (size === "sm" ? 14 : 34);
const WAVE_LIFE = 1.15;
/* A replay lets the beam come back for this long before it is done again,
   so the fall has a beam to shed. */
const REPLAY_MS = 900;

/* The type's own duration for a look: the glow's defaults, or the one its
   dither was tuned at. */
function defaultDurationFor(size: BorderBeamSize, look: BorderBeamLook): number {
  if (look === "dither") return Number(ditherPresets[size].calm.duration ?? 1.96);
  return DEFAULT_DURATION[size] ?? 1.96;
}

/* Param key -> the knob's own label, so an agent-applied change reads
   "Duration 1.96 → 3.2" in the transcript rather than naming the prop. */
const BEAM_PARAM_LABELS: Record<string, string> = {
  size: "Type",
  colorVariant: "Color theme",
  strength: "Strength",
  duration: "Duration",
  glowSize: "Glow size",
  strokeOpacity: "Stroke",
  innerOpacity: "Inner glow",
  bloomOpacity: "Bloom",
  brightness: "Brightness",
  saturation: "Saturation",
  hueRange: "Hue range",
  hueShift: "Hue shift",
  staticColors: "Static colors",
  radius: "Corner radius",
  spikes: "Spikes",
  glowSx: "Glow spread X",
  glowSy: "Glow spread Y",
  glowBoost: "Glow boost",
  core: "Core",
  active: "Playing",
  look: "Look",
  mood: "Mood recognition",
};

/* The card follows the beam type, exactly like the live demo page: sm gets
   the 80x36 button pill (.card-sm), everything else the 348px text card
   (.card-md) — each beam's glow geometry is tuned for that one card, and
   any other pairing smears. */
function DemoCard({ size, radius }: { size: BorderBeamSize; radius: number }) {
  if (size === "sm") {
    return <div className="beam-card beam-card--btn" />;
  }
  return <ChatInputMock radius={radius} />;
}

export function BeamStudio({ visible = true, theme = "dark" }: { visible?: boolean; theme?: "dark" | "light" }) {
  const [family, setFamily] = useState<BeamFamily>("rotate");
  const [size, setSize] = useState<BorderBeamSize>("md");
  const [colorVariant, setColorVariant] = useState<BorderBeamColorVariant>("colorful");
  const [strength, setStrength] = useState(100);
  const [duration, setDuration] = useState(1.96);
  const [brightness, setBrightness] = useState(1.3);
  const [saturation, setSaturation] = useState(1.2);
  const [hueRange, setHueRange] = useState(30);
  const [hueShift, setHueShift] = useState(0);
  const [staticColors, setStaticColors] = useState(false);
  const [radius, setRadius] = useState(16);
  const [spikes, setSpikes] = useState(1);
  const [glowSize, setGlowSize] = useState(1);
  const [strokeOpacity, setStrokeOpacity] = useState(1);
  const [innerOpacity, setInnerOpacity] = useState(1);
  const [bloomOpacity, setBloomOpacity] = useState(1);
  const [glowSx, setGlowSx] = useState(1);
  const [glowSy, setGlowSy] = useState(1);
  const [glowBoost, setGlowBoost] = useState(1);
  const [active, setActive] = useState(true);
  const [look, setLook] = useState<BorderBeamLook>("glow");
  const [moodMode, setMoodMode] = useState<MoodMode>("off");
  const [successStyle, setSuccessStyle] = useState<SuccessStyle>("off");
  const [done, setDone] = useState(false);
  const [shedOver, setShedOver] = useState(FALL_DEFAULTS.shedOver);
  const [gravity, setGravity] = useState(FALL_DEFAULTS.gravity);
  const [scatter, setScatter] = useState(FALL_DEFAULTS.scatter);
  const [waveReach, setWaveReach] = useState<number | null>(null);
  const [waveLife, setWaveLife] = useState(WAVE_LIFE);
  const { pro: beamPro, state: beamProState } = useBeamPro();
  const lookRef = useRef(look);
  lookRef.current = look;
  const { reading, state: moodState } = useMoodReading();
  /* The agent's rebuilt stylesheet, appended after the generated one; ""
     is stock. */
  const [core, setCore] = useState("");
  const coreWiring: CoreWiring = { lang: "css", source: stockBeamCss, check: checkCss };

  /* An untouched duration follows the type's own default across switches
     (md 1.96s vs line 2.4s), so the snippet never emits a duration the
     user didn't set. */
  const handleSizeChange = useCallback((next: BorderBeamSize) => {
    setSize((prev) => {
      const l = lookRef.current;
      setDuration((d) => (d === defaultDurationFor(prev, l) ? defaultDurationFor(next, l) : d));
      return next;
    });
  }, []);

  /* Picking a look: an untouched duration follows to the look's own. */
  const chooseLook = useCallback(
    (next: BorderBeamLook) => {
      setDuration((d) => (d === defaultDurationFor(size, lookRef.current) ? defaultDurationFor(size, next) : d));
      setLook(next);
    },
    [size]
  );

  /* The model reads only while the beam answers it live. */
  const moodLive = look === "dither" && moodMode === "on";
  useEffect(() => {
    if (!moodLive) return;
    startMoodReading();
    return () => stopMoodReading();
  }, [moodLive]);

  const handleFamilyChange = useCallback(
    (next: BeamFamily) => {
      setFamily(next);
      handleSizeChange(DEFAULT_SIZE_BY_FAMILY[next]);
    },
    [handleSizeChange]
  );

  /* ── Agent wiring ──────────────────────────────────────────────────
   * The knobs stay the source of truth; the agent just drives the same
   * setters. Keys match the Worker's spec (services/studio-agent/spec.ts),
   * which owns the ranges and rejects anything out of them, so nothing is
   * re-validated here. */
  const agentParams: Record<string, unknown> = {
    size, colorVariant, strength, duration, glowSize,
    strokeOpacity, innerOpacity, bloomOpacity, brightness, saturation,
    hueRange, hueShift, staticColors, radius, spikes,
    glowSx, glowSy, glowBoost, active, core, look, mood: moodMode,
  };

  const applyAgentParams = useCallback(
    (patch: Record<string, unknown>) => {
      /* `size` goes through handleSizeChange rather than setSize so an
         untouched duration still follows the type's default, and family
         is derived from it — the agent picks a type, not a family, and a
         stale family would leave the Type tabs offering the wrong set. */
      if (typeof patch.size === "string") {
        const next = patch.size as BorderBeamSize;
        setFamily(next === "pulse-inner" || next === "pulse-outside" ? "pulse" : "rotate");
        handleSizeChange(next);
      }
      if (typeof patch.colorVariant === "string") setColorVariant(patch.colorVariant as BorderBeamColorVariant);
      if (typeof patch.strength === "number") setStrength(patch.strength);
      if (typeof patch.duration === "number") setDuration(patch.duration);
      if (typeof patch.glowSize === "number") setGlowSize(patch.glowSize);
      if (typeof patch.strokeOpacity === "number") setStrokeOpacity(patch.strokeOpacity);
      if (typeof patch.innerOpacity === "number") setInnerOpacity(patch.innerOpacity);
      if (typeof patch.bloomOpacity === "number") setBloomOpacity(patch.bloomOpacity);
      if (typeof patch.brightness === "number") setBrightness(patch.brightness);
      if (typeof patch.saturation === "number") setSaturation(patch.saturation);
      if (typeof patch.hueRange === "number") setHueRange(patch.hueRange);
      if (typeof patch.hueShift === "number") setHueShift(patch.hueShift);
      if (typeof patch.staticColors === "boolean") setStaticColors(patch.staticColors);
      if (typeof patch.radius === "number") setRadius(patch.radius);
      if (typeof patch.spikes === "number") setSpikes(patch.spikes);
      if (typeof patch.glowSx === "number") setGlowSx(patch.glowSx);
      if (typeof patch.glowSy === "number") setGlowSy(patch.glowSy);
      if (typeof patch.glowBoost === "number") setGlowBoost(patch.glowBoost);
      if (typeof patch.active === "boolean") setActive(patch.active);
      if (typeof patch.core === "string") setCore(patch.core);
      if (patch.look === "glow" || patch.look === "dither") chooseLook(patch.look);
      if (typeof patch.mood === "string" && ["off", "on", "confused", "frustrated"].includes(patch.mood)) {
        setMoodMode(patch.mood as MoodMode);
      }
    },
    [handleSizeChange, chooseLook]
  );

  const isPulse = family === "pulse";
  const isPulseOutside = size === "pulse-outside";
  const isLine = size === "line";
  const isDither = look === "dither";

  /* ── Success (Libraries Pro) ───────────────────────────────────────── */
  const successOn = isDither && successStyle !== "off";
  const reach = waveReach ?? waveReachFor(size);
  useEffect(() => {
    if (successOn) loadBeamPro().catch(() => {});
  }, [successOn]);
  const success = useMemo(
    () =>
      successOn && beamPro
        ? beamPro.beamSuccess({
            style: successStyle === "wave" ? "wave" : "fall",
            fall: { shedOver, gravity, scatter },
            wave: { reach, life: waveLife },
          })
        : null,
    [successOn, beamPro, successStyle, shedOver, gravity, scatter, reach, waveLife]
  );
  /* Plays the done moment again: the beam comes back for a moment, then is
     done, so every change can be seen. */
  const replayTimer = useRef(0);
  const replay = useCallback(() => {
    clearTimeout(replayTimer.current);
    setDone(false);
    replayTimer.current = window.setTimeout(() => setDone(true), REPLAY_MS);
  }, []);
  const setDoneNow = useCallback((next: boolean) => {
    clearTimeout(replayTimer.current);
    setDone(next);
  }, []);
  useEffect(() => () => clearTimeout(replayTimer.current), []);
  /* A new moment (a style or a setting) plays itself once it has loaded. */
  const lastSuccess = useRef(success);
  useEffect(() => {
    if (success && success !== lastSuccess.current) replay();
    lastSuccess.current = success;
  }, [success, replay]);
  const successStatus = !successOn
    ? ""
    : PRO_LOAD_NOTE[beamProState] || (done ? "Completed. Pick Generating to bring the beam back." : "");
  const defaultDuration = defaultDurationFor(size, look);
  const moodOn = isDither && moodMode !== "off";
  /* What the beam answers to: the live reading, or the held preview. */
  const moodProp: BorderBeamMood | undefined = !isDither
    ? undefined
    : moodMode === "on"
      ? reading ?? null
      : moodMode === "confused" || moodMode === "frustrated"
        ? moodMode
        : undefined;
  const moodStatus = !moodOn
    ? ""
    : moodMode !== "on"
      ? `Showing the ${moodMode} look.`
      : PRO_LOAD_NOTE[moodState] ||
        (!reading || !reading.mood || reading.mood === "away"
          ? "Reading calm. Shake or circle the pointer to see it answer."
          : `Reading ${READ_NAME[reading.mood]} · ${Math.round(reading.reaction * 100)}%`);

  /* CSS hooks the library reads with fallbacks — only emit touched ones. */
  const varStyle: Record<string, string | number> = {};
  if (hueShift !== 0 && !staticColors) varStyle["--beam-hue-base"] = `${hueShift}deg`;
  if (isLine && spikes !== 1) varStyle["--beam-spike-mul"] = num(spikes);
  if (strokeOpacity !== 1) varStyle["--beam-stroke-opacity"] = num(strokeOpacity);
  if (innerOpacity !== 1) varStyle["--beam-inner-opacity"] = num(innerOpacity);
  if (bloomOpacity !== 1) varStyle["--beam-bloom-opacity"] = num(bloomOpacity);
  if (isPulse && glowSx !== 1) varStyle["--pulse-glow-sx"] = num(glowSx);
  if (isPulse && glowSy !== 1) varStyle["--pulse-glow-sy"] = num(glowSy);
  if (isPulse && glowBoost !== 1) varStyle["--pulse-glow-boost"] = num(glowBoost);
  const hasVars = Object.keys(varStyle).length > 0;
  const beamStyle: CSSProperties | undefined = isPulseOutside
    ? ({ ...PULSE_OUTSIDE_TUNED_VARS, ...varStyle } as CSSProperties)
    : hasVars
      ? (varStyle as CSSProperties)
      : undefined;

  /* Live snippet: only non-default props survive. The dither draws from its
     own tuned looks, so the glow's styling props stay out of it. */
  const props: string[] = [];
  if (size !== "md") props.push(`size="${size}"`);
  if (isDither) props.push(`look="dither"`);
  if (moodOn) props.push("mood={reading}");
  if (successOn) props.push("done={isDone}", "success={success}");
  if (colorVariant !== "colorful") props.push(`colorVariant="${colorVariant}"`);
  if (strength !== 100) props.push(`strength={${num(strength / 100)}}`);
  if (duration !== defaultDuration) props.push(`duration={${num(duration)}}`);
  if (!isDither) {
    if (glowSize !== 1) props.push(`glowSize={${num(glowSize)}}`);
    if (brightness !== 1.3) props.push(`brightness={${num(brightness)}}`);
    if (saturation !== 1.2) props.push(`saturation={${num(saturation)}}`);
    if (hueRange !== 30) props.push(`hueRange={${num(hueRange)}}`);
  }
  if (radius !== 16) props.push(`borderRadius={${num(radius)}}`);
  if (staticColors && !isDither) props.push("staticColors");
  if (!active) props.push("active={false}");
  if (hasVars && !isDither) {
    const varLines = Object.entries(varStyle)
      .map(([k, v]) => `'${k}': ${typeof v === "string" ? `'${v}'` : v}`)
      .join(", ");
    props.push(`style={{ ${varLines} }}`);
  }
  if (core && !isDither) props.push("css={beamCss}");
  const attrs = props.length ? "\n  " + props.join("\n  ") + "\n" : "";
  const coreDecl = core && !isDither ? `const beamCss = ${tpl(core)};\n\n` : "";
  const moodImport = moodOn
    ? `// Mood recognition: the kit and its model (MoodRecognition.json) are a\n// separate download, free with a Libraries.dev account.\nimport { useMood } from './mood-recognition';\n`
    : "";
  const moodDecl = moodOn ? `// Inside <MoodProvider model={model}>, around your app:\nconst reading = useMood();\n\n` : "";
  /* The success moment: the Pro module's options that changed, once. */
  let successImport = "";
  let successDecl = "";
  if (successOn) {
    const opts: string[] = [`style: '${successStyle}'`];
    if (successStyle === "fall") {
      const f: string[] = [];
      if (shedOver !== FALL_DEFAULTS.shedOver) f.push(`shedOver: ${num(shedOver)}`);
      if (gravity !== FALL_DEFAULTS.gravity) f.push(`gravity: ${num(gravity)}`);
      if (scatter !== FALL_DEFAULTS.scatter) f.push(`scatter: ${num(scatter)}`);
      if (f.length) opts.push(`fall: { ${f.join(", ")} }`);
    } else {
      const w: string[] = [];
      if (reach !== waveReachFor(size)) w.push(`reach: ${num(reach)}`);
      if (waveLife !== WAVE_LIFE) w.push(`life: ${num(waveLife)}`);
      if (w.length) opts.push(`wave: { ${w.join(", ")} }`);
    }
    successImport = `// Libraries Pro: \`npx libraries-dev skill --pro\` copies border-beam-pro/ into your project.\nimport { beamSuccess } from './border-beam-pro';\n`;
    successDecl = `// Once, outside render:\nconst success = beamSuccess({ ${opts.join(", ")} });\n\n`;
  }
  const snippet = `import { BorderBeam } from 'border-beam';\n${moodImport}${successImport}\n${coreDecl}${successDecl}${moodDecl}<BorderBeam${attrs}>\n  <Card>Content</Card>\n</BorderBeam>`;

  /* The ports mirror the web props (border-beam-native/src/types.ts,
     BorderBeamKit/BorderBeam.swift) with two differences the snippets
     honor: neither auto-detects the child's radius, so borderRadius is
     always written; and glowSize plus the CSS-variable tuning are web-only,
     so they are left out rather than invented. Both ports default to the
     dark theme, so light is spelled out when the Studio is in light. */
  const rn: string[] = [];
  if (size !== "md") rn.push(`size="${size}"`);
  if (colorVariant !== "colorful") rn.push(`colorVariant="${colorVariant}"`);
  if (theme === "light") rn.push(`theme="light"`);
  rn.push(`borderRadius={${num(radius)}}`);
  if (strength !== 100) rn.push(`strength={${num(strength / 100)}}`);
  if (duration !== defaultDuration) rn.push(`duration={${num(duration)}}`);
  if (brightness !== 1.3) rn.push(`brightness={${num(brightness)}}`);
  if (saturation !== 1.2) rn.push(`saturation={${num(saturation)}}`);
  if (hueRange !== 30) rn.push(`hueRange={${num(hueRange)}}`);
  if (staticColors) rn.push("staticColors");
  if (!active) rn.push("active={false}");
  const rnAttrs = "\n  " + rn.join("\n  ") + "\n";
  const portNote = isDither ? "// The dither look is web-only for now: this is the glow.\n" : "";
  const rnSnippet = `import { BorderBeam } from 'border-beam-native';\n\n${portNote}<BorderBeam${rnAttrs}>\n  <Card />\n</BorderBeam>`;

  const swiftSize: Record<BorderBeamSize, string> = {
    sm: ".sm", md: ".md", line: ".line", "pulse-outside": ".pulseOutside", "pulse-inner": ".pulseInner",
  };
  const sw: string[] = [];
  if (size !== "md") sw.push(`size: ${swiftSize[size]}`);
  if (colorVariant !== "colorful") sw.push(`colorVariant: .${colorVariant}`);
  if (theme === "light") sw.push("theme: .light");
  sw.push(`borderRadius: ${num(radius)}`);
  if (strength !== 100) sw.push(`strength: ${num(strength / 100)}`);
  if (duration !== defaultDuration) sw.push(`duration: ${num(duration)}`);
  if (brightness !== 1.3) sw.push(`brightness: ${num(brightness)}`);
  if (saturation !== 1.2) sw.push(`saturation: ${num(saturation)}`);
  if (hueRange !== 30) sw.push(`hueRange: ${num(hueRange)}`);
  if (staticColors) sw.push("staticColors: true");
  if (!active) sw.push("active: false");
  const swiftSnippet = `import BorderBeamKit\n\n${portNote}BorderBeam(\n    ${sw.join(",\n    ")}\n) {\n    Card()\n}`;

  const platforms = [
    {
      id: "rn",
      label: "React Native",
      installTitle: "Install border-beam-native with Skia and Reanimated",
      install: "npm install border-beam-native @shopify/react-native-skia react-native-reanimated",
      note: "border-beam-native is not on npm yet — it lives in this repo at packages/border-beam/ports/react-native/border-beam-native. Expo needs expo run:ios / run:android (native modules).",
      usage: rnSnippet,
    },
    {
      id: "swift",
      label: "SwiftUI",
      installTitle: "Add BorderBeamKit from GitHub with Swift Package Manager (iOS 17+)",
      install: `// Package.swift — or Xcode: File › Add Package Dependencies… › paste the URL (Branch: main)\n.package(url: "https://github.com/Jakubantalik/Libraries.dev", branch: "main")\n// …and in your target's dependencies:\n.product(name: "BorderBeamKit", package: "Libraries.dev")`,
      note: "Build through Xcode: the Metal shader is compiled by Xcode's build system, not by SwiftPM alone.",
      usage: swiftSnippet,
    },
  ];

  return (
    <>
      <div className="pg">
        <StageBar library="Border beam" prompt={{ pkg: "border-beam", docsPath: "/beam.html", snippet, platforms }} agent={{ libraryId: "beam", params: agentParams, labels: BEAM_PARAM_LABELS, onApply: applyAgentParams }} />
        <div className="pg-stage" data-phone-dock="bottom">
          {visible && (
          <BorderBeam
            size={size}
            look={look}
            mood={moodProp}
            done={successOn && done}
            success={success}
            colorVariant={colorVariant}
            theme={theme}
            active={active}
            strength={strength / 100}
            duration={duration}
            glowSize={glowSize}
            brightness={brightness}
            saturation={saturation}
            hueRange={hueRange}
            borderRadius={radius !== 16 ? radius : undefined}
            staticColors={staticColors}
            style={beamStyle}
            css={(!isDither && core) || undefined}
          >
            <DemoCard size={size} radius={radius} />
          </BorderBeam>
          )}
          <button
            type="button"
            className="btn-animate pg-play"
            onClick={() => setActive((a) => !a)}
            aria-pressed={active}
          >
            {active ? "Pause" : "Play"}
          </button>
        </div>

        <ControlsPanel
          library="Border beam"
          agent={{
            libraryId: "beam",
            params: agentParams,
            labels: BEAM_PARAM_LABELS,
            onApply: applyAgentParams,
            core: coreWiring,
          }}
        >
          <PgTabs label="Family" options={FAMILY_OPTIONS} value={family} onChange={handleFamilyChange} />
          <PgTabs label="Type" options={SIZE_OPTIONS_BY_FAMILY[family]} value={size} onChange={handleSizeChange} />
          <PgGroup label="Look">
            <PgTabs label="Look" hideLabel options={LOOK_OPTIONS} value={look} onChange={chooseLook} />
            {isDither && (
              <span style={{ display: "block", fontSize: 12, lineHeight: 1.5, opacity: 0.6, margin: "0 0 4px" }}>
                Each type has its own dither: Small the comet on a pill, Large lenses of light along the edge, Line
                the sweep along the bottom, the pulses an exhale with drifting dust. Lit pixels near the pointer fly
                to it.
              </span>
            )}
          </PgGroup>
          <PgGroup label="Mood recognition">
            <span style={{ display: "block", fontSize: 12, lineHeight: 1.5, opacity: 0.6, margin: "0 0 10px" }}>
              Pairs the beam with Libraries.dev&apos;s{" "}
              <a href="/mood-recognition.html" style={{ color: "inherit", textDecoration: "underline" }}>Mood recognition</a>{" "}
              model (beta), which reads how the pointer moves, right on the device: when someone seems confused the
              beam turns calmer and less dense, when frustrated calmer still, its colours muted. The kit and its
              model are a separate download, free with a Libraries.dev account.
            </span>
            <PgTabs
              label="Mood recognition"
              hideLabel
              options={(["off", "on", "confused", "frustrated"] as const).map((v) => ({
                value: v,
                label: v === "off" ? "Off" : v === "on" ? "On" : v === "confused" ? "Confused" : "Frustrated",
                locked: v !== "off" && !isDither ? MOOD_LOOKS_NOTE : undefined,
                tip: MOOD_TIPS[v],
              }))}
              value={isDither ? moodMode : "off"}
              onChange={setMoodMode}
            />
            {moodStatus && (
              <span role="status" style={{ display: "block", fontSize: 12, lineHeight: 1.5, opacity: 0.7, margin: "2px 0 0" }}>
                {moodStatus}
              </span>
            )}
          </PgGroup>
          <PgGroup label="Success">
            <span style={{ display: "block", fontSize: 12, lineHeight: 1.5, opacity: 0.6, margin: "0 0 10px" }}>
              What the beam does when the work is done (<code>done</code>): with Fall it keeps moving while its pixels
              drop off and fall; with Wave the light fades as a ring of dust flies off the edge. Libraries Pro: it
              loads with your Pro account, and <code>npx libraries-dev skill --pro</code> brings it to your project.
            </span>
            <PgTabs
              label="Success"
              hideLabel
              options={(["off", "fall", "wave"] as const).map((v) => ({
                value: v,
                label: v === "off" ? "Off" : v === "fall" ? "Fall" : "Wave",
                locked: v !== "off" && !isDither ? MOOD_LOOKS_NOTE : undefined,
                tip: SUCCESS_TIPS[v],
              }))}
              value={isDither ? successStyle : "off"}
              onChange={setSuccessStyle}
            />
            {successOn && (
              <>
                <PgTabs
                  label="State"
                  options={[
                    { value: "working", label: "Generating" },
                    { value: "done", label: "Completed" },
                  ]}
                  value={done ? "done" : "working"}
                  onChange={(v) => setDoneNow(v === "done")}
                />
                {successStyle === "fall" ? (
                  <>
                    <PgSlider label="Shed over" value={shedOver} min={0} max={3} step={0.01} display={`${num(shedOver)}s`} onChange={setShedOver} />
                    <PgSlider label="Gravity" value={gravity} min={0} max={1200} step={10} display={`${gravity}`} onChange={setGravity} />
                    <PgSlider label="Scatter" value={scatter} min={0} max={120} step={1} display={`${scatter}`} onChange={setScatter} />
                  </>
                ) : (
                  <>
                    <PgSlider label="Reach" value={reach} min={4} max={120} step={1} display={`${reach}px`} onChange={setWaveReach} />
                    <PgSlider label="Life" value={waveLife} min={0.3} max={4} step={0.05} display={`${num(waveLife)}s`} onChange={setWaveLife} />
                  </>
                )}
              </>
            )}
            {successStatus && (
              <span role="status" style={{ display: "block", fontSize: 12, lineHeight: 1.5, opacity: 0.7, margin: "2px 0 0" }}>
                {successStatus}
              </span>
            )}
          </PgGroup>
          <PgTabs label="Color theme" options={COLOR_OPTIONS} value={colorVariant} onChange={setColorVariant} />
          <PanelSep />
          <PgGroup label="Motion">
            <PgSlider label="Duration" value={duration} min={0.5} max={6} step={0.02} display={`${num(duration)}s`} onChange={setDuration} />
          </PgGroup>
          <PanelSep />
          {isDither ? (
            /* The dither draws from each type's tuned looks: what carries
               over from the glow is its strength and the corner. */
            <PgGroup label="Dither styling">
              <PgSlider label="Strength" value={strength} min={0} max={100} step={1} display={`${strength}%`} onChange={setStrength} />
              <PgSlider label="Corner radius" value={radius} min={0} max={32} step={1} display={`${radius}px`} onChange={setRadius} />
            </PgGroup>
          ) : (
          /* Everything else that shapes the glow lives in one section. */
          <PgGroup label="Glow styling">
            <PgSlider label="Strength" value={strength} min={0} max={100} step={1} display={`${strength}%`} onChange={setStrength} />
            <PgSlider label="Corner radius" value={radius} min={0} max={32} step={1} display={`${radius}px`} onChange={setRadius} />
            <PgSlider label="Size" value={glowSize} min={0.25} max={3} step={0.05} display={`${num(glowSize)}×`} onChange={setGlowSize} />
            <PgSlider label="Brightness" value={brightness} min={0.5} max={2.2} step={0.05} display={`${num(brightness)}×`} onChange={setBrightness} />
            <PgSlider label="Saturation" value={saturation} min={0.4} max={2.2} step={0.05} display={`${num(saturation)}×`} onChange={setSaturation} />
            {/* The three stacked layers, each on its own multiplier: the
                1px hairline, the soft light inside it, the outer halo. */}
            <PgSlider label="Stroke" value={strokeOpacity} min={0} max={2} step={0.05} display={`${num(strokeOpacity)}×`} onChange={setStrokeOpacity} />
            <PgSlider label="Inner glow" value={innerOpacity} min={0} max={2} step={0.05} display={`${num(innerOpacity)}×`} onChange={setInnerOpacity} />
            <PgSlider label="Bloom" value={bloomOpacity} min={0} max={2} step={0.05} display={`${num(bloomOpacity)}×`} onChange={setBloomOpacity} />
            {!staticColors && (
              <>
                <PgSlider label="Hue range" value={hueRange} min={0} max={120} step={1} display={`${hueRange}°`} onChange={setHueRange} />
                <PgSlider label="Hue shift" value={hueShift} min={-180} max={180} step={5} display={`${hueShift}°`} onChange={setHueShift} />
              </>
            )}
            {isLine && (
              <PgSlider label="Spikes" value={spikes} min={0} max={2} step={0.05} display={`${num(spikes)}×`} onChange={setSpikes} />
            )}
            {isPulse && (
              <>
                <PgSlider label="Glow spread X" value={glowSx} min={0.5} max={2} step={0.05} display={`${num(glowSx)}×`} onChange={setGlowSx} />
                <PgSlider label="Glow spread Y" value={glowSy} min={0.5} max={2} step={0.05} display={`${num(glowSy)}×`} onChange={setGlowSy} />
                <PgSlider label="Glow boost" value={glowBoost} min={0.5} max={2} step={0.05} display={`${num(glowBoost)}×`} onChange={setGlowBoost} />
              </>
            )}
          </PgGroup>
          )}
        </ControlsPanel>

        <Snippet code={snippet} />
      </div>
    </>
  );
}
