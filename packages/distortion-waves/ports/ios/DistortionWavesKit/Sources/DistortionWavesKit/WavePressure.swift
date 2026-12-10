import Foundation
import QuartzCore
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

/// Feels how hard a view is pressed, for a wave to answer it: a firm press
/// gathers longer and deeper before the wave leaves and sends a stronger wave;
/// a light one gathers quickly and shallowly, and the wave is subtler.
///
/// Phones have not measured force since the iPhone XS, so the press is read
/// from what every touch screen does report:
///
/// - **Contact size.** A finger pressed harder flattens, and the screen sees
///   a bigger touch (`UITouch.majorRadius`). The biggest it gets counts.
/// - **Press length.** A firm press stays down longer than a light tap.
/// - **Force**, where the hardware has it (3D Touch, Apple Pencil): it then
///   counts most.
///
/// Each is weighed against the person's own usual press, learnt as they use
/// the app and remembered between launches: a big thumb is not a hard press,
/// and a usual press is 0.5, the style as tuned.
///
/// The wave's anticipation follows the press live. It starts as the finger
/// comes down, and runs slower the harder the press turns out to be: a quick
/// light tap has it over at once, a long firm press draws it out. The strength
/// is read at the launch and held for the rest of the wave.
///
/// ```swift
/// @State private var pressure = DistortionWavePressure()
///
/// DistortionWave(isRevealed: sent, source: button, pressure: pressure) { … }
/// Button("Send") { sent = true }
///     .distortionWavePressure(pressure)
/// ```
@MainActor
@Observable
public final class DistortionWavePressure {
    /// The last press that has ended, for a readout.
    public private(set) var lastPress: DistortionWavePress?

    @ObservationIgnored let log = PressLog()

    public init() {}

    /// Forgets what this person's usual press is like, here and between launches.
    public static func forgetUsualPress() {
        PressCalibration.store.reset()
    }

    // MARK: Fed by the sensor

    func began(time: Double, radius: Double, force: Double) -> Int {
        log.begin(time: time, radius: radius, force: force)
    }

    func moved(_ id: Int, time: Double, radius: Double, force: Double) {
        log.sample(id, time: time, radius: radius, force: force)
    }

    func ended(_ id: Int, time: Double, cancelled: Bool) {
        guard let record = log.end(id, time: time) else { return }
        let calibration = PressCalibration.store.current
        let value = PressScore.value(of: record, at: time, calibration: calibration)
        lastPress = DistortionWavePress(
            value: value,
            radius: record.peakRadius > 0 ? record.peakRadius : nil,
            length: time - record.down,
            force: record.peakForce >= 0 ? record.peakForce : nil
        )
        // A press that turned into a hold or a drag says nothing about a tap.
        if !cancelled { PressCalibration.store.learn(from: record, end: time) }
    }
}

/// One press, as a wave read it.
public struct DistortionWavePress: Equatable, Sendable {
    /// How hard it was, 0–1: 0.5 is this person's usual press.
    public var value: Double
    /// The biggest the touch got, pt; nil where the screen does not say.
    public var radius: Double?
    /// Seconds from the finger coming down to its lifting.
    public var length: Double
    /// The most force, 0–1; nil where the hardware does not measure it.
    public var force: Double?
}

public extension View {
    /// Feels presses on this view for `pressure`: give it the view that starts
    /// the wave, and the same `pressure` to the `DistortionWave`. It only
    /// watches: taps, buttons and gestures work as before.
    func distortionWavePressure(_ pressure: DistortionWavePressure) -> some View {
        #if canImport(UIKit)
        background(PressSensor(pressure: pressure).allowsHitTesting(false))
        #else
        self
        #endif
    }
}

// MARK: - The press, recorded

/// A press's samples. Times are seconds on the uptime clock (`CACurrentMediaTime`).
struct PressRecord: Sendable {
    struct Sample: Sendable {
        var time: Double
        /// Touch radius, pt; 0 where the screen does not say.
        var radius: Double
        /// Force, 0–1; -1 where the hardware does not measure it.
        var force: Double
    }

    var down: Double
    var end: Double?
    var samples: [Sample]
    /// Taken by a wave already.
    var used = false

    var peakRadius: Double { samples.map(\.radius).max() ?? 0 }
    var peakForce: Double { samples.map(\.force).max() ?? -1 }
}

/// The last few presses, read by the waves' frames off the main actor's
/// observation: a touch moving mid-wave must not re-render the view tree.
final class PressLog: @unchecked Sendable {
    private let lock = NSLock()
    private var records: [Int: PressRecord] = [:]
    private var next = 0

