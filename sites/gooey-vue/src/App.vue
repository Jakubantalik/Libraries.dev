<template>
  <main class="page">
    <header class="head">
      <h1>Liquid gooey <span class="tag">Vue</span></h1>
      <p class="sub">
        One silhouette layer, one measurement engine. The same goo filter, shadow
        chain and spring physics as the React build.
      </p>
    </header>

    <section class="band">
      <h2>Merge</h2>
      <p class="hint">Drag a droplet near its neighbour — the liquid necks across.</p>
      <div class="stage">
        <Liquid fill="#ffffff" :blur="7" :contrast="19" shadow="0 10px 30px rgba(0,0,0,.45)">
          <div class="cluster">
            <Liquid.Item
              v-for="d in droplets"
              :key="d.id"
              :x="d.x"
              :y="d.y"
              :scale="d.scale"
              :transition="{ duration: 420, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' }"
              :radius="d.r"
            >
              <div
                class="drop"
                :style="{ width: `${d.r * 2}px`, height: `${d.r * 2}px`, background: d.color }"
                @pointerdown="startDrag($event, d)"
              />
            </Liquid.Item>
          </div>
        </Liquid>
      </div>
    </section>

    <section class="band">
      <h2>Move</h2>
      <p class="hint">The surface trails the indicator as liquid rubber.</p>
      <div class="stage">
        <Liquid fill="#ffffff" :blur="6" :contrast="20" shadow="inset 0 0 0 1px rgba(0,0,0,.06)">
          <div class="tabs" role="tablist">
            <Liquid.Item
              effect="move"
              :move="{ springiness: 0.72, wobble: 0.45, stretch: 0.42, trail: 0.6 }"
              :radius="999"
              :style="{ position: 'absolute', left: 0, top: 0 }"
            >
              <div class="indicator" :style="{ transform: `translateX(${indicatorX}px)` }" />
            </Liquid.Item>
            <button
              v-for="(tab, i) in TABS"
              :key="tab"
              type="button"
              role="tab"
              class="tab"
              :class="{ on: activeTab === i }"
              :aria-selected="activeTab === i"
              @click="selectTab(i, $event)"
            >{{ tab }}</button>
          </div>
        </Liquid>
      </div>
    </section>

    <section class="band">
      <h2>Shape</h2>
      <p class="hint">The liquid springs behind the size change and settles like jelly.</p>
      <div class="stage">
        <Liquid fill="#ffffff" :blur="6" :contrast="18" shadow="0 10px 30px rgba(0,0,0,.45)">
          <Liquid.Item effect="morph" :morph="{ shape: true, bounce: 0.75, speed: 1.2 }" :radius="999">
            <button
              type="button"
              class="pill"
              :class="{ wide: expanded }"
              @click="expanded = !expanded"
            >{{ expanded ? 'Now a long button' : 'Expand' }}</button>
          </Liquid.Item>
        </Liquid>
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { Liquid, LiquidItem } from 'liquid-gooey/vue';

interface Droplet {
  id: number;
  x: number;
  y: number;
  r: number;
  color: string;
  scale: number;
}

const droplets = reactive<Droplet[]>([
  { id: 1, x: 0, y: 0, r: 34, color: '#f0f0f0', scale: 1 },
  { id: 2, x: 78, y: 18, r: 26, color: '#d8d8d8', scale: 1 },
  { id: 3, x: 148, y: -6, r: 30, color: '#ffffff', scale: 1 },
]);

// ── drag ─────────────────────────────────────────────────────────────────
let dragging: { d: Droplet; ox: number; oy: number } | null = null;

function startDrag(event: PointerEvent, d: Droplet) {
  event.preventDefault();
  (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
  dragging = { d, ox: event.clientX - d.x, oy: event.clientY - d.y };
  window.addEventListener('pointermove', onDrag);
  window.addEventListener('pointerup', endDrag, { once: true });
}

function onDrag(event: PointerEvent) {
  if (!dragging) return;
  dragging.d.x = event.clientX - dragging.ox;
  dragging.d.y = event.clientY - dragging.oy;
  // Squash on the move, so the surface has velocity to stretch with.
  dragging.d.scale = 1.06;
}

function endDrag() {
  if (dragging) dragging.d.scale = 1;
  dragging = null;
  window.removeEventListener('pointermove', onDrag);
}

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onDrag);
});

// ── tabs ─────────────────────────────────────────────────────────────────
const TABS = ['Overview', 'Activity', 'Settings'];
const activeTab = ref(0);
const indicatorX = ref(4);
const TAB_W = 104;

function selectTab(index: number, event: MouseEvent) {
  activeTab.value = index;
  const el = (event.currentTarget as HTMLElement).closest('.tabs');
  const button = event.currentTarget as HTMLElement;
  if (!el) return;
  indicatorX.value = button.offsetLeft;
}

onMounted(() => {
  const first = document.querySelector<HTMLElement>('.tab');
  if (first) indicatorX.value = first.offsetLeft;
});

// ── shape ────────────────────────────────────────────────────────────────
const expanded = ref(false);
</script>
