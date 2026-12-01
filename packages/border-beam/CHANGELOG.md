# Changelog

## 1.6.0

### Added
- `done`: the work is done. The dither's light fades out (back to `false`, it returns); the glow turns off as with `active={false}`.
- `success`: with the dither look, a plugin that plays the done moment instead (Libraries Pro's `beamSuccess`: the beam sheds its pixels as it moves, or a ring of dust flies off the edge). Types `BorderBeamSuccess` and `BorderBeamSuccessController`.

### Changed
- Retuned dithers: `sm` a thinner comet on a track, no magnet; `md` a brighter edge, its frustrated look thinner, slower and fewer colour levels, confused as calm; `pulse-outside` dust drifts out from the centre with a quiet wave running through it now and then.
- Moods ease over about a second and a half, and the edge's width, size and track now glide between them instead of switching half-way (the dust trail no longer resets).

### Fixed
- The dither now covers the host's border box, so on an element with a border it no longer sits 1px inside.

## 1.5.0

### Added
- `look="dither"`: the beam drawn as small square pixels on a canvas, in each type's own tuned dither (`sm` the comet, `md` lenses along the edge, `line` the sweep, the pulses an exhale with drifting dust), with dust trails and a pointer magnet. Loaded on first use, so the glow look does not grow.
- `mood`: with the dither look, the beam answers to a mood (`'calm'`, `'confused'`, `'frustrated'`) or a Mood recognition reading as is, easing between a calm, a calmer and less dense, and a calmer, sparser and muted look.
- `ditherPresets` export: each type's dither looks.

## 1.1.0

### Changed
- Retuned the `pulse-outside` and `pulse-inner` presets to match the latest prototype values (opacities, brightness/saturation, glow/bloom blur, drift, and glow sizing).
- `pulse-outside` no longer paints its own idle hairline (`hairlineOpacity` defaults to `0`). The colored stroke now rides directly on the wrapped element's own 1px border instead of doubling it, matching the prototype's single-hairline look.

### Fixed
- `pulse-inner` bloom alignment: the bloom ring used a 2px padding while the stroke used 1px, so the bloom sat 1px further inward than the stroke. Both now share the same 1px edge ring.

### Performance
- The pulse breathing motion is driven from a single shared, ~30fps `requestAnimationFrame` loop (`pulseDriver.ts`) instead of per-instance CSS `@property` keyframes. This reduces repaint frequency, works without `@property` support, and pauses automatically when the instance is inactive, offscreen, or the user prefers reduced motion.

## 1.0.1

- Initial published release with `sm`, `md`, `line`, `pulse-inner`, and `pulse-outside` types.