    func begin(time: Double, radius: Double, force: Double) -> Int {
        lock.withLock {
            next += 1
            records[next] = PressRecord(down: time, samples: [.init(time: time, radius: radius, force: force)])
            records = records.filter { $0.key > next - 4 }
            return next
        }
    }

    func sample(_ id: Int, time: Double, radius: Double, force: Double) {
        lock.withLock {
            guard records[id]?.end == nil else { return }
            records[id]?.samples.append(.init(time: time, radius: radius, force: force))
        }
    }

    func end(_ id: Int, time: Double) -> PressRecord? {
        lock.withLock {
            guard records[id]?.end == nil else { return nil }
            records[id]?.end = time
            return records[id]
        }
    }

    func record(_ id: Int) -> PressRecord? {
        lock.withLock { records[id] }
    }

    /// The press a wave starting at `time` answers, marked as taken: the one
    /// under way, or the latest to have ended within `window` seconds, if no
    /// wave has taken it yet.
    func take(at time: Double, window: Double) -> Int? {
        lock.withLock {
            guard let id = records.keys.max(), let record = records[id], !record.used,
                  record.down <= time + 0.1, (record.end ?? time) >= time - window else { return nil }
            records[id]?.used = true
            return id
        }
    }
}

// MARK: - This person's usual press

/// What a usual press is like for this person: the mean and spread of the
/// logarithms of the contact radius and the press length, learnt press by
/// press, and starting from a typical fingertip tap.
struct PressCalibration: Codable, Equatable, Sendable {
    /// A fingertip tap reports about 26pt (the screen steps by about 5pt).
    static let typicalRadius = 26.0
    static let typicalLength = 0.11

    var radiusMean = log(typicalRadius)
    var radiusSpread = 0.28
    var radiusPresses = 0
    var lengthMean = log(typicalLength)
    var lengthSpread = 0.55
    var lengthPresses = 0

    mutating func learn(radius: Double, length: Double) {
        guard length > 0.02, length < 0.8 else { return }
        Self.update(&lengthMean, &lengthSpread, &lengthPresses, log(length), spread: 0.3...0.8)
        if radius > 1 {
            Self.update(&radiusMean, &radiusSpread, &radiusPresses, log(radius), spread: 0.16...0.45)
        }
    }

    /// An exponentially weighted mean and spread: the first presses move it
    /// most, and it keeps following, slowly, after that.
    private static func update(_ mean: inout Double, _ spread: inout Double, _ count: inout Int, _ x: Double, spread range: ClosedRange<Double>) {
        count += 1
        let a = max(1 / Double(count + 2), 0.08)
        let d = x - mean
        mean += a * d
        let variance = (1 - a) * (spread * spread + a * d * d)
        spread = min(max(variance.squareRoot(), range.lowerBound), range.upperBound)
    }

    /// Shared by every wave in the app, and kept between launches.
    static let store = Store()

    final class Store: @unchecked Sendable {
        private let lock = NSLock()
        private static let key = "DistortionWavesKit.usualPress"
        private var value: PressCalibration

        init() {
            value = UserDefaults.standard.data(forKey: Self.key)
                .flatMap { try? JSONDecoder().decode(PressCalibration.self, from: $0) } ?? PressCalibration()
        }

        var current: PressCalibration { lock.withLock { value } }

        func learn(from record: PressRecord, end: Double) {
            let saved = lock.withLock { () -> PressCalibration in
                value.learn(radius: record.peakRadius, length: end - record.down)
                return value
            }
            if let data = try? JSONEncoder().encode(saved) {
                UserDefaults.standard.set(data, forKey: Self.key)
            }
        }

        func reset() {
            lock.withLock { value = PressCalibration() }
            UserDefaults.standard.removeObject(forKey: Self.key)
        }
    }
}

// MARK: - How hard

enum PressScore {
    /// Shorter presses never count as shorter than a frame.
    static let shortest = 0.016

    /// A distance from the usual press, in spreads, as 0–1 with 0.5 usual.
    static func squash(_ z: Double) -> Double {
        0.5 + 0.5 * tanh(0.9 * z)
    }

    /// How hard the press was by `time`, from what had been seen of it then:
    /// before it ends, its length so far.
    static func value(of record: PressRecord, at time: Double, calibration: PressCalibration) -> Double {
        var radius = 0.0
        var force = -1.0
        for sample in record.samples where sample.time <= max(time, record.down) {
            radius = max(radius, sample.radius)
            force = max(force, sample.force)
        }
        let length = min(time, record.end ?? time) - record.down
        return combine(radius: radius, force: force, length: length, calibration: calibration)
    }

