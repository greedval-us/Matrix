<script setup lang="ts">
import { nextTick, onBeforeUnmount, shallowRef, useId } from 'vue';
import { ChevronLeft, ChevronRight, Expand, Network, Search, Shrink } from 'lucide-vue-next';
import ReportGraphSurface from './ReportGraphSurface.vue';
import ReportGraphDetails from './ReportGraphDetails.vue';
import { useReportGraphNavigation } from '../../composables/useReportGraphNavigation.ts';
import { useReportGraphViewport } from '../../composables/useReportGraphViewport.ts';
import { useReportGraphCaptions, nodeName } from '../../composables/useReportGraphCaptions.ts';
import type { ReportGraph } from '../../services/report/reportTypes';

const props = defineProps<{ graph: ReportGraph }>();
const SOURCE_STEP = 16;
const formatNumber = new Intl.NumberFormat('ru-RU');

const sourceLimit = shallowRef(SOURCE_STEP);
const expanded = shallowRef(false);
const inlineHeight = shallowRef(0);
const section = shallowRef<HTMLElement | null>(null);
const fullscreen = shallowRef<HTMLDialogElement | null>(null);
const expandAction = shallowRef<HTMLButtonElement | null>(null);
const fullscreenId = useId();
const headingId = useId();
const surface = shallowRef<InstanceType<typeof ReportGraphSurface> | null>(null);
const closePreview = () => surface.value?.closePreview();

const navigation = useReportGraphNavigation(() => props.graph, nodeName);
const {
  query, page, pageCount, matchingNodes, visibleNodes, scene,
  neighborhoodNode, neighborhoodId, selectedNode, selectedId, relations, relatedIds,
} = navigation;
const view = useReportGraphViewport(navigation, closePreview, selectNode);
const { navigate, resetView } = view;
const captions = useReportGraphCaptions(() => props.graph, navigation, view);
const { denseScene, visibleSources, sourceName, compactLegend } = captions;

onBeforeUnmount(() => {
  if (fullscreen.value?.open) fullscreen.value.close();
});

async function toggleGraphView() {
  if (expanded.value) return collapseGraphView();
  closePreview();
  // Preserve the report's scroll position while the same graph moves into the dialog.
  if (!section.value) return;
  inlineHeight.value = section.value.getBoundingClientRect().height;
  expanded.value = true;
  await nextTick();
  fullscreen.value?.showModal();
  expandAction.value?.focus({ preventScroll: true });
}

async function collapseGraphView() {
  closePreview();
  fullscreen.value?.close();
  expanded.value = false;
  await nextTick();
  expandAction.value?.focus({ preventScroll: true });
}

const changePage = (page: number) => navigate(() => navigation.changePage(page));
function changeQuery(event: Event) {
  const input = event.target;
  if (input instanceof HTMLInputElement) navigate(() => navigation.changeQuery(input.value));
}
const showNeighborhood = (id: number) => navigate(() => navigation.showNeighborhood(id), true);
function exploreMatch() {
  const match = visibleNodes.value[0];
  if (!match || !query.value.trim() || neighborhoodNode.value) return;
  navigate(() => {
    navigation.showNeighborhood(match.id);
    navigation.selectNode(match.id);
  }, true);
}
const restoreOverview = () => navigate(navigation.restoreOverview);

function selectNode(id: number | null) {
  if (navigation.selectNode(id)) resetView();
  else closePreview();
}
</script>

