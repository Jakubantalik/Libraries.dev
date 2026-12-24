<template>
  <header
    class="relative w-full h-[218px] text-center flex flex-col items-center justify-end pb-[53px] max-sm:h-auto max-sm:min-h-[180px] max-sm:pt-[60px] max-sm:pb-8"
  >
    <a
      :class="[textBtnClass, 'absolute top-4 left-0 max-sm:top-3']"
      href="https://www.jakubantalik.com"
      target="_blank"
      rel="noopener noreferrer"
    >
      <span class="flex items-center gap-1.5 opacity-60 transition-opacity duration-200 group-hover:opacity-100">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 11L6 8L9 5" />
        </svg>
        jakubantalik.com
      </span>
    </a>

    <nav class="absolute top-4 right-0 flex items-center gap-4 max-sm:top-3" aria-label="External links">
      <!-- Dev-only: hide the hero surface fill to inspect the orbs. Stripped
           from production builds via import.meta.env.DEV. -->
      <button
        v-if="isDev"
        type="button"
        :aria-pressed="debug"
        :class="[
          iconBtnClass,
          'font-[Roboto_Mono,monospace] text-[11px]',
          debug ? 'bg-(--icon-btn-hover) text-(--title-color)' : 'text-(--footer-muted)',
        ]"
        title="Toggle hero surface fill (dev only)"
        @click="onToggleDebug"
      >BG</button>
      <button
        v-if="isDev"
        type="button"
        :aria-pressed="bigChips"
        :class="[
          iconBtnClass,
          'font-[Roboto_Mono,monospace] text-[11px]',
          bigChips ? 'bg-(--icon-btn-hover) text-(--title-color)' : 'text-(--footer-muted)',
        ]"
        title="Render the small chips as large pills (dev only)"
        @click="onToggleBigChips"
      >LG</button>
      <button
        v-if="isDev"
        type="button"
        :aria-pressed="smallAll"
        :class="[
          iconBtnClass,
          'font-[Roboto_Mono,monospace] text-[11px]',
          smallAll ? 'bg-(--icon-btn-hover) text-(--title-color)' : 'text-(--footer-muted)',
        ]"
        title="Force every pill to the small chip style (dev only)"
        @click="onToggleSmallAll"
      >SM</button>

      <a :class="iconBtnClass" href="https://github.com/Jakubantalik/Libraries.dev" target="_blank" rel="noopener noreferrer" aria-label="GitHub repository">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
        </svg>
      </a>
      <a :class="iconBtnClass" href="https://x.com/jakubantalik" target="_blank" rel="noopener noreferrer" aria-label="Follow on X (Twitter)">
        <svg aria-hidden="true" width="15" height="16" viewBox="0 0 1200 1227">
          <path d="M714.163 519.284L1160.89 0H1055.03L667.137 450.887L357.328 0H0L468.492 681.821L0 1226.37H105.866L515.491 750.218L842.672 1226.37H1200L714.137 519.284H714.163ZM569.165 687.828L521.697 619.934L144.011 79.6944H306.615L611.412 515.685L658.88 583.579L1055.08 1150.3H892.476L569.165 687.854V687.828Z" />
        </svg>
      </a>
    </nav>

    <div class="relative -mt-[190px] -mb-5 cursor-pointer group" aria-hidden="true">
      <img
        class="block relative transition-[filter,transform] duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] will-change-[filter,transform] motion-reduce:!transition-none group-hover:[filter:brightness(1.1)] group-hover:[transform:rotate(8deg)_scale(1.06)]"
        src="/header.png"
        alt=""
        width="146"
        height="117"
        decoding="async"
      />
    </div>
    <h1 class="text-[22px] font-medium leading-[30px] text-(--title-color)">Thinking orbs</h1>
    <p class="text-sm font-normal leading-[21px] text-(--subtitle-color) opacity-50">Animated thinking orb component</p>
  </header>
</template>

<script setup lang="ts">
const isDev = import.meta.env.DEV;

const textBtnClass =
  'group flex items-center gap-1.5 h-9 pl-2.5 pr-3 rounded-full bg-(--icon-btn-bg) no-underline text-(--icon-btn-fill) text-[13px] leading-[14px] transition-[background-color] duration-200 [-webkit-tap-highlight-color:transparent] hover:bg-(--icon-btn-hover) focus-visible:outline-2 focus-visible:outline-(--icon-btn-outline) focus-visible:outline-offset-2';

const iconBtnClass =
  'flex items-center justify-center size-9 border-none rounded-full bg-(--icon-btn-bg) text-inherit cursor-pointer no-underline transition-[background-color] duration-200 [-webkit-tap-highlight-color:transparent] hover:bg-(--icon-btn-hover) focus-visible:outline-2 focus-visible:outline-(--icon-btn-outline) focus-visible:outline-offset-2 [&_svg]:block [&_svg]:shrink-0 [&_svg]:fill-(--icon-btn-fill) [&_svg]:opacity-60 [&_svg]:transition-opacity [&_svg]:duration-200 hover:[&_svg]:opacity-100';

const props = defineProps<{
  debug: boolean;
  bigChips: boolean;
  smallAll: boolean;
  /** Callbacks rather than emits, matching the React port's prop names so the
   *  two call sites read identically. */
  onToggleDebug: () => void;
  onToggleBigChips: () => void;
  onToggleSmallAll: () => void;
}>();
</script>
