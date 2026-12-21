import SwiftUI
import QuartzCore

/// A colourful distortion wave that opens from a source view — the button,
/// edge or avatar that started it — and carries one screen into another.
///
/// Everything falls toward the source for a moment, tiny sparks with it. Then the
/// front leaves the source and travels outward as one soft swell, carrying the
/// sparks and the palette, with a progressive blur peaking on it. The colour
/// stays on the view's edges after the middle has cleared.
///
/// ```swift
/// DistortionWave(isRevealed: sent, source: buttonFrame, style: .vertical) {
///     ReviewScreen()
/// } revealed: {
///     ReceiptScreen()
/// }
/// ```
///
/// The style's `type` sets the way it travels: `.vertical` up from a button at
/// the bottom, `.horizontal` right from a tall source at the left, `.center` out
/// from an avatar as a ring. Set `cornerRadius` to the corners of the view it
/// fills, for the colour on the edges to follow them.
///
/// `source` is in the transition's own coordinate space. Give both content
/// views an opaque background, and keep them free of UIKit-backed views and
/// materials, which SwiftUI cannot pass through a shader.
///
/// Give it a `DistortionWavePressure`, felt on the view that starts it, for
/// the wave to answer how hard that was pressed: see `DistortionWavePressure`.
///
/// It is drawn for the surface it runs on, light or dark as the colour scheme
/// is unless `appearance` says otherwise: see `DistortionWaveAppearance`.
public struct DistortionWave<Content: View, Revealed: View>: View {
    private let isRevealed: Bool
    private let source: CGRect
    private let focus: CGPoint?
    private let pressure: DistortionWavePressure?
    private let style: DistortionWaveStyle
    private let appearance: DistortionWaveAppearance
    private let scrub: Double?
    private let onLaunch: ((_ pressure: Double) -> Void)?
    private let onFinish: (() -> Void)?
    private let content: Content
    private let revealed: Revealed

