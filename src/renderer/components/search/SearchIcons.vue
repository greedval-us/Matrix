<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import { ChevronDown } from 'lucide-vue-next';
import { useSearchUIStore } from '../../stores/uistore/serchStoreUI';
import SearchFieldOption from './SearchFieldOption.vue';
import { PRIMARY_SEARCH_FIELD_IDS } from '../../../shared/constants/searchItems.ts';
const props = defineProps<{ tabId: number }>();
const searchUI = useSearchUIStore();
const selectedFields = computed(() => searchUI.getSelectedFields(props.tabId));
const primaryTypes = new Set(PRIMARY_SEARCH_FIELD_IDS);
const primaryOptions = computed(() =>
  searchUI.icons.filter((option) => primaryTypes.has(option.type)),
);
const additionalOptions = computed(() =>
  searchUI.icons.filter((option) => !primaryTypes.has(option.type)),
);
const additionalSelected = computed(
  () => additionalOptions.value.filter((option) => option.type in selectedFields.value).length,
);
const expanded = shallowRef(additionalSelected.value > 0);
watch(additionalSelected, (count, previousCount) => {
  if (count > previousCount) expanded.value = true;
});
</script>

<template>
  <div class="space-y-2">
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
      <SearchFieldOption
        v-for="option in primaryOptions"
        :key="option.type"
        :option="option"
        :selected="option.type in selectedFields"
        @toggle="searchUI.toggleField(tabId, option.type)"
      />
    </div>
    <div>
      <button
        type="button"
        class="search-fields-disclosure flex w-full items-center justify-between gap-2 rounded-xl px-1 py-2 text-left text-[13px] font-medium text-matrix-muted"
        :aria-expanded="expanded"
        :aria-controls="'additional-fields-' + tabId"
        @click="expanded = !expanded"
      >
        <span>Другие поля<span v-if="additionalSelected" class="ml-2 text-matrix-accent">Выбрано {{ additionalSelected }}</span></span>
        <ChevronDown aria-hidden="true" class="h-3.5 w-3.5 transition-transform" :class="{ 'rotate-180': expanded }" />
      </button>
      <Transition name="search-options">
        <div v-show="expanded" :id="'additional-fields-' + tabId" :inert="!expanded" class="search-options">
          <div class="search-options-clip">
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 p-1.5">
              <SearchFieldOption
                v-for="option in additionalOptions"
                :key="option.type"
                :option="option"
                :selected="option.type in selectedFields"
                @toggle="searchUI.toggleField(tabId, option.type)"
              />
            </div>
          </div>
        </div>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.search-fields-disclosure { transition: color var(--mx-motion-fast); }
.search-fields-disclosure:hover { color: rgb(var(--mx-secondary-rgb)); }
.search-options { display: grid; grid-template-rows: 1fr; margin-inline: -6px; }
.search-options-clip { overflow: hidden; }
.search-options-enter-active, .search-options-leave-active {
  transition: grid-template-rows var(--mx-motion-standard) var(--mx-ease), opacity var(--mx-motion-fast);
}
.search-options-enter-from, .search-options-leave-to { grid-template-rows: 0fr; opacity: 0; }
</style>