<template>
  <section ref="section" class="report-graph border-t border-matrix-border pt-4" aria-label="Граф связей"
    :style="expanded ? { height: `${inlineHeight}px` } : undefined">
    <dialog :id="fullscreenId" ref="fullscreen" class="report-graph-fullscreen" :aria-labelledby="headingId"
      @cancel.prevent="collapseGraphView" />
    <Teleport defer :to="`#${fullscreenId}`" :disabled="!expanded">
      <header class="report-graph-header">
        <div>
          <h4 :id="headingId" class="flex items-center gap-2 text-sm font-semibold">
            <Network :size="16" class="text-matrix-accent" aria-hidden="true" />Граф связей
          </h4>
          <p class="mt-1 text-xs text-matrix-muted">Наведите на линию, чтобы увидеть источники</p>
        </div>
        <div class="report-graph-header-actions">
          <label class="report-graph-search-wrap">
            <Search aria-hidden="true" :size="15" />
            <input class="mx-input report-graph-search" type="search" :value="query" @input="changeQuery" @keydown.enter.prevent="exploreMatch"
              aria-label="Поиск по вершинам" placeholder="Найти значение" />
          </label>
          <button ref="expandAction" type="button" class="mx-button report-graph-expand" :aria-expanded="expanded"
            :aria-controls="fullscreenId" @click="toggleGraphView">
            <Shrink v-if="expanded" :size="15" aria-hidden="true" />
            <Expand v-else :size="15" aria-hidden="true" />
            {{ expanded ? 'Свернуть' : 'На всю страницу' }}
          </button>
        </div>
        <slot v-if="expanded" name="status" />
      </header>
      <div v-if="neighborhoodNode" class="report-graph-neighborhood">
        <p class="break-words text-xs text-matrix-muted">Соседи {{ nodeName(neighborhoodNode) }}</p>
        <button type="button" class="mx-button report-graph-subtle" @click="restoreOverview">Вернуться к обзору</button>
      </div>
      <div v-else-if="query.trim()" class="report-graph-neighborhood">
        <p class="text-xs text-matrix-muted" role="status">Совпадений {{ formatNumber.format(matchingNodes.length) }}</p>
        <button v-if="visibleNodes.length" type="button" class="mx-button report-graph-subtle graph-explore"
          @click="exploreMatch">{{ matchingNodes.length === 1 ? 'Показать связи' : 'Связи первого на странице' }} <kbd>Enter</kbd></button>
      </div>
      <ReportGraphSurface ref="surface" :navigation="navigation" :view="view" :captions="captions" @select="selectNode" />
      <p v-if="graph.compact" class="report-graph-compact mb-2 text-xs text-matrix-muted">В записях со множеством значений связи показаны через одну вершину.</p>
      <div class="report-graph-footer text-xs text-matrix-muted">
        <p>
          <span>Значения {{ formatNumber.format(visibleNodes.length) }} из {{ formatNumber.format(graph.nodes.length) }}</span>
          <span aria-hidden="true"> · </span>
          <span>Связи {{ formatNumber.format(scene.edges.length) }} из {{ formatNumber.format(graph.edges.length) }}</span>
        </p>
        <p v-if="denseScene">Приблизьте граф, чтобы увидеть больше подписей.</p>
        <div v-if="pageCount > 1" class="report-graph-pages" aria-label="Страницы графа" role="group">
          <button class="mx-icon-button mx-icon-button-compact" type="button" aria-label="Предыдущие вершины"
            :disabled="page === 0" @click="changePage(page - 1)"><ChevronLeft :size="15" aria-hidden="true" /></button>
          <span>{{ page + 1 }} / {{ pageCount }}</span>
          <button class="mx-icon-button mx-icon-button-compact" type="button" aria-label="Следующие вершины"
            :disabled="page === pageCount - 1" @click="changePage(page + 1)"><ChevronRight :size="15" aria-hidden="true" /></button>
        </div>
      </div>
      <component :is="compactLegend ? 'details' : 'div'" v-if="visibleSources.length" class="report-graph-legend"
        :class="{ 'report-graph-sources-details': compactLegend }" aria-label="Обозначения баз на рёбрах">
        <summary v-if="compactLegend" class="text-xs font-medium text-matrix-secondary">
          Базы на графе · {{ formatNumber.format(visibleSources.length) }}
        </summary>
        <p v-else class="text-xs font-medium text-matrix-secondary">Базы на графе</p>
        <ul>
          <li v-for="source in visibleSources.slice(0, sourceLimit)" :key="source.id">
            <span class="report-graph-source-number">{{ source.number }}</span>
            <span>{{ source.name }}</span>
          </li>
        </ul>
        <button v-if="visibleSources.length > sourceLimit" type="button" class="mx-button report-graph-subtle mt-2"
          @click="sourceLimit += SOURCE_STEP">Показать ещё базы</button>
      </component>
      <ReportGraphDetails v-if="selectedNode" :key="selectedNode.id" :selected-node="selectedNode"
        :relations="relations" :source-name="sourceName"
        :can-focus="relatedIds.size > 0 && neighborhoodId !== selectedId"
        @select="selectNode" @focus="showNeighborhood" />
    </Teleport>
  </section>