    @State private var progress: Double
    @State private var run = 0
    @State private var warming = true
    /// The touch the current wave leans with. Taken only when a wave starts from
    /// rest: changing it mid-wave would make everything on screen jump.
    @State private var heldFocus: CGPoint?
    /// The press the current wave follows, if it was sent from rest by one.
    @State private var heldPress: PressTimeline?
    /// Whether the current wave is drawn for a light surface. Taken only when a
    /// wave starts from rest, like the touch: a colour scheme changing mid-wave
    /// would make its colour jump.
    @State private var heldLight = false
    @State private var launch: LaunchSignal?
    @State private var atRest = true
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.colorScheme) private var colorScheme

    /// - Parameters:
    ///   - isRevealed: flip it to send the wave out, flip it back to collapse it.
    ///   - source: the frame the wave opens from.
    ///   - focus: where the source was touched, in the transition's coordinate
    ///     space; the wave leans with it as much as the style's `orientation` says.
    ///   - pressure: feels how hard the source was pressed (attach it to the
    ///     source with `distortionWavePressure(_:)`). A wave sent from rest
    ///     follows the press under way, or the last one, if it ended within 5 s
    ///     and no wave has followed it yet: firmer gathers longer and deeper
    ///     and sends a stronger wave, lighter is quicker and subtler, as the
    ///     style's `pressure…` values say.
    ///   - appearance: the surface the wave is drawn on. `.automatic` follows
    ///     the environment's colour scheme, read each time a wave leaves from
    ///     rest; on a light surface the wave plays `style.light()`, with the
    ///     hairline and the dots near-black.
    ///   - scrub: holds the wave at this progress, 0–1, instead of animating it.
    ///   - onLaunch: called as the front leaves the source, for a wave sent from
    ///     rest, with how hard its press was, 0–1 (0.5 without one). With a
    ///     press the moment moves with it: time what follows the launch from here.
    ///   - onFinish: called when the wave has left and the screen's edges have
    ///     cleared, or when it has collapsed back. Not called for a run that was
    ///     interrupted by flipping `isRevealed` again.
    public init(
        isRevealed: Bool,
        source: CGRect,
        focus: CGPoint? = nil,
        pressure: DistortionWavePressure? = nil,
        style: DistortionWaveStyle = .vertical,
        appearance: DistortionWaveAppearance = .automatic,
        scrub: Double? = nil,
        onLaunch: ((_ pressure: Double) -> Void)? = nil,
        onFinish: (() -> Void)? = nil,
        @ViewBuilder content: () -> Content,
        @ViewBuilder revealed: () -> Revealed
    ) {
        self.isRevealed = isRevealed
        self.source = source
        self.focus = focus
        self.pressure = pressure
        self.style = style
        self.appearance = appearance
        self.scrub = scrub
        self.onLaunch = onLaunch
        self.onFinish = onFinish
        self.content = content()
        self.revealed = revealed()
        _progress = State(initialValue: isRevealed ? 1 : 0)
    }

    public var body: some View {
        WaveStage(
            progress: scrub ?? progress,
            source: source,
            focus: scrub == nil ? heldFocus : focus,
            press: scrub == nil ? heldPress : nil,
            style: style,
            light: scrub == nil && !atRest ? heldLight : lightNow,
            plain: reduceMotion,
            content: content,
            revealed: revealed
        )
        .background {
            if warming {
                warmUp
            }
        }
        .onChange(of: isRevealed) { _, nowRevealed in
            send(revealing: nowRevealed)
        }
    }

    /// Whether the wave is for a light surface now.
    private var lightNow: Bool {
        appearance.isLight(in: colorScheme)
    }

    private func send(revealing nowRevealed: Bool) {
        let fromRest = atRest
        if fromRest {
            heldFocus = focus
            heldLight = lightNow
        }
        atRest = false
        run += 1
        let thisRun = run
        launch?.cancel()
        launch = nil

        // Any press since the last wave is this one's, going either way, so a
        // later wave never answers a stale one.
        let now = CACurrentMediaTime()
        let press = pressure?.log.take(at: now, window: 5)
        let sending = nowRevealed && fromRest
        var timeline: PressTimeline?
        if sending, let pressure, let press, !reduceMotion, style.pressureResponse > 0 {
            timeline = PressTimeline(
                run: thisRun, log: pressure.log, press: press, start: now,
                calibration: PressCalibration.store.current,
                anticipation: style.anticipation,
                response: min(style.pressureResponse, 1),
                timing: style.pressureTiming
            )
        }
        // A wave turned round keeps its press, to collapse the way it opened.
        if sending { heldPress = timeline }
        let signal = LaunchSignal(sending ? onLaunch.map { action in { @MainActor pressure in action(pressure) } } : nil)
        launch = signal

        let curve: Animation
        if let timeline {
            curve = Animation(PressAnimation(timeline: timeline, total: style.duration, launch: signal))
        } else {
            curve = animation(revealing: nowRevealed)
        }
        withAnimation(curve, completionCriteria: .logicallyComplete) {
            progress = nowRevealed ? 1 : 0
        } completion: {
            if run == thisRun {
                atRest = true
                onFinish?()
            }
        }
        if sending, timeline == nil, onLaunch != nil {
            let wait = reduceMotion ? 0 : style.anticipation
            Task { @MainActor in
                try? await Task.sleep(for: .seconds(wait))
                signal.fire(0.5)
            }
        }
    }

    private func animation(revealing: Bool) -> Animation {
        if reduceMotion { return .linear(duration: 0.3) }
        if revealing { return .linear(duration: style.duration) }
        // On the wave's easing too, which is quick through the end of its life,
        // where little is on screen: the collapse answers the tap at once.
        let easing = style.easing
        return .timingCurve(easing.x1, easing.y1, easing.x2, easing.y2, duration: style.duration / style.returnSpeed)
    }

    /// The first draw of a wave compiles its shaders and rasterises text no one
    /// has seen yet — a third of a second, which would otherwise land on the
    /// first frames of the first wave. So it is drawn once, out of sight, behind
    /// the real stage, as the view appears.
    private var warmUp: some View {
        WaveStage(
            progress: (style.anticipation + 0.2) / style.duration,
            source: source,
            focus: nil,
            style: style,
            light: lightNow,
            plain: false,
            content: content,
            revealed: revealed
        )
        .opacity(0.01)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .task {
            try? await Task.sleep(for: .milliseconds(150))
            warming = false
        }
    }
}

/// The transition at one progress. Animating `progress` re-renders it every
/// frame, and everything on screen is derived from that one number — and, for
/// a wave following a press, from what had been seen of the press by then.
private struct WaveStage<Content: View, Revealed: View>: View, Animatable {
    var progress: Double
    let source: CGRect
    let focus: CGPoint?
    var press: PressTimeline? = nil
    let style: DistortionWaveStyle
    /// Drawn for a light surface.
    let light: Bool
    let plain: Bool
    let content: Content
    let revealed: Revealed

    var animatableData: Double {
        get { progress }
        set { progress = newValue }
    }

    var body: some View {
        let pressed = press.map { style.pressed($0.pressure(atTime: progress * style.duration)) } ?? style
        // The light look goes over everything else, the press included, so a
        // press plays in the same proportions on either surface.
        let shown = light ? pressed.light() : pressed
        WaveFrame(progress: progress, source: source, focus: focus, style: shown, light: light, plain: plain, content: content, revealed: revealed)
    }
}

private struct WaveFrame<Content: View, Revealed: View>: View {
    let progress: Double
    let source: CGRect
    let focus: CGPoint?
    let style: DistortionWaveStyle
    let light: Bool
    let plain: Bool
    let content: Content
    let revealed: Revealed

    /// The blur radius of the first blurred copy; the second has the full radius.
    private static var nearBlur: Double { 7 }

