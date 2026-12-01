import { useSyncExternalStore } from "react";
import type { BorderBeamSuccess } from "border-beam";
import { runtimeUrl, type ProLoadState } from "./pro-runtime";

/* Border Beam's success moment (the fall and the wave), loaded at runtime
   for the Border Beam Studio.

   It is Libraries Pro code: not in this repository, the site's bundle or the
   border-beam npm package (which only fades the light out on `done`). The
   module comes from GET /runtime/border-beam for a signed-in Pro account (on
   a dev server, /__pro/border-beam.js from a local libraries-pro checkout),
   imported from a blob URL. It imports nothing at run time. */

/* The shapes the module exports: the contract, not the code. */
export interface BeamFallOptions {
  gravity?: number;
  drag?: number;
  life?: number;
  hold?: number;
  dissolve?: number;
  shedOver?: number;
  sweep?: number;
  scatter?: number;
  pop?: number;
  motion?: "free" | "grid";
}
export interface BeamWaveOptions {
  reach?: number;
  life?: number;
  thin?: number;
  rows?: number;
  density?: number;
  stagger?: number;
  sweep?: number;
  wave?: number;
  bumps?: number;
  roll?: number;
  size?: number;
  opacity?: number;
  whiten?: number;
}
export interface BeamSuccessOptions {
  style?: "fall" | "wave";
  fall?: BeamFallOptions;
  wave?: BeamWaveOptions;
}
interface BeamPro {
  beamSuccess(options?: BeamSuccessOptions): BorderBeamSuccess;
}

let mod: BeamPro | null = null;
let pending: Promise<BeamPro> | null = null;
let state: ProLoadState = "idle";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Loads the module once per page; a failed load is forgotten, so the next ask tries again. */
export function loadBeamPro(): Promise<BeamPro> {
  if (mod) return Promise.resolve(mod);
  if (pending) return pending;
  state = "loading";
  emit();
  pending = (async () => {
    const res = await fetch(runtimeUrl("border-beam"), { credentials: "include", cache: "no-store" });
    if (!res.ok) throw Object.assign(new Error(`Border Beam Pro: HTTP ${res.status}`), { status: res.status });
    const url = URL.createObjectURL(new Blob([await res.text()], { type: "text/javascript" }));
    try {
      return (await import(/* @vite-ignore */ url)) as BeamPro;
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
      console.warn("Libraries Pro: Border Beam's success moment did not load", err);
      throw err;
    }
  );
  return pending;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The module once it has loaded (null before), and how loading went. */
export function useBeamPro(): { pro: BeamPro | null; state: ProLoadState } {
  const pro = useSyncExternalStore(subscribe, () => mod);
  const s = useSyncExternalStore(subscribe, () => state);
  return { pro, state: s };
}
