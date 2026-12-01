<script setup lang="ts">
import { equipmentStatusTone } from '@/composables/equipment/useBusinessEquipment'
import { NvMetricStrip, type NvMetricStripCell } from '@nerv-iip/ui'
import { computed } from 'vue'
import { formatDateTime } from '@/utils/format'
import type { ShallowUnwrapRef } from 'vue'
import type { useDeviceDetailPage } from '../useDeviceDetailPage'

type View = ShallowUnwrapRef<ReturnType<typeof useDeviceDetailPage>>

const props = defineProps<{
  activeAlarms: View['activeAlarms']
  blockCount: View['blockCount']
  currentState: View['currentState']
  sourceText: View['sourceText']
  sourceTone: View['sourceTone']
  stateText: View['stateText']
}>()
const cells = computed<NvMetricStripCell[]>(() => [
  {
    label: '当前状态',
    value: props.stateText,
    valueTone:
      equipmentStatusTone(props.currentState?.currentState) === 'danger' ? 'danger' : undefined,
    meta: props.currentState?.stateOccurredAtUtc
      ? formatDateTime(props.currentState.stateOccurredAtUtc)
      : undefined,
  },
  { label: '采集状态', value: props.sourceText, valueTone: props.sourceTone },
  {
    label: '未解除报警',
    value: props.activeAlarms.length,
    valueTone: props.activeAlarms.length ? 'danger' : undefined,
  },
  {
    label: '占用时段',
    value: props.blockCount,
    valueTone: props.blockCount ? 'warning' : undefined,
  },
])
</script>

<template>
  <NvMetricStrip :cells="cells" class="grid grid-cols-2 sm:grid-cols-4" />
</template>
