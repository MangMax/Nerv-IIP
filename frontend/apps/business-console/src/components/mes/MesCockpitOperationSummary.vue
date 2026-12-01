<script setup lang="ts">
import type { NvMetricStripCell } from '@nerv-iip/ui'
import { NvMetricStrip } from '@nerv-iip/ui'
import { ArrowRightIcon } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { readStateNote, readStateValue } from '@/composables/shared/businessReadState'
import { mesWorkScopeKindLabel, useMesOperationTasks } from '@/composables/mes'
import type { MesStatusValue } from '@/composables/mes/useMesReferenceLabels'

const MY_SCOPE_TASK_BUCKETS: { key: MesStatusValue; label: string }[] = [
  { key: 'Queued', label: '待开工' },
  { key: 'InProgress', label: '进行中' },
  { key: 'Paused', label: '已暂停' },
  { key: 'ScheduleInvalidated', label: '排程已失效' },
]

// 一格一次查询：只要服务端算好的 total，不需要行——页大小取 1，别为一个数字拉回 100 行。
const myScopeQueries = MY_SCOPE_TASK_BUCKETS.map((bucket) => {
  const query = useMesOperationTasks()
  query.filters.status = bucket.key
  query.filters.take = 1
  return { bucket, query }
})
const myScopeAnchor = myScopeQueries[0].query

const myScope = computed(() => myScopeAnchor.operationListScope.value)
const myScopeLabel = computed(() => {
  const scope = myScope.value
  if (!scope) return ''
  const kind = mesWorkScopeKindLabel(scope.kind)
  const name = scope.displayName
  if (!name || name === kind || name === `当前${kind}`) return name || kind
  return `${name}（${kind}）`
})
const myScopeNote = computed(() => {
  if (!myScope.value)
    return myScopeAnchor.operationListScopeMessage.value || '尚未确定你的作业范围。'
  const states = myScopeQueries.map(({ query }) => query.operationTasksState.value)
  const unavailable = (['error', 'idle', 'loading'] as const).find((state) =>
    states.includes(state),
  )
  return unavailable ? `${myScopeLabel.value} · ${readStateNote(unavailable)}` : myScopeLabel.value
})
function refresh() {
  return Promise.all(myScopeQueries.map(({ query }) => query.refreshOperationTasks()))
}
defineExpose({ refresh })
const myScopeCells = computed<NvMetricStripCell[]>(() =>
  myScopeQueries.map(({ bucket, query }) => ({
    key: `my-${bucket.key}`,
    label: bucket.label,
    value: readStateValue(query.operationTasksState.value, query.operationTasksTotal.value),
    unit: query.operationTasksState.value === 'ready' ? '个' : undefined,
  })),
)
</script>

<template>
  <section class="grid gap-2" aria-labelledby="my-tasks-heading">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-baseline gap-x-3">
        <h2 id="my-tasks-heading" class="text-sm font-semibold">我的工序</h2>
        <span class="text-sm text-muted-foreground">{{ myScopeNote }}</span>
      </div>
      <RouterLink
        class="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
        to="/mes/operation-tasks"
        >工序队列 <ArrowRightIcon class="size-4" aria-hidden="true"
      /></RouterLink>
    </div>
    <NvMetricStrip class="cockpit-metrics" :cells="myScopeCells" />
  </section>
</template>

<style scoped>
@media (width < 40rem) {
  .cockpit-metrics {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .cockpit-metrics > :deep(:nth-child(2)) {
    border-top-width: 0;
  }

  .cockpit-metrics > :deep(:nth-child(even)) {
    border-inline-start-width: 1px;
  }
}
</style>
