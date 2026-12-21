import { onMounted, ref, watch } from 'vue';

export type Theme = 'dark' | 'light';

/**
 * The site's own theme switch. It drives `data-theme` on <html> — the exact
 * signal the orb's `auto` theme detection reads — so the orbs follow the site
 * theme through the library's real ancestor walk, not through a prop.
 */
export function useTheme() {
  const theme = ref<Theme>('dark');

  const apply = () => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = theme.value;
  };

  apply();
  onMounted(apply);
  watch(theme, apply);

  const toggle = () => {
    theme.value = theme.value === 'dark' ? 'light' : 'dark';
  };

  return { theme, toggle };
}
