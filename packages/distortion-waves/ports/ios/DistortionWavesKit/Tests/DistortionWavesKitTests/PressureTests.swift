import XCTest
@testable import DistortionWavesKit

final class PressureTests: XCTestCase {
    private let style = DistortionWaveStyle.vertical

    /// A press that came down at the run's start, with a contact `radius` and,
    /// if it has lifted, a `length`.
    private func timeline(radius: Double, length: Double?, force: Double = -1) -> PressTimeline {
        let log = PressLog()
        let id = log.begin(time: 100, radius: radius, force: force)
        if let length { _ = log.end(id, time: 100 + length) }
        return PressTimeline(
            run: 1, log: log, press: id, start: 100, calibration: PressCalibration(),
            anticipation: style.anticipation, response: 1, timing: style.pressureTiming
        )
    }

    /// Wall seconds until the front leaves the source.
    private func launch(_ t: PressTimeline) -> Double {
        var wall = 0.0
        while !t.time(atWall: wall).launched { wall += 0.001 }
        return wall
    }

    func testUsualPressPlaysAsTuned() {
        let usual = timeline(radius: PressCalibration.typicalRadius, length: PressCalibration.typicalLength)
        // Its first moments read lighter, as its length is not known yet.
        XCTAssertEqual(launch(usual), style.anticipation, accuracy: 0.05)
        XCTAssertEqual(usual.pressure(atTime: style.anticipation), 0.5, accuracy: 0.02)
    }

    func testLightTapIsQuickerAndSubtler() {
        let light = timeline(radius: 18, length: 0.05)
        XCTAssertLessThan(launch(light), style.anticipation * 0.7)
        XCTAssertLessThan(light.pressure(atTime: style.anticipation), 0.2)
        XCTAssertLessThan(style.pressed(0.1).amplitude, style.amplitude * 0.75)
    }

    func testFirmPressIsLongerAndStronger() {
        let firm = timeline(radius: 36.5, length: 0.3)
        XCTAssertGreaterThan(launch(firm), style.anticipation * 1.4)
        XCTAssertGreaterThan(firm.pressure(atTime: style.anticipation), 0.85)
        XCTAssertGreaterThan(style.pressed(0.9).amplitude, style.amplitude * 1.3)
    }

    func testHeldPressStopsAtTheLongestAnticipation() {
        let held = timeline(radius: 41.7, length: nil)
        XCTAssertLessThanOrEqual(launch(held), style.anticipation * style.pressureTiming + 0.01)
    }

    func testForceCountsMost() {
        let firm = timeline(radius: 0, length: PressCalibration.typicalLength, force: 0.6)
        XCTAssertGreaterThan(firm.pressure(atTime: style.anticipation), 0.7)
    }

    /// Once the front has left, the wave keeps its own pace and its pressure.
    func testAfterTheLaunchTheWavePlaysAtItsOwnPace() {
        let firm = timeline(radius: 36.5, length: 0.3)
        let at = launch(firm)
        let later = firm.time(atWall: at + 1)
        XCTAssertEqual(later.time, style.anticipation + 1, accuracy: 0.01)
        XCTAssertEqual(later.pressure, firm.pressure(atTime: style.anticipation + 1), accuracy: 0.001)
    }

    /// The wave's time only goes forward, however the press reads on the way.
    func testTimeNeverGoesBack() {
        let firm = timeline(radius: 31.3, length: 0.2)
        var last = -1.0
        for step in 0...600 {
            let now = firm.time(atWall: Double(step) / 400).time
            XCTAssertGreaterThanOrEqual(now, last)
            last = now
        }
    }

    func testCalibrationLearnsABigThumbIsUsual() {
        var calibration = PressCalibration()
        for _ in 0..<20 { calibration.learn(radius: 36.5, length: 0.11) }
        let big = PressScore.combine(radius: 36.5, force: -1, length: 0.11, calibration: calibration)
        XCTAssertEqual(big, 0.5, accuracy: 0.08)
    }

    func testNoResponseIsAsTuned() {
        var off = style
        off.pressureResponse = 0
        XCTAssertEqual(off.pressed(1).amplitude, style.amplitude)
    }
}
