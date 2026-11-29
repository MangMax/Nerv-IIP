<script setup lang="ts">
import type { SchedulingDowntimeImpactResponse } from '@nerv-iip/api-client'
import type { ScheduleModel } from '@nerv-iip/scheduling'
import { NvButton } from '@nerv-iip/ui'
import { computed } from 'vue'
import { downtimePresentation } from '@/composables/scheduling/schedulingDowntime'
import { formatDateTime } from '@/utils/format'
const props = defineProps<{
  impact?: SchedulingDowntimeImpactResponse
  model?: ScheduleModel
  now: Date
  blockedReason?: string
  pending?: boolean
  hasCandidates?: boolean
}>()
const emit = defineEmits<{ preview: [] }>()
const items = computed(() =>
  (props.impact?.items ?? []).map((item) => {
    const fact = item.fact!
    const resource = props.model?.resources.find((r) => r.id === fact.deviceAssetId)
    return {
      item,
      fact,
      display: downtimePresentation(item, props.now),
      device: resource?.text || fact.deviceAssetId || fact.workCenterId,
    }
  }),
)
const devices = computed(() => {
  const groups = Map.groupBy(items.value, ({ fact }) =>
    fact.deviceAssetId ? `device:${fact.deviceAssetId}` : `center:${fact.workCenterId ?? ''}`,
  )
  return Array.from(groups, ([key, events]) => {
    const statuses = Array.from(
      Map.groupBy(events, (event) => event.display.status),
      ([status, matches]) => `${status} ${matches.length} 条`,
    )
    return { key, device: events[0]!.device, events, status: statuses.join(' · ') }
  })
})
</script>
<template>
  <section
    v-if="items.length"
    class="grid gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4"
    aria-label="设备停机影响"
    data-testid="scheduling-downtime"
  >
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="font-semibold text-destructive">设备停机影响</h2>
      <NvButton
        variant="outline"
        :disabled="Boolean(blockedReason) || pending"
        :title="blockedReason"
        @click="emit('preview')"
      >
        {{ pending ? '正在核实候选…' : hasCandidates ? '重预览并比较候选' : '生成并比较重排候选' }}
      </NvButton>
    </div>
    <details v-for="group in devices" :key="group.key" class="text-sm">
      <summary class="cursor-pointer font-medium">
        {{ group.device }} · {{ group.events.length }} 条停机记录 · {{ group.status }}
      </summary>
      <ul class="mt-2 grid gap-2 border-l pl-4">
        <li
          v-for="{ item, fact, display } in group.events"
          :key="`${fact.source}:${fact.sourceReferenceId}`"
          class="break-words"
        >
          {{ formatDateTime(fact.startedAtUtc) }} · {{ fact.sourceReferenceId }} · 停机
          {{ display.duration }} · {{ display.status }}
          <span v-if="fact.expectedRestoreAtUtc && !fact.recoveredAtUtc"
            >（ETR {{ formatDateTime(fact.expectedRestoreAtUtc) }}）</span
          >
          <span v-if="fact.recoveredAtUtc"
            >（实际恢复 {{ formatDateTime(fact.recoveredAtUtc) }}）</span
          >
          · {{ item.operationsWithAlternativesCount ?? 0 }} 道受影响工序有合格可用备选
        </li>
      </ul>
    </details>
    <p class="text-xs text-muted-foreground">
      停机风险按已保存基线核对，工序保持原位置；选定候选后在草稿与修订对比中核对，再确认发布。
    </p>
    <p v-if="blockedReason" class="text-xs text-muted-foreground">{{ blockedReason }}</p>
  </section>
</template>
