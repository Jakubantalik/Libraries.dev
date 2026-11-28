import { useSyncExternalStore } from "react";
import { runtimeUrl, type ProLoadState } from "./pro-runtime";

/* Mood recognition, loaded at runtime for the Border Beam Studio.

   The kit's engine and its model (MoodRecognition.json) are Libraries Pro
   content under the Model License: neither is in this repository or the
   site's bundle. Like voice-glow's Pro looks (pro-runtime.tsx), the module
   comes from GET /runtime/mood-recognition for a signed-in Pro account (on a
   dev server, /__pro/mood-recognition.js from a local libraries-pro
   checkout), imported from a blob URL. It reads this page's own pointer, on
   the device, and nothing is sent anywhere. */

/** What the Studio uses of a reading: the mood named and how far the UI reacts. */
export interface StudioMoodReading {
  mood: "frustrated" | "confused" | "lost" | "away" | null;
  reaction: number;
}

interface MoodReader {
  start(): void;
  stop(): void;
}
interface MoodModule {
  model: unknown;
  createMoodReader(opts: { model?: unknown; baselineKey?: string | null; onReading?: (r: StudioMoodReading) => void }): MoodReader;
}

let mod: MoodModule | null = null;
let reader: MoodReader | null = null;
let pending: Promise<MoodModule> | null = null;
let state: ProLoadState = "idle";
let reading: StudioMoodReading | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load(): Promise<MoodModule> {
  if (mod) return Promise.resolve(mod);
  if (pending) return pending;
  state = "loading";
  emit();
  pending = (async () => {
    const res = await fetch(runtimeUrl("mood-recognition"), { credentials: "include", cache: "no-store" });
    if (!res.ok) throw Object.assign(new Error(`Mood recognition: HTTP ${res.status}`), { status: res.status });
    const url = URL.createObjectURL(new Blob([await res.text()], { type: "text/javascript" }));
    try {
      return (await import(/* @vite-ignore */ url)) as MoodModule;
    } finally {
      URL.revokeObjectURL(url);
    }
  })().then(
    (m) => {
      mod = m;
      state = "ready";
      emit();
      return m;
    },
    (err: { status?: number }) => {
      pending = null;
      state = err && (err.status === 401 || err.status === 403) ? "denied" : "error";
      emit();
      console.warn("Libraries Pro: mood recognition did not load", err);
      throw err;
    }
  );
  return pending;
}

/** Starts reading the pointer (loading the model first, once). */
export function startMoodReading(): void {
  load().then(
    (m) => {
      if (reader) return;
      reader = m.createMoodReader({
        model: m.model,
        baselineKey: "studio-mood-baseline",
        onReading: (r) => {
          // A reading every 66 ms; the Studio re-renders only when it moves.
          const next = { mood: r.mood, reaction: Math.round(r.reaction * 100) / 100 };
          if (reading && reading.mood === next.mood && reading.reaction === next.reaction) return;
          reading = next;
          emit();
        },
      });
      reader.start();
    },
    () => {}
  );
}

export function stopMoodReading(): void {
  reader?.stop();
  reader = null;
  reading = null;
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The latest reading (null before the first, or while off) and how loading went. */
export function useMoodReading(): { reading: StudioMoodReading | null; state: ProLoadState } {
  const r = useSyncExternalStore(subscribe, () => reading);
  const s = useSyncExternalStore(subscribe, () => state);
  return { reading: r, state: s };
}
