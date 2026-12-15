import type { RecordsGateway } from '../services/records/recordsTypes';
import { computed, onMounted, onBeforeUnmount, reactive } from 'vue';
import { RecordsService } from '../services/RecordsService.ts';
import { createRecordsState, createRecordsWorkflow } from '../services/records/recordsWorkflow.ts';

export function useRecordsTable({ service = new RecordsService() }: { service?: RecordsGateway } = {}) {
  const state = reactive(createRecordsState());
  const actions = createRecordsWorkflow({ state, service });
  const available = computed(() => state.capabilities.available && state.capabilities.list);
  const busy = computed(() => state.loading || state.connecting);
  onMounted(actions.initialize);
  onBeforeUnmount(actions.dispose);
  return { state, available, busy, ...actions };
}
