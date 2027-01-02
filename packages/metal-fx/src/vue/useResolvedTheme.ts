import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import type { MetalFxTheme } from './types';

/**
 * Resolves 'auto' to 'dark' | 'light' and keeps it in sync with the OS
 * preference.
 *
 * The initial value resolves synchronously during setup, so the first paint
 * already has the right theme (no flash). The listener is attached on mount and
 * re-runs the resolution immediately, which also covers the case where the OS
 * preference changed before hydration.
 */
export function useResolvedTheme(theme: () => MetalFxTheme): Ref<'dark' | 'light'> {
  const resolve = (): 'dark' | 'light' => {
    const mode = theme();
    if (mode !== 'auto') return mode;
    if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  };

  const resolved = ref<'dark' | 'light'>(resolve());

  let mql: MediaQueryList | null = null;
  const update = () => {
    if (mql) {
      resolved.value = mql.matches ? 'dark' : 'light';
      return;
    }
    resolved.value = resolve();
  };

  watch(theme, () => {
    resolved.value = resolve();
  });

  onMounted(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    mql = window.matchMedia('(prefers-color-scheme: dark)');
    resolved.value = mql.matches ? 'dark' : 'light';
    mql.addEventListener('change', update);
  });

  onBeforeUnmount(() => {
    mql?.removeEventListener('change', update);
    mql = null;
  });

  return resolved;
}
