# Distortion waves for React Native

The distortion wave of [DistortionWavesKit](../ios/DistortionWavesKit) and the
React package, for React Native: it opens from a button, an edge or an avatar
and carries one view into another — a quick pull toward the source, a soft
swell with progressive blur and chromatic aberration, colour that stays on the
edges with a hairline on the glass, and tiny white sparks.

The timeline is ported line for line from the SwiftUI library, and the shader
from its three Metal shaders, so a frame here matches the SwiftUI frame at the
same point of the run.

Built on [React Native Skia](https://shopify.github.io/react-native-skia/) and
[Reanimated](https://docs.swmansion.com/react-native-reanimated/). Every frame
is worked out on the UI thread in a worklet and drawn with one shader pass:
nothing crosses to JavaScript while the wave plays.

## Install

```bash
npx expo install @shopify/react-native-skia react-native-reanimated react-native-worklets
```

Then add this folder's `src` to your app (it is not on npm yet). It runs in
Expo Go: Skia and Reanimated are in it. It needs the New Architecture.

## Use

```tsx
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { DistortionWave, type ViewInstance } from "react-native-distortion-waves";

function Transfer() {
  const [sent, setSent] = useState(false);
  const button = useRef<ViewInstance>(null);

  return (
    <DistortionWave
      style={StyleSheet.absoluteFill}
      revealed={sent}
      source={button}
      revealedContent={<Receipt />}
      overlay={
        <Pressable ref={button} onPressIn={() => setSent((s) => !s)}>
          <Text>{sent ? "Done" : "Confirm"}</Text>
        </Pressable>
      }
    >
      <Review />
    </DistortionWave>
  );
}
```

Setting `revealed` runs the wave forwards; setting it back collapses it into
its source. A touch on the source leans the front toward the finger.

`children` lie in the layout and size the element; `revealedContent` fills it
behind them. Give both an opaque background. Without `revealedContent` the
wave passes over `children` and leaves them as they were — the SwiftUI demo's
way, where the screen morphs in place under the wave.

### How it draws

A clear Skia canvas lies over the views and owns only the pixels the wave
changes: where it bends, splits or blurs them it draws from a picture of the
view; the colour and the dots are laid over whatever is there. Everywhere else
what shows is the live view, sharp and still animating. With two views the
first is live until the front leaves the source and the second from then on.

The pictures are taken with `makeImageFromView`, which holds the UI thread for
a frame or two. They are taken as each wave starts; when the views have not
changed since mounting or since `prepare()`, pass `recapture={false}` to start
without that pause.

### Dither

`look="dither"` draws the wave's colour as voice-glow's dither draws its glow
on a phone: the colour sampled on a grid of square pixels (a 3.2pt pitch), each
crisp and on or off by a 4×4 ordered dither of the colour's strength, lifted as
the voice lifts it, pushed vivid, whiter where it is strongest and cut to six
levels per channel; the pixels left off still show faintly as a grid, and a
blurred halo of the same colours lies over them, so the gaps between dense
pixels glow. Its strength drifts in soft patches as the voice's lobes do, so an
even colour reads as an organic scatter rather than an even screen; before the
launch the faint colour is gathered onto the ring closing on the source. The
front's bright line swells its pixels into a solid row, the edge's hairline is
the outermost row of pixels, and the sparks are single white pixels.

And the voice's dust. The voice's gathered beam travels along an edge and
leaves a strip of specks behind it; the wave's light that travels along the
edges is the wipe that takes their colour away, so the edge pixels it passes
leave their dust: each keeps a charge that fades, and shows a pale speck while
its charge is above its own threshold, so the trail thins out pixel by pixel
(`pixelDust`, seconds). It is worked out from when the wipe passed each pixel,
so it scrubs and reverses with the wave. The lens — the swell, the blur and the
colour split on your views — is the same in both looks.

```tsx
<DistortionWave look="dither" pixelSize={1.2} pixelGlow={0.5} … />
```

### Live layers

What animates inside a view while the wave is over it would stand still in
the picture. Draw it as a live layer instead: a Skia picture the wave draws
itself, every frame, bent and blurred with the rest — an avatar turning into a
check as the front passes, a status line swapping, a spinner.

```tsx
import { WaveLive } from "react-native-distortion-waves";
import { Skia } from "@shopify/react-native-skia";
import { useDerivedValue } from "react-native-reanimated";

function Badge({ done }: { done: SharedValue<number> }) {
  const picture = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, 64, 64));
    // …draw with done.value
    return recorder.finishRecordingAsPicture();
  });
  return <WaveLive picture={picture} style={{ width: 64, height: 64 }} />;
}
```

`<WaveLive>` holds its place as an empty view; the wave's canvas draws the
picture there, at rest too, so it is never part of the pictures the wave takes.
It may draw up to 24pt outside its box. Outside a `<DistortionWave>` it draws
itself.

### Props

Every other prop goes to the element, a `View`.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `children` | `ReactNode` | | The view that shows first. |
| `revealedContent` | `ReactNode` | | The view the wave leaves behind. |
| `overlay` | `ReactNode` | | Stays above the wave, unbent and uncoloured. Put the button that starts it here. |
| `revealed` | `boolean` | | Which view shows. Changing it runs the wave. |
| `type` | `"vertical" \| "horizontal" \| "center"` | `"vertical"` | The shape of the front. |
| `source` | view ref or `{ x, y, w, h }` | a place that suits the type | Where the wave starts, read as it leaves. |
| `focus` | `{ x, y } \| null` | the last touch on the source | The point the front leans toward. |
| `palette` | `"colorful" \| "green" \| "ocean" \| "sunset" \| "mono"`, `#RRGGBB` or a `Palette` | the type's own | The colours. |
| `appearance` | `"auto" \| "light" \| "dark"` | `"auto"` | The surface the wave is drawn on. `"auto"` follows the app's colour scheme (`useColorScheme`). On a light surface the colour is 40% fainter, the lens's blur lighter, the palettes deeper, mono has no edge line, and the edge line and sparks are near-black. See [Light and dark](#light-and-dark). |
| `look` | `"glow" \| "dither"` | `"glow"` | Soft light, or voice-glow's pixel dither. See [Dither](#dither). |
| `pixelSize` | `number` | `1` | The dither's pixel pitch, as a multiplier of voice-glow's 3.2pt. |
| `pixelGlow` | `number` | `0.6` | The dither's halo over its pixels, 0–1. |
| `pixelDust` | `number` | `1.5` | Seconds the dust the edges leave as they are wiped takes to fall to a third; 0 turns it off. |
| `waveStyle` | `Partial<WaveStyle>` | the type's own | Any of the wave's numbers, as in `DistortionWaveStyle`. |
| `scale` | `number` | `1` | Points of the view per point of the wave: less fits the phone-sized wave to a card. |
| `cornerRadius` | `number` | the style's `borderRadius` | The radius the edge colour follows. `borderCurve: "continuous"` (or none) follows iOS's continuous corners. |
| `scrub` | `number \| null` | | Holds the wave at this point of its run, 0 to 1. |
| `live` | `boolean` | `true` | Whether the views stay live wherever the wave leaves them alone. |
| `recapture` | `boolean` | `true` | Pictures the views again as each wave starts. |
| `prewarm` | `boolean` | `true` | Pictures the views and builds the shader after mounting. |
| `reducedMotion` | `"system" \| "always" \| "never"` | `"system"` | When to crossfade instead. |
| `pressure` | `boolean \| number` | `false` | Whether the wave answers how hard it was sent. See [Pressure](#pressure). |
| `onLaunch` | `(pressure: number) => void` | | Called as the front leaves the source, with how hard it was sent, 0–1. |
| `onFinish` | `(revealed: boolean) => void` | | Called when a wave ends. |

### Pressure

With `pressure` on, a firm press gathers longer and deeper before the wave
leaves and sends a stronger wave; a light tap is quick and subtle.

```tsx
<DistortionWave revealed={sent} pressure onLaunch={(firmness) => {
  // The front has left: time what follows from here.
}} … />
```

The touch on the wave that sent it is read as it comes down: how long it
stays down, how big it gets (a finger pressed harder flattens) and its force
where the hardware has it, each against this person's usual press, learnt as
they use the app, so a usual press plays the style exactly as tuned. The
anticipation follows the press live, up to `pressureTiming` times longer or
quicker; the strength is read at the launch. Tune it with `waveStyle`:
`pressureResponse` (0–1, 0 off), `pressureTiming`, `pressureDepth`,
`pressureStrength`.

React Native passes a touch's size to JavaScript only in its W3C pointer
events, which are off by default on iOS. Without them (in Expo Go, say) the
press is read from its length and force. To have size too, in a development
build, turn them on before React Native starts, in the app delegate:

```objc
#import <React/RCTConstants.h>
RCTSetDispatchW3CPointerEvents(YES);
```

`pressure={0.8}` takes a pressure the app read itself; `play({ pressure })`
does the same for one wave.

### Light and dark

The wave is drawn for the surface it runs on. With the default
`appearance="auto"` it follows the app's colour scheme (`useColorScheme`): a
light scheme is a light surface, read as each wave leaves from rest, so a
theme switch shows from the next wave. On a light surface:

- the colour is 40% fainter: `strength`, `rimStrength`, `hairlineOpacity` and
  `gatherGlow` at 0.6 of their values
- the lens's blur is 0.35 of its value (the screens' far blurred copy is made
  at it) and its trail behind the front half as long, since blurred dark text
  on white turns to a grey fog
- the palettes are their light versions (`LIGHT_PALETTES`: the same hues
  without their pale tints), one colour has no pale tint ahead of the front,
  and mono has no edge line
- the edge line and the sparks are near-black instead of white, and there is
  no near-white core behind the front
- with `look="dither"`, the pixels keep their colour at full strength instead
  of whitening, and the dust the edges leave is the edge's colour

The multipliers are applied over your `waveStyle`, so one style works on both
surfaces. Set `appearance="light"` or `"dark"` to fix it, for an app whose
screens do not follow the system's scheme. Drawing the wave yourself from the
model, `lightStyle(style)` gives the light style.

### Handle

```tsx
const wave = useRef<DistortionWaveHandle>(null);

wave.current?.play();          // from the start; takes { source, focus, pressure }
wave.current?.reverse();       // back to the first view
wave.current?.reset();         // straight back, with no wave
await wave.current?.prepare(); // picture the views now
```

## The example

`example/` is an Expo app with the SwiftUI demo's prototypes: Send money
(vertical, from the Confirm button), the USDC sheet (center, from the token),
Horizontal (from the left edge) and Two views. Swipe left to go on to the next.

```bash
cd example && npm install && npx expo start
```

Open it in Expo Go. The switch at the top picks the glow or the dither. Links
set it up for screenshots and timing:

- `exp://127.0.0.1:8081/--/?proto=usdc&p=0.3` holds the USDC wave at 0.3,
  like the SwiftUI demo's `-progress 0.3 -prototype usdc`.
- `exp://127.0.0.1:8081/--/?proto=send&auto=1` sends again and again and logs
  each wave's UI-thread frame times (`BENCH …`) to Metro.

The example runs the library straight from `../src` (see `metro.config.js`).

## Status

Tested on iOS 26 in the Simulator, in Expo Go (SDK 58, React Native 0.88,
Skia 2.14, Reanimated 4.7). Android is untested. Frames there match the
SwiftUI demo's at the same progress, and every wave holds the Simulator's
60 Hz, with at most one late frame; the frame's worklet costs about 0.5 ms
(0.9 ms at the 95th percentile). It has not yet been timed on a phone at
120 Hz, or in a release build.

## Licence

MIT — see [LICENSE](LICENSE).
