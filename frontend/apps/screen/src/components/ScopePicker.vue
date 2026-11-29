<script setup lang="ts">
import { scopeKeyOf } from '@/composables/useScopedReading'
import type { ScopeOption } from '@/data/real/workScope'
import { NvScreenSelect } from '@nerv-iip/ui'
import { computed } from 'vue'

const props = defineProps<{ label: string; options: ScopeOption[]; selected: string }>()
const emit = defineEmits<{ select: [key: string] }>()
const options = computed(() =>
  props.options.map((scope) => ({
    value: scopeKeyOf(scope),
    label: scope.label === scope.id ? scope.label : `${scope.label} · ${scope.id}`,
  })),
)
</script>

<template>
  <div class="scope-picker">
    <span>{{ label }}</span>
    <NvScreenSelect
      :model-value="selected"
      :options="options"
      :aria-label="label"
      :disabled="options.length === 0"
      placeholder="请选择授权范围"
      @update:model-value="emit('select', String($event))"
    />
  </div>
</template>

<style scoped>
.scope-picker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--nv-scr-muted);
}
.scope-picker > span {
  white-space: nowrap;
}
</style>
