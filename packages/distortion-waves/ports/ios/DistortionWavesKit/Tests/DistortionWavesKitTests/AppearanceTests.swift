import SwiftUI
import XCTest
@testable import DistortionWavesKit

/// The light look, as the web package's `lightStyle` and `LIGHT_PALETTES`.
final class AppearanceTests: XCTestCase {
    func testLightStyleIsFainterWithLessBlur() {
        for style in [DistortionWaveStyle.vertical, .horizontal, .center] {
            let light = style.light()
            // The colour 40% fainter.
            XCTAssertEqual(light.strength, style.strength * 0.6, accuracy: 1e-12)
            XCTAssertEqual(light.rimStrength, style.rimStrength * 0.6, accuracy: 1e-12)
            XCTAssertEqual(light.hairlineOpacity, style.hairlineOpacity * 0.6, accuracy: 1e-12)
            XCTAssertEqual(light.gatherGlow, style.gatherGlow * 0.6, accuracy: 1e-12)
            // The lens's blur about a third, its trail half as long.
            XCTAssertEqual(light.blur, style.blur * 0.35, accuracy: 1e-12)
            XCTAssertEqual(light.blurBehind, style.blurBehind * 0.5, accuracy: 1e-12)
            // Nothing else.
            XCTAssertEqual(light.blurAhead, style.blurAhead)
            XCTAssertEqual(light.amplitude, style.amplitude)
            XCTAssertEqual(light.aberration, style.aberration)
            XCTAssertEqual(light.hairlineWhite, style.hairlineWhite)
            XCTAssertEqual(light.duration, style.duration)
        }
    }

    func testLightStyleSwapsThePalette() {
        XCTAssertEqual(DistortionWaveStyle.vertical.light().palette, .lightColorful)
        XCTAssertEqual(DistortionWaveStyle.center.light().palette, .lightGreen)
    }

    func testMonoHasNoHairlineOnLight() {
        for palette in [DistortionWavePalette.mono, .lightMono] {
            var style = DistortionWaveStyle.vertical
            style.palette = palette
            XCTAssertEqual(style.light().hairlineOpacity, 0)
            XCTAssertEqual(style.light().palette, .lightMono)
        }
        // Other palettes keep theirs.
        var ocean = DistortionWaveStyle.vertical
        ocean.palette = .ocean
        XCTAssertGreaterThan(ocean.light().hairlineOpacity, 0)
    }

    func testBuiltInPalettesHaveLightVersions() {
        XCTAssertEqual(DistortionWavePalette.colorful.light(), .lightColorful)
        XCTAssertEqual(DistortionWavePalette.green.light(), .lightGreen)
        XCTAssertEqual(DistortionWavePalette.ocean.light(), .lightOcean)
        XCTAssertEqual(DistortionWavePalette.sunset.light(), .lightSunset)
        XCTAssertEqual(DistortionWavePalette.mono.light(), .lightMono)
        // A light palette is already light.
        XCTAssertEqual(DistortionWavePalette.lightOcean.light(), .lightOcean)
        // Spot checks against the web package's LIGHT_PALETTES.
        XCTAssertEqual(DistortionWavePalette.lightColorful.colors[0], DistortionWaveColor(255, 186, 0))
        XCTAssertEqual(DistortionWavePalette.lightColorful.ahead, DistortionWaveColor(235, 90, 150))
        XCTAssertEqual(DistortionWavePalette.lightMono.behind, DistortionWaveColor(100, 104, 112))
        XCTAssertEqual(DistortionWavePalette.lightSunset.colors[6], DistortionWaveColor(235, 100, 60))
    }

    func testSingleColourHasNoPaleTintOnLight() {
        let c = DistortionWaveColor(hex: 0x35BA00)
        let light = DistortionWavePalette.single(c).light()
        XCTAssertEqual(light, .lightSingle(c))
        XCTAssertEqual(light.colors.count, 4)
        XCTAssertEqual(light.colors[0], c)
        XCTAssertEqual(light.colors[1].r, c.r + (255 - c.r) * 0.1, accuracy: 1e-9)
        XCTAssertEqual(light.colors[3].g, c.g * 0.85, accuracy: 1e-9)
        XCTAssertEqual(light.ahead, c)
        XCTAssertEqual(light.behind.g, c.g * 0.7, accuracy: 1e-9)
    }

    func testCustomPaletteStaysAsGiven() {
        let custom = DistortionWavePalette(
            colors: [DistortionWaveColor(10, 20, 30), DistortionWaveColor(40, 50, 60)],
            ahead: DistortionWaveColor(70, 80, 90),
            behind: DistortionWaveColor(1, 2, 3)
        )
        XCTAssertEqual(custom.light(), custom)
        var style = DistortionWaveStyle.vertical
        style.palette = custom
        XCTAssertEqual(style.light().palette, custom)
    }

    func testAppearanceFollowsTheColourScheme() {
        XCTAssertTrue(DistortionWaveAppearance.automatic.isLight(in: .light))
        XCTAssertFalse(DistortionWaveAppearance.automatic.isLight(in: .dark))
        XCTAssertTrue(DistortionWaveAppearance.light.isLight(in: .dark))
        XCTAssertFalse(DistortionWaveAppearance.dark.isLight(in: .light))
    }
}
