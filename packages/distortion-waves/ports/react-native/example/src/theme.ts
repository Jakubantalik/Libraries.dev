/* The designs' colours and type, as the SwiftUI demo (Waves/Demo) has them. */

export const Ink = {
  page: "#0D0D0D",
  faint: "#8F8F8F",
  soft: "#D0D0D0",
  /** The table's fill: #303030 at 50%. */
  card: "rgba(48,48,48,0.5)",
  hairline: "rgba(235,235,235,0.1)",
  divider: "rgba(235,235,235,0.1)",
  button: "#F8F8F8",
  success: "#35BA00",
  sheet: "#161616",
};

/** Inter, by weight, as loaded with expo-font. */
export const Inter = {
  regular: "Inter-Regular",
  medium: "Inter-Medium",
  semibold: "Inter-SemiBold",
  bold: "Inter-Bold",
};

export const FONT_FILES = {
  "Inter-Regular": require("../assets/fonts/Inter-Regular.ttf"),
  "Inter-Medium": require("../assets/fonts/Inter-Medium.ttf"),
  "Inter-SemiBold": require("../assets/fonts/Inter-SemiBold.ttf"),
  "Inter-Bold": require("../assets/fonts/Inter-Bold.ttf"),
};

/** The demo's timing, as its Tune panel defaults. */
export const Tune = {
  /** Seconds the text morph starts ahead of the avatar's. */
  textLead: 0.2,
  /** Seconds the success state holds, once landed, before going back to the review. */
  resetAfter: 2,
  /** Seconds the USDC sheet shows Processing… before the wave leaves the token. */
  processing: 1.2,
};

/** The iPhone's display corners, which the full-screen waves follow. */
export const DISPLAY_RADIUS = 62;
