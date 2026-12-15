/* Distortion waves — the two screens the lens bends.

   A screen is a picture of one view (makeImageFromView) with two blurred
   copies made from it once: the near one at 7pt, as the SwiftUI stage's
   first copy, and the far one at the style's blur radius. The copies are
   downsampled so the blur stays cheap, and kept, so a frame of the wave is
   one draw that reads them.

   Keep all three raster. Hermes may free a GPU image or surface on its GC
   thread, and that corrupts Skia's resource cache. */

import { FilterMode, MipmapMode, Skia, TileMode, type SkImage, type SkShader } from "@shopify/react-native-skia";

/** Near copy's blur radius, pt, as the SwiftUI stage's. */
export const NEAR = 7;

export interface Screen {
  /** Sharp, near and far, as image shaders in points. */
  shaders: SkShader[];
  /** Kept so they are not collected while the shaders use them. */
  images: SkImage[];
  /** The far copy's blur radius, pt. */
  blur: number;
}

/** A blurred copy of `sharp`, downsampled so the kernel stays short. */
function blurred(sharp: SkImage, widthPt: number, heightPt: number, sigmaPt: number): SkImage {
  "worklet";
  const W = sharp.width();
  const H = sharp.height();
  const pxPerPt = W / widthPt;
  const sigmaPx = sigmaPt * pxPerPt;
  // A sixth of the radius per texel: enough for the gaussian to stay smooth
  // when bilinear sampling stretches it back.
  const f = Math.max(1, Math.min(sigmaPx / 6, 8));
  const dw = Math.max(1, Math.round(W / f));
  const dh = Math.max(1, Math.round(H / f));
  const surface = Skia.Surface.Make(dw, dh);
  if (!surface) return sharp;
  const canvas = surface.getCanvas();
  canvas.scale(dw / W, dh / H);
  const paint = Skia.Paint();
  paint.setImageFilter(Skia.ImageFilter.MakeBlur(sigmaPx, sigmaPx, TileMode.Clamp, null));
  canvas.drawImage(sharp, 0, 0, paint);
  return surface.makeImageSnapshot();
}

function shaderOf(image: SkImage, widthPt: number, heightPt: number): SkShader {
  "worklet";
  const m = Skia.Matrix();
  m.scale(widthPt / image.width(), heightPt / image.height());
  return image.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None, m);
}

/** A screen from a picture of a view `widthPt` × `heightPt` points. */
export function buildScreen(picture: SkImage, widthPt: number, heightPt: number, blurPt: number): Screen {
  "worklet";
  const far = Math.max(blurPt, NEAR);
  const near = blurred(picture, widthPt, heightPt, NEAR);
  const farImage = blurred(picture, widthPt, heightPt, far);
  return {
    shaders: [shaderOf(picture, widthPt, heightPt), shaderOf(near, widthPt, heightPt), shaderOf(farImage, widthPt, heightPt)],
    images: [picture, near, farImage],
    blur: far,
  };
}

/** Remakes the far copy for a new blur radius. */
export function reblurScreen(screen: Screen, widthPt: number, heightPt: number, blurPt: number): Screen {
  "worklet";
  const far = Math.max(blurPt, NEAR);
  if (far === screen.blur) return screen;
  const farImage = blurred(screen.images[0], widthPt, heightPt, far);
  return {
    shaders: [screen.shaders[0], screen.shaders[1], shaderOf(farImage, widthPt, heightPt)],
    images: [screen.images[0], screen.images[1], farImage],
    blur: far,
  };
}
