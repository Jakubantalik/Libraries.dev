import { gaussBlur } from '../engine/glow/bake';
import { paintTextRun } from '../engine/textMask';

/**
 * Figma inner shadow on the text: a hairline of light along the top inside edge
 * of every glyph. CSS has no inner shadow for text, so it is computed — glyph
 * alpha minus the same alpha shifted down leaves exactly that top rim, which is
 * then blurred and drawn white on an overlay above the metal.
 */
export interface TextInnerShadow {
  offsetY: number;
  blur: number;
  alpha: number;
}

function drawInnerShadow(
  cv: HTMLCanvasElement,
  root: HTMLElement,
  textEl: HTMLElement,
  sh: TextInnerShadow
): void {
  const dpr = window.devicePixelRatio || 1;
  const rr = root.getBoundingClientRect();
  const w = Math.max(1, Math.round(rr.width * dpr));
  const h = Math.max(1, Math.round(rr.height * dpr));
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const og = off.getContext('2d', { willReadFrequently: true });
  const g = cv.getContext('2d');
  if (!og || !g) return;
  og.fillStyle = '#fff';
  paintTextRun(og, root, textEl, dpr);
  const d = og.getImageData(0, 0, w, h).data;
  const n = w * h;
  const a = new Float32Array(n);
  for (let i = 0, j = 3; i < n; i++, j += 4) a[i] = d[j] / 255;
  const shift = Math.max(1, Math.round(sh.offsetY * dpr)) * w;
  const rim = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const above = i >= shift ? a[i - shift] : 0;
    // Coverage the shifted glyph doesn't cover — the strip along the top edge.
    // A difference, not a product: on anti-aliased side edges both values are
    // partial and a product lit every edge of every glyph.
    rim[i] = Math.max(0, a[i] - above);
  }
  const blurred = gaussBlur(rim, w, h, sh.blur * dpr);
  cv.width = w;
  cv.height = h;
  cv.style.width = `${rr.width}px`;
  cv.style.height = `${rr.height}px`;
  const img = g.createImageData(w, h);
  const o = img.data;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    o[j] = 255;
    o[j + 1] = 255;
    o[j + 2] = 255;
    // Clipped to the glyph, so the blur never leaks outside the letterform.
    o[j + 3] = Math.round(Math.min(1, blurred[i] * a[i] * sh.alpha) * 255);
  }
  g.putImageData(img, 0, 0);
}

// MetalFx dresses its root as a button: fill, inset rims and the inner hairline.
// Bare text wants none of that — only the glyphs.
export const BARE_STYLE_ID = 'mfx-bare-style';
export const BARE_CSS =
  '.metal-fx-root[data-mfx-bare]{background:transparent!important}' +
  '.metal-fx-root[data-mfx-bare]::before,.metal-fx-root[data-mfx-bare]::after{box-shadow:none!important}' +
  '.metal-fx-root[data-mfx-bare] .metal-fx-inner{display:none!important}';

export function ensureBareStyle(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(BARE_STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = BARE_STYLE_ID;
  st.textContent = BARE_CSS;
  document.head.appendChild(st);
}

export { drawInnerShadow };
