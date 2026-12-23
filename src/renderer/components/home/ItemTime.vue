<script lang="ts">
const dateTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
</script>

<script setup lang="ts">
import { computed } from 'vue';
const props = defineProps<{ date: string }>();
const timestamp = computed(() => Date.parse(props.date));
const valid = computed(() => Number.isFinite(timestamp.value));
</script>

<template>
  <time :datetime="date" :title="valid ? new Date(timestamp).toLocaleString('ru-RU') : ''"
    class="block text-xs tabular-nums text-matrix-muted">
    {{ valid ? dateTime.format(timestamp) : 'Дата неизвестна' }}
  </time>
</template>