    var body: some View {
        GeometryReader { geo in
            let front = WaveFront(progress: progress, source: source, size: geo.size, style: style, focus: focus)
            let field = front.packed
            let live = progress > 0 && progress < 1 && !plain
            let acting = live && front.energy > 0
            ZStack {
                side(revealed, side: -1, field: field, lens: acting, blurred: acting)
                    .opacity(plain ? progress : (front.launched ? 1 : 0))
                    .allowsHitTesting(progress >= 1)
                // Once the front has crossed, nothing of this side shows: no lens
                // for it either, a whole-screen pass saved for the rest of the wave.
                side(content, side: 1, field: field, lens: (acting || (live && front.gravity > 0)) && !front.hasCleared, blurred: acting && !front.hasCleared)
                    .opacity(plain ? 1 - progress : (front.hasCleared ? 0 : 1))
                    .allowsHitTesting(progress <= 0)
                band(field: field, lumps: WaveRim.lumps(time: front.time, size: geo.size, cornerRadius: style.cornerRadius, pulse: style.rimPulse), on: live)
                // Stays mounted, like the blurred copies: building it on the wave's
                // first frame would cost a stall.
                WaveParticles(front: front, source: source, style: style, light: light, on: live)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
    }

    /// One side of the transition: sharp, with its blurred copies over it, all
    /// through the swell as one layer. The copies stay mounted while hidden, as
    /// building them on the first frame of the wave costs a visible stall.
    private func side<Side: View>(_ view: Side, side: Float, field: [Float], lens: Bool, blurred: Bool) -> some View {
        ZStack {
            view
            copy(of: view, radius: Self.nearBlur, from: 0, to: Self.nearBlur, field: field, on: blurred)
            copy(of: view, radius: style.blur, from: Self.nearBlur, to: style.blur, field: field, on: blurred)
        }
        // One image: without the group each item goes through the shader alone,
        // and the channels of a half-transparent copy part into coloured bands.
        .compositingGroup()
        .layerEffect(
            ShaderLibrary.bundle(.module).waveLens(
                .floatArray(field),
                .float(style.amplitude),
                .float(style.lensWidth),
                .float(style.aberration),
                .float(side)
            ),
            maxSampleOffset: .zero,
            isEnabled: lens
        )
    }

    private func copy<Side: View>(of view: Side, radius: Double, from: Double, to: Double, field: [Float], on: Bool) -> some View {
        // Flattened first: without the group SwiftUI blurs each text and shape
        // on its own instead of the screen as one image.
        // No radius while hidden: a hidden copy then costs nothing, rather than a
        // whole-screen blur every frame of the wave's quieter parts.
        view
            .compositingGroup()
            .blur(radius: on ? radius : 0)
            .colorEffect(
                ShaderLibrary.bundle(.module).waveBlurMask(
                    .floatArray(field),
                    .float(style.blur),
                    .float(style.blurAhead),
                    .float(style.blurBehind),
                    .float(from),
                    .float(to)
                ),
                isEnabled: on
            )
            .opacity(on ? 1 : 0)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }

    private func band(field: [Float], lumps: [Float], on: Bool) -> some View {
        Rectangle()
            .fill(Color.white)
            .colorEffect(
                ShaderLibrary.bundle(.module).waveBand(
                    .floatArray(field),
                    .floatArray(style.bandPalette),
                    .float(style.lead),
                    .float(style.tail),
                    .float(style.strength),
                    .float(style.rimWidth),
                    .float(style.rimSoftness),
                    .float(style.cornerRadius),
                    .float(style.rimUnevenness),
                    .float(style.rimPulse),
                    .float(style.hairlineWidth),
                    .float(style.hairlineOpacity),
                    .float(style.hairlineWhite),
                    .floatArray(lumps),
                    .float(light ? 1 : 0)
                ),
                isEnabled: on
            )
            .opacity(on ? 1 : 0)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

/// The surface a distortion wave is drawn on.
///
/// The styles are tuned for a dark one. On a light surface the wave plays its
/// style's `light()` version: the colour 40% fainter, the lens's blur lighter,
/// the palettes deeper and mono without its hairline; the hairline and the dots
/// are near-black instead of white, and there is no near-white core behind the
/// front, which on white reads as a milky ring.
public enum DistortionWaveAppearance: String, CaseIterable, Sendable {
    /// Light or dark as the environment's colour scheme is, read each time a
    /// wave leaves from rest. A view that stays dark in light mode, or light in
    /// dark mode, wants `.dark` or `.light` instead.
    case automatic
    /// Drawn for a light surface.
    case light
    /// Drawn for a dark surface: the style as tuned.
    case dark

    /// Whether the wave is drawn for a light surface in `colorScheme`.
    func isLight(in colorScheme: ColorScheme) -> Bool {
        switch self {
        case .automatic: return colorScheme == .light
        case .light: return true
        case .dark: return false
        }
    }
}