    static func combine(radius: Double, force: Double, length: Double, calibration c: PressCalibration) -> Double {
        let long = squash((log(max(length, shortest)) - c.lengthMean) / c.lengthSpread)
        let big: Double? = radius > 1 ? squash((log(radius) - c.radiusMean) / c.radiusSpread) : nil
        // A light touch is about a tenth of the most force, a firm one half.
        let firm: Double? = force >= 0 ? 1 - exp(-4 * force) : nil
        switch (firm, big) {
        case let (firm?, big?): return 0.45 * firm + 0.35 * big + 0.2 * long
        case let (firm?, nil): return 0.65 * firm + 0.35 * long
        case let (nil, big?): return 0.6 * big + 0.4 * long
        case (nil, nil): return long
        }
    }
}

// MARK: - The anticipation, following the press

/// How a wave's anticipation follows its press. The wave's timeline stays as
/// tuned — everything is still a function of its time — but the anticipation
/// plays slower the harder the press reads so far, and quicker the lighter:
/// a press that turns out firm draws it out, and a light tap is over at once.
/// From the launch on, the wave plays at its own pace, with the strength the
/// press had then.
///
/// Worked out from the run's start each time it is asked, with only what had
/// been seen of the press at each moment, so a frame never changes what an
/// earlier one showed.
struct PressTimeline: Sendable, Hashable {
    let run: Int
    let log: PressLog
    let press: Int
    /// When the run started, on the uptime clock.
    let start: Double
    let calibration: PressCalibration
    /// The style's anticipation: the wave's own clock spends this long on it.
    let anticipation: Double
    let response: Double
    /// How much longer the firmest press draws the anticipation out.
    let timing: Double

    /// Integration step, s.
    private static let step = 1.0 / 240
    /// How quickly the read pressure follows the press, s: the screen's radius
    /// comes in steps, and the pull must not jump with them.
    private static let smoothing = 0.06

    static func == (a: Self, b: Self) -> Bool { a.run == b.run }
    func hash(into hasher: inout Hasher) { hasher.combine(run) }

    /// The anticipation's pace at pressure `p`: 1 as tuned, less when firm.
    func pace(_ p: Double) -> Double {
        let x = min(max((p - 0.5) * 2, -1), 1) * response
        return pow(max(timing, 1), -x)
    }

    /// The wave's own time, and the pressure it shows, `wall` seconds into the run.
    func time(atWall wall: Double) -> (time: Double, pressure: Double, launched: Bool) {
        let walked = walk(wall: wall, time: .infinity)
        if walked.time >= anticipation {
            return (anticipation + max(wall - walked.wall, 0), walked.pressure, true)
        }
        return (walked.time, walked.pressure, false)
    }

    /// The pressure the wave shows at its own `time`: live through the
    /// anticipation, held from the launch on.
    func pressure(atTime time: Double) -> Double {
        walk(wall: .infinity, time: min(time, anticipation)).pressure
    }

    private func walk(wall: Double, time limit: Double) -> (time: Double, wall: Double, pressure: Double) {
        guard let record = log.record(press) else { return (min(limit, anticipation), 0, 0.5) }
        var reader = PressReader(record: record, calibration: calibration, offset: start)
        var smoothed = reader.value(at: 0)
        guard anticipation > 0.001 else { return (anticipation, 0, smoothed) }
        let keep = exp(-Self.step / Self.smoothing)
        var time = 0.0
        var s = 0.0
        while time < limit, s < wall {
            let h = min(Self.step, wall - s)
            let p = reader.value(at: s)
            smoothed = p + (smoothed - p) * (h == Self.step ? keep : exp(-h / Self.smoothing))
            let rate = pace(smoothed)
            let next = time + h * rate
            if next >= anticipation || next >= limit {
                let to = min(anticipation, limit)
                return (to, s + (to - time) / rate, smoothed)
            }
            time = next
            s += h
        }
        return (time, s, smoothed)
    }
}

/// Reads a press forward in time, one step after another, keeping the peaks
/// seen so far.
private struct PressReader {
    let record: PressRecord
    let calibration: PressCalibration
    /// The run's start: `at` times are from it.
    let offset: Double
    private var index = 0
    private var radius = 0.0
    private var force = -1.0

    init(record: PressRecord, calibration: PressCalibration, offset: Double) {
        self.record = record
        self.calibration = calibration
        self.offset = offset
    }

    mutating func value(at s: Double) -> Double {
        let time = offset + s
        let upTo = max(time, record.down)
        while index < record.samples.count, record.samples[index].time <= upTo {
            radius = max(radius, record.samples[index].radius)
            force = max(force, record.samples[index].force)
            index += 1
        }
        let length = min(time, record.end ?? time) - record.down
        return PressScore.combine(radius: radius, force: force, length: length, calibration: calibration)
    }
}

/// Plays a run on its press's timeline, and says when the front leaves.
struct PressAnimation: CustomAnimation {
    let timeline: PressTimeline
    /// The style's whole duration, on the wave's own clock.
    let total: Double
    let launch: LaunchSignal

