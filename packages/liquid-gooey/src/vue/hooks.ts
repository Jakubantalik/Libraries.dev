import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

/** Live `prefers-reduced-motion` — reduced users get the no-transition path. */
export function useReducedMotion(): Ref<boolean> {
  const reduced = ref(false);

  let mq: MediaQueryList | null = null;
  const onChange = () => {
    reduced.value = !!mq?.matches;
  };

  onMounted(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reduced.value = mq.matches;
    mq.addEventListener('change', onChange);
  });

  onBeforeUnmount(() => {
    mq?.removeEventListener('change', onChange);
    mq = null;
  });

  return reduced;
}
