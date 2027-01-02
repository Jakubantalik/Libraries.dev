// Theme resolution, Vue edition: explicit prop → ancestor data-theme/.dark|.light
// class (watched live) → prefers-color-scheme (subscribed live).
//
// Same three layers as the React hook, expressed as composables so the
// component body stays close to its React twin. SSR-safe: nothing touches the
// DOM until `onMounted`, and the pre-mount value resolves from `matchMedia`
// only when a document exists.

import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import type { OrbTheme } from '../types';

function ancestorTheme(el: Element | null): boolean | null {
  let node: Element | null = el;
  while (node) {
    const attr = node.getAttribute('data-theme');
    if (attr === 'dark') return true;
    if (attr === 'light') return false;
    if (node.classList.contains('dark')) return true;
    if (node.classList.contains('light')) return false;
    node = node.parentElement;
  }
  return null;
}

function systemDark(): boolean {
  return typeof matchMedia === 'undefined' || matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Resolve the effective dark/light substrate for a mounted element.
 *
 * `theme` is a getter, not a value, so the composable can tell a prop-driven
 * pin (`dark`/`light`) from the `auto` case that has to keep watching the tree.
 */
export function useResolvedDark(theme: () => OrbTheme, host: Ref<Element | null>): Ref<boolean> {
  const dark = ref(true);

  const resolve = () => {
    const mode = theme();
    if (mode === 'dark') {
      dark.value = true;
      return;
    }
    if (mode === 'light') {
      dark.value = false;
      return;
    }
    dark.value = ancestorTheme(host.value) ?? systemDark();
  };

  // First resolution happens during setup, before the canvas is ever painted,
  // so the orb never flashes the wrong substrate on mount.
  resolve();
  watch(theme, resolve);

  let mq: MediaQueryList | null = null;
  let mo: MutationObserver | null = null;
  const onMq = () => resolve();

  onMounted(() => {
    // `auto` needs the element in the tree to walk its ancestors.
    resolve();

    mq = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: dark)') : null;
    mq?.addEventListener('change', onMq);

    // Live app-level toggles: watch class/data-theme flips on ancestors.
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(resolve);
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'data-theme'],
        subtree: true
      });
    }
  });

  onBeforeUnmount(() => {
    mq?.removeEventListener('change', onMq);
    mo?.disconnect();
    mq = null;
    mo = null;
  });

  return dark;
}

/** Live `prefers-reduced-motion` — reduced users get a static frame. */
export function useReducedMotion(): Ref<boolean> {
  const reduced = ref(false);

  let mq: MediaQueryList | null = null;
  const on = () => {
    reduced.value = !!mq?.matches;
  };

  onMounted(() => {
    if (typeof matchMedia === 'undefined') return;
    mq = matchMedia('(prefers-reduced-motion: reduce)');
    reduced.value = mq.matches;
    mq.addEventListener('change', on);
  });

  onBeforeUnmount(() => {
    mq?.removeEventListener('change', on);
    mq = null;
  });

  return reduced;
}
