# DistortionWavesKit

**Distortion waves** for SwiftUI: a colourful wave that opens from the view
that started it — a button, a screen edge, an avatar — and carries one screen
into another. Everything falls toward the source for a moment, tiny white
sparks with it; then the front leaves the source and travels out as one soft
swell, lifting and bending what it passes, with a progressive blur and
chromatic aberration peaking on it. Its colour stays on the view's edges, with
a hairline on the glass, and is wiped away after the middle has cleared.

iOS 17+ / macOS 14+, rendered with SwiftUI Metal shaders. Free and MIT.

## Install

```swift
// Package.swift, or in Xcode: File › Add Package Dependencies… › paste the URL (Branch: main)
.package(url: "https://github.com/Jakubantalik/Libraries.dev", branch: "main")
// …and in your target's dependencies:
.product(name: "DistortionWavesKit", package: "Libraries.dev")
```

## Usage

```swift
import DistortionWavesKit

struct Transfer: View {
    @State private var sent = false
    @State private var button = CGRect.zero

    var body: some View {
        DistortionWave(isRevealed: sent, source: button, style: .vertical) {
            ReviewScreen()
        } revealed: {
            ReceiptScreen()
        }
        .overlay(alignment: .bottom) {
            Button("Confirm") { sent = true }
                .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { button = $0 }
        }
        .ignoresSafeArea()
    }
}
```

Flip `isRevealed` to send the wave out, flip it back to collapse it into the
source. `source` is in the wave's own coordinate space. Give both sides an
opaque background, and keep them free of UIKit-backed views and materials,
which SwiftUI cannot pass through a shader. The same view on both sides works
too: the wave then carries the screen into itself while you change it.

## Types

| Type | From | Use it for |
| --- | --- | --- |
| `.vertical` | a wide source at the bottom, up the screen | confirming a payment, sending, submitting |
| `.horizontal` | a tall source at the left, across the screen | an edge swipe, a side tab, going on to the next step |
| `.center` | the centre of a round source, as a ring | a success on an avatar or icon, inside a sheet or card |

`DistortionWaveStyle.vertical`, `.horizontal` and `.center` are the tuned
defaults for each — `.center` is tuned for a sheet about 500pt tall, in greens,
with the source itself held sharp at the middle so it can morph in place.

```swift
var style = DistortionWaveStyle(type: .center)
style.cornerRadius = 48          // the corners of the view the wave fills
style.palette = .green           // .colorful, .green, .ocean, .sunset, .mono, .single(color)
DistortionWave(isRevealed: done, source: avatarFrame, style: style) { Sheet() } revealed: { Sheet() }
```

The vertical and horizontal waves lean toward where the source was touched:
pass `focus:` (the touch point) and set `orientation` 0–1.

### Pressure

The wave can answer how hard its source was pressed: a firm press gathers
longer and deeper before the wave leaves and sends a stronger wave; a light
tap is quick and subtle.

```swift
@State private var pressure = DistortionWavePressure()

DistortionWave(isRevealed: sent, source: button, pressure: pressure, onLaunch: { firmness in
    // The front has left: time what follows from here.
}) { … } revealed: { … }

Button("Confirm") { sent = true }
    .distortionWavePressure(pressure)
```

Phones stopped measuring force with the iPhone XS, so the press is read from
how big the touch gets (a finger pressed harder flattens: `majorRadius`), how
long it stays down, and force where the hardware has it (3D Touch, Pencil).
Each is weighed against the person's own usual press, learnt as they use the
app and kept between launches, so a big thumb is not a hard press and a usual
press plays the style exactly as tuned.

The anticipation starts as the finger comes down and follows the press live:
it plays slower the harder the press turns out, up to `pressureTiming` times
longer, and a quick light tap has it over that many times sooner. The wave's
strength is read at the launch. Because the launch moves, time what follows
it from `onLaunch`, which also says how hard the press was, 0–1.
`pressure.lastPress` has the last press for a readout.

### Light and dark

The wave is drawn for the surface it runs on. With the default
`appearance: .automatic` it follows the environment's colour scheme, read
each time a wave leaves from rest. A screen that stays dark in light mode (or
light in dark mode) wants `appearance: .dark` (or `.light`). On a light
surface:

- the colour is 40% fainter: `strength`, `rimStrength`, `hairlineOpacity`
  and `gatherGlow` at 0.6 of their values
- the lens's `blur` is 0.35 of its value and its trail behind the front,
  `blurBehind`, half as long, since blurred dark text on white turns to a
  grey fog
- the palettes are their light versions, the same hues without their pale
  tints (`.lightColorful`, `.lightGreen`, `.lightOcean`, `.lightSunset`,
  `.lightMono`, `.lightSingle(color)`; a palette of your own stays as it is),
  and mono has no hairline
- the hairline and the dots are near-black instead of white, and there is no
  near-white core behind the front

```swift
DistortionWave(isRevealed: sent, source: button, style: .vertical, appearance: .light) { … } revealed: { … }
```

This goes over everything else, the press included, so one style works on
both surfaces: give the wave the style as tuned. `style.light()` and
`palette.light()` give what a light surface plays.

## Options

`DistortionWaveStyle`, grouped as in the Studio:

- **Timing** — `anticipation` (s), `travel` (s), `easing`, `returnSpeed`,
  `pull` (pt), `inhale` (pt), `gatherGlow`, `gatherDots`, `launchGap` (pt).
- **Edges** — `rimWidth`, `rimUnevenness`, `rimStrength`, `rimPulse`,
  `hairlineWidth`, `hairlineOpacity`, `hairlineWhite`, `hairlineLinger`,
  `hairlineFade`, `linger`, `rimFade`, `rimSoftness`, `rimEasing`,
  `cornerRadius`.
- **Wave** — `amplitude`, `lensWidth`, `aberration`, `swell`, `blur`,
  `blurAhead`, `blurBehind`, `lead`, `tail`, `strength`.
- **Dots** — `particleCount`, `particleSize`, `particleReach`,
  `particleFlight`, `particleGap`, `particleLife`, `particleSpread`.
- **Touch** — `orientation`; with a `DistortionWavePressure`,
  `pressureResponse` (0–1, 0 off), `pressureTiming`, `pressureDepth`
  (pull, colour ring, gathering dots) and `pressureStrength` (swell, bow,
  colour, chromatic aberration): how many times more the firmest press gets,
  and the lightest that many times less.
- **Colour** — `palette` (`DistortionWavePalette`: the colours along the
  front and round the edges, plus a fringe ahead and one behind; each
  built-in one has a light version, used on a light surface).

`appearance:` sets the surface the wave is drawn for (`.automatic`, `.light`,
`.dark`: see Light and dark). `scrub:` holds the wave at a progress 0–1 for
screenshots; `onFinish` is
called once it has left and the edges have cleared, or once it has collapsed
back. Reduce Motion turns it into a plain crossfade.

## Testing

The `.metal` shader is compiled by Xcode's build system; the timeline itself
is plain Swift and tested with `swift test`:

```bash
swift test
```

The demo app with the Send money (vertical), Horizontal and USDC sheet (center)
prototypes lives in the Waves project.
