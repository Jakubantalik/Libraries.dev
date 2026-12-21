/* Distortion waves — live layers.

   The wave bends a picture of the views taken as it starts, so what animates
   inside them would stand still while the wave passes. A live layer is the way
   round it: a Skia picture the wave itself draws, every frame, bent and
   blurred with everything around it — an avatar turning into a check as the
   front passes over it, a number counting, a line of text swapping.

   <WaveLive> holds its place in the layout as an empty view; the wave's canvas
   draws its picture there, at rest as well as while the wave is out, so the
   picture is never part of the pictures the wave takes. Outside a
   <DistortionWave> it draws its picture itself. */

import React, { createContext, useContext, useEffect, useId, useRef } from "react";
import { View, type ViewProps } from "react-native";
import { useAnimatedReaction, type SharedValue } from "react-native-reanimated";
import { Canvas, Picture, Skia, TileMode, FilterMode, type SkPicture, type SkRect, type SkShader } from "@shopify/react-native-skia";

export type ViewInstance = React.ComponentRef<typeof View>;

/** 0 for a layer in the first view, 1 for one in the revealed view. */
export type LiveSide = 0 | 1;

/** A live layer's place, in the wave's view points. */
export interface LiveRect {
  id: string;
  side: LiveSide;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LiveRegistry {
  register(id: string, side: LiveSide, ref: React.RefObject<ViewInstance | null>): void;
  unregister(id: string): void;
  /** Measures the layers again, after one has moved. */
  relayout(): void;
  /** Each layer's current picture, by id, written on the UI thread. */
  pictures: SharedValue<Record<string, SkPicture>>;
}

export const WaveContext = createContext<LiveRegistry | null>(null);
export const SideContext = createContext<LiveSide>(0);

export interface WaveLiveProps extends Omit<ViewProps, "children"> {
  /** What the layer shows, drawn from its top left corner. Give a new picture
      every frame it changes, from a worklet. */
  picture: SharedValue<SkPicture>;
}

/** A layer of the view the wave draws itself, every frame: see the top of the file. */
export function WaveLive({ picture, style, onLayout, ...rest }: WaveLiveProps) {
  const registry = useContext(WaveContext);
  const side = useContext(SideContext);
  const ref = useRef<ViewInstance>(null);
  const id = useId();

  useEffect(() => {
    if (!registry) return;
    registry.register(id, side, ref);
    return () => registry.unregister(id);
  }, [registry, side, id]);

  const pictures = registry?.pictures;
  useAnimatedReaction(
    () => picture.value,
    (pic) => {
      if (!pictures) return;
      const next: Record<string, SkPicture> = {};
      const was = pictures.value;
      for (const key in was) if (key !== id) next[key] = was[key];
      if (pic) next[id] = pic;
      pictures.value = next;
    },
    [pictures, id],
  );

  if (!registry) {
    return (
      <Canvas style={style} {...rest}>
        <Picture picture={picture} />
      </Canvas>
    );
  }
  return (
    <View
      ref={ref}
      collapsable={false}
      pointerEvents="none"
      style={style}
      onLayout={(e) => {
        registry.relayout();
        onLayout?.(e);
      }}
      {...rest}
    />
  );
}

/** One side's live layers, as the wave reads them. */
export interface LiveSet {
  /** All of them in one picture, in view points. */
  picture: SkPicture;
  /** Sharp, near and far blurred, as picture shaders in view points. */
  shaders: SkShader[];
}

/** How far a live picture may draw outside its placeholder, pt: a badge's hop,
    a check's overshoot. */
const SPILL = 24;

/** A picture as a shader in the picture's own coordinates: a picture shader
    puts its tile's corner at the origin, so it is moved back to where the
    tile is. (Worklets take what they call from above them: keep it first.) */
function pictureShader(picture: SkPicture, tile: SkRect): SkShader {
  "worklet";
  const m = Skia.Matrix();
  m.translate(tile.x, tile.y);
  return picture.makeShader(TileMode.Decal, TileMode.Decal, FilterMode.Linear, m, tile);
}

function blurredShader(sharp: SkPicture, bounds: SkRect, sigma: number): SkShader {
  "worklet";
  const pad = Math.ceil(sigma * 3);
  const out = Skia.XYWHRect(bounds.x - pad, bounds.y - pad, bounds.width + pad * 2, bounds.height + pad * 2);
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(out);
  const paint = Skia.Paint();
  paint.setImageFilter(Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Decal, null));
  canvas.saveLayer(paint, out);
  canvas.drawPicture(sharp);
  canvas.restore();
  return pictureShader(recorder.finishRecordingAsPicture(), out);
}

/** One side's layers, gathered: null when it has none drawn. `near` and `far`
    are the blur radii of the two blurred copies, in view points. */
export function liveSet(rects: LiveRect[], pictures: Record<string, SkPicture>, side: LiveSide, near: number, far: number): LiveSet | null {
  "worklet";
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let count = 0;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.side !== side || !pictures[r.id]) continue;
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
    count++;
  }
  if (count === 0) return null;
  const bounds = Skia.XYWHRect(x0 - SPILL, y0 - SPILL, x1 - x0 + SPILL * 2, y1 - y0 + SPILL * 2);
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(bounds);
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    const pic = pictures[r.id];
    if (r.side !== side || !pic) continue;
    canvas.save();
    canvas.translate(r.x, r.y);
    canvas.drawPicture(pic);
    canvas.restore();
  }
  const picture = recorder.finishRecordingAsPicture();
  // Picture shaders are drawn into a texture only when first sampled, so the
  // blurred ones cost nothing at rest.
  return {
    picture,
    shaders: [
      pictureShader(picture, bounds),
      blurredShader(picture, bounds, near),
      blurredShader(picture, bounds, far),
    ],
  };
}
