<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  id: string;
  content: { title: string; lines: string[] };
  anchor: { x: number; y: number };
  bounds: { width: number; height: number };
}>();

const emit = defineEmits<{
  enter: [];
  leave: [];
}>();

const placement = computed(() => {
  const { width: surfaceWidth, height } = props.bounds;
  const inset = Math.min(8, surfaceWidth / 4, height / 4);
  const longestLine = props.content.lines.reduce((length, line) => Math.max(length, line.length), props.content.title.length);
  const width = Math.min(320, Math.max(140, longestLine * 7 + 24), surfaceWidth - 2 * inset);
  const x = Math.max(0, Math.min(props.anchor.x, surfaceWidth));
  const rightLimit = surfaceWidth - width - inset;
  const startRight = x + inset;
  const startLeft = x - width - inset;
  const left = startRight <= rightLimit ? startRight
    : startLeft >= inset ? startLeft : Math.max(inset, Math.min(x - width / 2, rightLimit));
  const y = Math.max(0, Math.min(props.anchor.y, height));
  const below = y <= height / 2;
  const offset = (below ? y : height - y) + Math.min(8, height / 4);
  return {
    left: `${left}px`,
    [below ? 'top' : 'bottom']: `${offset}px`,
    width: `${width}px`,
    maxHeight: `${height - offset - inset}px`,
  };
});
</script>

<template>
  <div
    v-if="bounds.width >= 48 && bounds.height >= 36"
    :id="id"
    class="report-graph-tooltip shadow-lg"
    :style="placement"
    role="tooltip"
    @pointerenter="emit('enter')"
    @pointerleave="emit('leave')"
  >
    <div class="report-graph-tooltip-content">
      <p v-if="content.title" class="report-graph-tooltip-title">{{ content.title }}</p>
      <ul v-if="content.lines.length" class="report-graph-tooltip-lines">
        <li v-for="(line, index) in content.lines" :key="index">{{ line }}</li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.report-graph-tooltip {
  position: absolute;
  z-index: 20;
  box-sizing: border-box;
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--mx-border);
  border-radius: var(--mx-radius-control);
  background: var(--mx-panel);
  color: rgb(var(--mx-secondary-rgb));
  font-size: 12px;
  line-height: 1.45;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.report-graph-tooltip-content { padding: 8px 11px; }
.report-graph-tooltip-title {
  color: rgb(var(--mx-strong-rgb));
  font-weight: 650;
}
.report-graph-tooltip-title + .report-graph-tooltip-lines { margin-top: 4px; }
.report-graph-tooltip-lines li + li { margin-top: 3px; }
</style>
