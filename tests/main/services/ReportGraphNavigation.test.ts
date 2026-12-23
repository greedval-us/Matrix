import assert from 'node:assert/strict';
import test from 'node:test';
import { useReportGraphNavigation } from '../../../src/renderer/composables/useReportGraphNavigation.ts';

function navigation() {
  const nodes = Array.from({ length: 80 }, (_, i) => ({
    id: i + 1,
    seed: false,
    field: 'mail',
    value: 'Item ' + i,
  }));
  const edges = nodes.map(({ id }) => ({ from: 1, to: id, sourceIds: [] }));
  return useReportGraphNavigation(
    () => ({ nodes, edges }),
    (node) => node.value,
  );
}

test('selecting a remote neighbor preserves the overview page and excludes self loops from neighbors', () => {
  const graph = navigation();
  graph.changePage(1);
  graph.selectNode(1);
  assert.equal(graph.neighborhoodId.value, 1);
  assert.equal(graph.visibleNodes.value.length, 72);
  assert.equal(graph.matchingNodes.value.length, 79);
  assert.equal(graph.relations.value.length, 80);
  graph.changePage(1);
  assert.equal(graph.visibleNodes.value[0]?.id, 1);
  assert.equal(graph.visibleNodes.value.length, 9);
  graph.restoreOverview();
  assert.equal(graph.page.value, 1);
  assert.equal(graph.selectedNode.value, undefined);
});

test('search resets neighborhood and selection and matches field names and labels', () => {
  const graph = navigation();
  graph.selectNode(1);
  graph.changeQuery(' MAIL item 78 ');
  assert.deepEqual(
    graph.visibleNodes.value.map((node) => node.id),
    [79],
  );
  assert.equal(graph.page.value, 0);
  assert.equal(graph.neighborhoodId.value, null);
  assert.equal(graph.selectedId.value, null);
  graph.changeQuery('absent');
  assert.equal(graph.pageCount.value, 0);
});
