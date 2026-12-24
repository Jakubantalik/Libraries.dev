// The bridge between the shared animation loop and the per-instance glow SVGs.
//
// Module scope on purpose, exactly like the React entry: the loop module does
// not import glow directly, it invokes this callback for one queued instance
// per frame (round-robin), so render work stays proportional to the frame
// budget no matter how many instances are mounted.

import { setGlowCallback } from '../engine/renderer/loop';
import { updateGlow, type GlowHandles } from '../engine/glow/glow';
import type { MetalFxInstance } from '../engine/renderer/core';

export interface GlowEntry {
  handles: GlowHandles;
  themeRef: { current: 'dark' | 'light' };
}

export const glowHandlesMap = new Map<MetalFxInstance, GlowEntry>();

/** Opt-in introspection for dev tooling: with `globalThis.__MFX_DEBUG__ = true`
 *  the live instance → glow map is exposed as `globalThis.__mfxGlow` on the
 *  next mount. Never set in production. */
export function exposeGlowDebug(): void {
  const g = globalThis as { __MFX_DEBUG__?: boolean; __mfxGlow?: unknown };
  if (g.__MFX_DEBUG__) g.__mfxGlow = glowHandlesMap;
}

let installed = false;

export function installGlowBridge(): void {
  if (installed) return;
  installed = true;
  setGlowCallback((inst, nowMs) => {
    const entry = glowHandlesMap.get(inst);
    if (!entry) return false;
    return updateGlow(entry.handles, inst, nowMs, inst.opacityMul * inst.glowGain, entry.themeRef.current);
  });
}