    func animate<V: VectorArithmetic>(value: V, time: TimeInterval, context: inout AnimationContext<V>) -> V? {
        let now = timeline.time(atWall: time)
        if now.launched { launch.fire(now.pressure) }
        guard now.time < total else { return nil }
        return value.scaled(by: now.time / total)
    }

    static func == (a: Self, b: Self) -> Bool { a.timeline == b.timeline }
    func hash(into hasher: inout Hasher) { hasher.combine(timeline) }
}

/// Calls `onLaunch` once for a run, on the main actor, unless the run has
/// been turned round first.
final class LaunchSignal: @unchecked Sendable {
    private let lock = NSLock()
    private var done = false
    private let action: (@MainActor (Double) -> Void)?

    init(_ action: (@MainActor (Double) -> Void)?) {
        self.action = action
    }

    func fire(_ pressure: Double) {
        let first = lock.withLock { () -> Bool in
            defer { done = true }
            return !done
        }
        guard first, let action else { return }
        DispatchQueue.main.async { MainActor.assumeIsolated { action(pressure) } }
    }

    func cancel() {
        lock.withLock { done = true }
    }
}

// MARK: - The sensor

#if canImport(UIKit)
/// A view behind the pressed one, with a recogniser on the window that only
/// watches: it never recognises, cancels or delays a touch.
private struct PressSensor: UIViewRepresentable {
    let pressure: DistortionWavePressure

    func makeUIView(context: Context) -> SensorView {
        SensorView(pressure: pressure)
    }

    func updateUIView(_ view: SensorView, context: Context) {
        view.pressure = pressure
    }
}

private final class SensorView: UIView {
    var pressure: DistortionWavePressure
    private let recognizer = PressRecognizer()

    init(pressure: DistortionWavePressure) {
        self.pressure = pressure
        super.init(frame: .zero)
        isUserInteractionEnabled = false
        backgroundColor = .clear
        recognizer.anchor = self
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        recognizer.view?.removeGestureRecognizer(recognizer)
        // On the window, as the touch reaches the button's own gestures and
        // SwiftUI's: a view of its own over the button would take the touch.
        window?.addGestureRecognizer(recognizer)
    }
}

private final class PressRecognizer: UIGestureRecognizer, UIGestureRecognizerDelegate {
    weak var anchor: SensorView?
    private var tracked: UITouch?
    private var press: Int?

    init() {
        super.init(target: nil, action: nil)
        cancelsTouchesInView = false
        delaysTouchesBegan = false
        delaysTouchesEnded = false
        delegate = self
    }

    private static func reading(_ touch: UITouch) -> (radius: Double, force: Double) {
        let radius = Double(touch.majorRadius)
        let most = Double(touch.maximumPossibleForce)
        return (radius > 1 ? radius : 0, most > 0 ? min(Double(touch.force) / most, 1) : -1)
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        guard tracked == nil, let anchor, anchor.window != nil else { return }
        for touch in touches where anchor.bounds.contains(touch.location(in: anchor)) {
            let read = Self.reading(touch)
            tracked = touch
            press = MainActor.assumeIsolated {
                anchor.pressure.began(time: touch.timestamp, radius: read.radius, force: read.force)
            }
            break
        }
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        guard let tracked, touches.contains(tracked), let press, let anchor else { return }
        let read = Self.reading(tracked)
        MainActor.assumeIsolated {
            anchor.pressure.moved(press, time: tracked.timestamp, radius: read.radius, force: read.force)
        }
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        finish(touches, event: event, cancelled: false)
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        finish(touches, event: event, cancelled: true)
    }

    private func finish(_ touches: Set<UITouch>, event: UIEvent, cancelled: Bool) {
        if let tracked, touches.contains(tracked), let press, let anchor {
            // A press that wandered off the view is a drag, not a press.
            let off = !anchor.bounds.insetBy(dx: -24, dy: -24).contains(tracked.location(in: anchor))
            MainActor.assumeIsolated {
                anchor.pressure.ended(press, time: tracked.timestamp, cancelled: cancelled || off)
            }
            self.tracked = nil
            self.press = nil
        }
        let all = event.allTouches ?? []
        if all.allSatisfy({ $0.phase == .ended || $0.phase == .cancelled }) {
            state = .failed
        }
    }

    override func reset() {
        super.reset()
        // Reset with the press still open — the system took the touch: close
        // it, or a later wave would read it as held all along.
        if let press, let anchor {
            MainActor.assumeIsolated {
                anchor.pressure.ended(press, time: CACurrentMediaTime(), cancelled: true)
            }
        }
        tracked = nil
        press = nil
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
        true
    }
}
#endif
