/**
 * Install and usage snippets per platform.
 *
 * The Vue entry ships from this repo (`thinking-orbs/vue`), so its snippets
 * describe the real export path rather than an npm package after the fact.
 */

export type Platform = 'vue' | 'react' | 'swiftui' | 'native';

export const PLATFORM_OPTIONS: { value: Platform; label: string }[] = [
  { value: 'vue', label: 'Vue' },
  { value: 'react', label: 'React' },
  { value: 'swiftui', label: 'SwiftUI' },
  { value: 'native', label: 'React Native' },
];

export const INSTALL_BY_PLATFORM: Record<Platform, string> = {
  vue: 'npm install thinking-orbs',
  react: 'npm install thinking-orbs',
  swiftui: '.package(url: "https://github.com/Jakubantalik/Libraries.dev.git", from: "0.3.1")',
  native: 'npm install @shopify/react-native-skia react-native-reanimated',
};

export const USAGE_BY_PLATFORM: Record<Platform, string> = {
  vue: `<script setup lang="ts">
import { ThinkingOrb } from 'thinking-orbs/vue';
</script>

<template>
  <ThinkingOrb state="listening" :size="64" />
</template>`,
  react: `import { ThinkingOrb } from 'thinking-orbs';

<ThinkingOrb state="listening" size={64} />`,
  swiftui: `import ThinkingOrbsKit

ThinkingOrb(state: .listening, size: .px64)

// render the 64 design at another size, still vector-crisp
ThinkingOrb(state: .working, size: .px64, displaySize: 133)`,
  native: `import { ThinkingOrb } from 'thinking-orbs-native';

<ThinkingOrb state="listening" size={64} />`,
};

const REPO_TREE = 'https://github.com/Jakubantalik/Libraries.dev/tree/main';

export interface InstallNote {
  text: string;
  /** Deep link to the port's folder, so "copy it from the repo" is one click. */
  href?: string;
  hrefLabel?: string;
}

/**
 * Shown under the install block. Only the web package is on npm, so the native
 * ports say where to get them instead of implying an install that would 404.
 */
export const INSTALL_NOTE_BY_PLATFORM: Record<Platform, InstallNote | null> = {
  vue: {
    text: 'The Vue entry ships with the same package — import from thinking-orbs/vue. Requires Vue 3.3+.',
    href: `${REPO_TREE}/packages/thinking-orbs/src/vue`,
    hrefLabel: 'Browse the Vue source',
  },
  react: null,
  swiftui: {
    text: 'Swift Package Manager · requires iOS 15+ · Add via File › Add Package Dependencies in Xcode.',
    href: `${REPO_TREE}/packages/thinking-orbs/ports/ios/ThinkingOrbsKit`,
    hrefLabel: 'Browse ThinkingOrbsKit',
  },
  native: {
    text: 'In beta — not yet on npm. Copy the package into your project, then install the peer dependencies above.',
    href: `${REPO_TREE}/packages/thinking-orbs/ports/react-native/thinking-orbs-native`,
    hrefLabel: 'thinking-orbs-native on GitHub',
  },
};