</template>

<style scoped>
.report-graph-header,
.report-graph-neighborhood,
.report-graph-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}
.report-graph-fullscreen {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: clamp(12px, 2.2vw, 28px);
  overflow: auto;
  background: var(--mx-panel);
  color: rgb(var(--mx-text-rgb));
}
.report-graph-fullscreen[open] { display: flex; flex-direction: column; }
.report-graph-fullscreen > :not(.report-graph-surface) { flex: none; }
.report-graph-fullscreen > .report-graph-header {
  position: sticky;
  top: 0;
  z-index: 1;
  padding-bottom: 6px;
  background: var(--mx-panel);
}
.report-graph-header-actions { flex: 1 1 260px; justify-content: flex-end; display: flex; align-items: center; gap: 8px; max-width: 100%; min-width: 0; }
.report-graph-expand { min-height: 34px; padding: 6px 10px; font-size: 12px; white-space: nowrap; }
.report-graph-search-wrap {
  display: flex;
  position: relative;
  align-items: center;
  flex: 1 1 180px;
  max-width: 300px;
  min-width: 0;
  color: var(--mx-muted);
}
.report-graph-search-wrap svg { position: absolute; left: 10px; pointer-events: none; }
.report-graph-search { min-height: 34px; min-width: 0; padding: 6px 10px 6px 32px; font-size: 12px; }
.report-graph-neighborhood { margin-top: 10px; }
.report-graph-fullscreen .report-graph-surface { flex: 1 0 clamp(260px, 46vh, 390px); }
.report-graph-fullscreen :deep(.report-graph-viewport) { position: absolute; inset: 0; height: 100%; }
.report-graph-fullscreen > .report-graph-selection { max-height: 28vh; overflow-y: auto; }
@media (min-width: 960px) {
  .report-graph-fullscreen[open]:has(> .report-graph-selection) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(220px, 25vw, 320px);
    grid-template-rows: auto auto minmax(260px, 1fr) auto auto auto;
    column-gap: clamp(12px, 2vw, 24px);
  }
  .report-graph-fullscreen > :is(.report-graph-header, .report-graph-neighborhood) { grid-column: 1 / -1; }
  .report-graph-fullscreen > .report-graph-header { grid-row: 1; }
  .report-graph-fullscreen > .report-graph-neighborhood { grid-row: 2; }
  .report-graph-fullscreen > .report-graph-surface { grid-area: 3 / 1; }
  .report-graph-fullscreen > .report-graph-compact { grid-area: 4 / 1; }
  .report-graph-fullscreen > .report-graph-footer { grid-area: 5 / 1; }
  .report-graph-fullscreen > .report-graph-legend { grid-area: 6 / 1; }
  .report-graph-fullscreen > .report-graph-selection {
    grid-area: 3 / 2 / 7;
    max-height: none;
    min-height: 0;
    margin-top: 10px;
    padding: 0 0 0 14px;
    border: 0;
    border-left: 1px solid var(--mx-border);
  }
}
.report-graph-footer { min-height: 30px; margin-top: 4px; font-variant-numeric: tabular-nums; }
.report-graph-legend { margin: 2px 0 10px; }
.report-graph-sources-details summary { cursor: pointer; width: fit-content; }
.report-graph-legend ul { display: flex; flex-wrap: wrap; gap: 5px 16px; margin-top: 5px; }
.report-graph-legend li {
  display: inline-flex;
  align-items: baseline;
  min-width: 0;
  gap: 5px;
  color: rgb(var(--mx-secondary-rgb));
  font-size: 11px;
  overflow-wrap: anywhere;
}
.report-graph-source-number {
  min-width: 17px;
  padding: 0 3px;
  border: 1px solid var(--mx-border);
  border-radius: 4px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.report-graph-pages { display: flex; align-items: center; gap: 3px; }
:deep(.report-graph-subtle) { min-height: 32px; padding: 5px 9px; font-size: 11px; }
</style>
