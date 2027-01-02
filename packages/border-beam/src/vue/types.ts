import type {
  BorderBeamColorVariant,
  BorderBeamLook,
  BorderBeamMood,
  BorderBeamSize,
  BorderBeamSuccess,
  BorderBeamTheme,
} from '../types';

/**
 * Props for the Vue `BorderBeam`.
 *
 * Mirrors `BorderBeamProps` minus the React-only members: `children` is the
 * default slot, and the HTML attributes (`class`, `style`, `id`, event
 * listeners) fall through to the wrapper element. `className` stays as a prop
 * so both codebases read the same.
 */
export interface BorderBeamProps {
  /** Size/type preset. @default 'md' */
  size?: BorderBeamSize;
  /** How the beam is drawn: 'glow' (CSS gradients) or 'dither' (canvas pixels). @default 'glow' */
  look?: BorderBeamLook;
  /** With `look="dither"`, the mood the beam answers to. */
  mood?: BorderBeamMood;
  /** Done: the work the beam stands for has finished and its light goes out. @default false */
  done?: boolean;
  /** With `look="dither"`: the success moment `done` plays. */
  success?: BorderBeamSuccess | null;
  /** Color variant for the beam effect. @default 'colorful' */
  colorVariant?: BorderBeamColorVariant;
  /** Theme mode — adapts beam/glow colors for dark or light backgrounds. @default 'dark' */
  theme?: BorderBeamTheme;
  /** Disable the hue-shift animation for static colors. @default false */
  staticColors?: boolean;
  /** Rotation/travel duration in seconds. */
  duration?: number;
  /** Whether the animation is active. @default true */
  active?: boolean;
  /** Custom border radius in px; auto-detected from the first child when omitted. */
  borderRadius?: number;
  /** Brightness multiplier for the glow effect. */
  brightness?: number;
  /** Saturation multiplier for the glow effect. */
  saturation?: number;
  /** Multiplies the blur radius of every glow layer. @default 1 */
  glowSize?: number;
  /** Hue rotation range in degrees for the hue-shift animation. @default 30 */
  hueRange?: number;
  /** Overall strength/opacity of the effect (0-1). @default 1 */
  strength?: number;
  /** Additional class name for the container. */
  className?: string;
  /** Extra CSS appended after the beam's own generated stylesheet. Write
   *  `{id}` where the instance id belongs. */
  css?: string;
  /** Callback when the fade-in animation completes. */
  onActivate?: () => void;
  /** Callback when the fade-out animation completes. */
  onDeactivate?: () => void;
  /** Callback for every animationend on the wrapper. */
  onAnimationEnd?: (event: AnimationEvent) => void;
}
