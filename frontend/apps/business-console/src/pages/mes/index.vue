<script setup lang="ts">
import type { NvDataTableColumn, NvMetricStripCell } from '@nerv-iip/ui'
import { readStateNote, readStateValue } from '@/composables/shared/businessReadState'
import {
  describeMesReadinessReason,
  mesWorkScopeKindLabel,
  useMesOperationTasks,
  useMesOverview,
} from '@/composables/mes'
import { labelFor, MES_READINESS_AREA_LABELS } from '@/data/businessLabels'
import BusinessLayout from '@/layouts/BusinessLayout.vue'
import { NvButton, NvDataTable, NvMetricStrip, NvPageHeader } from '@nerv-iip/ui'
import { ArrowRightIcon, RefreshCwIcon } from '@lucide/vue'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { inlineErrorMessage } from '@/utils/notify'
import { type MesStatusValue } from '@/composables/mes/useMesReferenceLabels'

definePage({
  meta: {
    requiresAuth: true,
    title: '生产驾驶舱',
    requiredPermissions: ['business.mes.overview.read'],
  },
})

const {
  blockers,
  counts,
  overview,
  overviewError,
  overviewPending,
  overviewState,
  pendingWork,
  refreshOverview,
} = useMesOverview()

// 这一页的结论（有没有阻塞、能不能放行）只有在真的读到数据时才成立。
// 读面失败 / 未读取时，`blockers` 是空数组、各项计数是 0——若照直渲染，屏幕就会对着车间管理者
// 断言「现场无阻塞」。所以本页所有数字与结论一律以 overviewState 为准，非 ready 一律显式说「取不到」。
const isReady = computed(() => overviewState.value === 'ready' && overview.value != null)
const stateNote = computed(() => readStateNote(overviewState.value))
const errorMessage = computed(() => inlineErrorMessage(overviewError.value))
// facade 回的 count key 是 kebab-case（work-orders / operation-tasks）。
// 曾按 PascalCase 取值，于是两个总量恒为 0、整个驾驶舱看着像没数据——
// 这里按「去分隔符 + 小写」归一化匹配，两种写法都认。
const workOrderCount = computed(() => countValue('work-orders'))
const operationTaskCount = computed(() => countValue('operation-tasks'))
const blockerCount = computed(() =>
  blockers.value.reduce((total, item) => total + (item.count ?? 0), 0),
)
const pendingWorkCount = computed(() =>
  pendingWork.value.reduce((total, item) => total + (item.count ?? 0), 0),
)

// 未取得全厂汇总时显示占位，读取状态在分组标题旁统一呈现。
function metricCell(
  key: string,
  label: string,
  value: number,
  unit: string,
  tone?: NvMetricStripCell['valueTone'],
): NvMetricStripCell {
  return {
    key,
    label,
    value: readStateValue(isReady.value ? 'ready' : 'loading', value),
    unit: isReady.value ? unit : undefined,
    valueTone: isReady.value ? tone : undefined,
  }
}
// 口径标注：这一条全是**全厂**总量（overview 读面不带作业范围、也不区分执行状态——
// 后端就是 WorkOrders / OperationTasks 的整表计数，含已完工已关闭）。
// 所以不能叫「在制」，也要和上面「我的班组」那块明确区分开，免得被当成同一口径读。
const overviewCells = computed<NvMetricStripCell[]>(() => [
  metricCell('work-orders', '全厂工单', workOrderCount.value, '张'),
  metricCell('operation-tasks', '全厂工序任务', operationTaskCount.value, '个', undefined),
  // 阻塞项与待办涨上去都是坏消息：箭头照实朝上，配色转红，别涂成绿的。
  metricCell(
    'blockers',
    '阻塞项',
    blockerCount.value,
    '项',
    blockerCount.value > 0 ? 'danger' : undefined,
  ),
  metricCell('pending', '待办', pendingWorkCount.value, '项'),
])

const showWorkOrdersLink = computed(() => isReady.value && blockerCount.value === 0)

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
async function refreshDashboard() {
  await Promise.all([
    refreshOverview(),
    ...myScopeQueries.map(({ query }) => query.refreshOperationTasks()),
  ])
}
const myScopeCells = computed<NvMetricStripCell[]>(() =>
  myScopeQueries.map(({ bucket, query }) => ({
    key: `my-${bucket.key}`,
    label: bucket.label,
    value: readStateValue(query.operationTasksState.value, query.operationTasksTotal.value),
    unit: query.operationTasksState.value === 'ready' ? '个' : undefined,
  })),
)

function blockerCountByArea(keywords: string[]) {
  return blockers.value.filter((i) =>
    keywords.some((k) => (i.areaCode ?? '').toLowerCase().includes(k)),
  ).length
}
const roleLanes = computed(() => [
  {
    role: '调度员',
    focus: '工单与派工',
    route: '/mes/work-orders',
    count: readStateValue(overviewState.value, workOrderCount.value),
  },
  {
    role: '班组长',
    focus: '工序执行',
    route: '/mes/operation-tasks',
    count: readStateValue(overviewState.value, operationTaskCount.value),
  },
  {
    role: '物料员',
    focus: '领料与齐套',
    route: '/mes/materials',
    count: readStateValue(overviewState.value, blockerCountByArea(['material'])),
  },
  {
    role: '质检/设备',
    focus: '异常与产能',
    route: '/mes/capacity',
    count: readStateValue(
      overviewState.value,
      blockerCountByArea(['quality', 'equipment', 'capacity']),
    ),
  },
])

// 角色码 → 一线称呼；facade 未来加新角色码时按原样显示，不吞掉。
const PENDING_ROLE_LABELS: Record<string, string> = {
  dispatcher: '调度员',
  planner: '计划员',
  supervisor: '班组长',
  operator: '操作员',
  material: '物料员',
  quality: '质检员',
  maintenance: '设备员',
  warehouse: '仓管员',
}
// facade 的 routeHint 是相对路径提示；只接受站内 /mes 路径，其余回落到工序执行。
function resolvePendingRoute(routeHint?: string | null) {
  const hint = (routeHint ?? '').trim()
  return hint.startsWith('/mes') ? hint : '/mes/operation-tasks'
}
const pendingWorkLabels: Record<string, string> = {
  'dispatch-operation-tasks': '工序派工',
  'report-production': '生产报工',
  'post-finished-goods-receipt': '完工入库',
}
const pendingWorkItems = computed(() =>
  pendingWork.value.map((item, index) => ({
    key: `${item.roleCode ?? 'role'}-${item.workType ?? 'work'}-${index}`,
    role: PENDING_ROLE_LABELS[(item.roleCode ?? '').toLowerCase()] ?? item.roleCode ?? '未指定角色',
    workType: pendingWorkLabels[item.workType ?? ''] ?? item.workType ?? '待办',
    count: item.count ?? 0,
    route: resolvePendingRoute(item.routeHint),
  })),
)

// 空态文案分四档：没读取 / 读取中 / 读取失败 / 确实读到了且为空。
// 只有最后一档才可以说「没有阻塞」。
const blockerEmptyMessage = computed(() => {
  if (overviewState.value === 'idle') return '尚未选择业务范围，未读取现场阻塞。'
  if (overviewState.value === 'loading') return '正在读取现场阻塞。'
  if (!isReady.value) return '尚未取得现场阻塞数据。'
  return '当前范围内没有阻塞记录。'
})
const pendingEmptyMessage = computed(() => {
  if (overviewState.value === 'idle') return '尚未选择业务范围，未读取待办。'
  if (overviewState.value === 'loading') return '正在读取按角色汇总的待办。'
  if (overviewState.value === 'error')
    return '待办获取失败，无法判断各角色是否有待办。请点右上角「刷新」重试。'
  if (!isReady.value) return '尚未取得待办数据。'
  return '当前没有待办。'
})

const blockerAreaLabels: Readonly<Record<string, string>> = {
  ...MES_READINESS_AREA_LABELS,
  'quality-hold': '质量与工艺',
  'capacity-schedule': '产能与排程',
  'material-kitting': '物料齐套',
  'material-receipt': '完工入库',
}
const blockerReasonLabels: Readonly<Record<string, string>> = {
  WORK_ORDER_ON_HOLD: '工单已挂起',
  SCHEDULE_INVALIDATED: '排程已失效',
  RECEIPT_POSTING_FAILED: '完工入库过账失败',
}

type BlockerRow = (typeof blockers)['value'][number]
const blockerColumns: NvDataTableColumn<BlockerRow>[] = [
  // 区域码词表与生产准备检查页共用；阻塞代码走 MES 就绪原因目录，取它的中文说法。
  {
    key: 'areaCode',
    header: '区域',
    width: 'w-28',
    accessor: (r) => labelFor(blockerAreaLabels, r.areaCode, '其他来源'),
  },
  {
    key: 'code',
    header: '阻塞原因',
    cellClass: 'font-medium',
    accessor: (r) => {
      const code = r.code ?? ''
      if (Object.hasOwn(blockerReasonLabels, code)) return blockerReasonLabels[code]
      const reason = describeMesReadinessReason(code)
      return reason.label && reason.label !== code ? reason.label : '其他阻塞'
    },
  },
  { key: 'message', header: '说明', accessor: (r) => r.message ?? '无说明' },
  { key: 'count', header: '数量', align: 'end', width: 'w-20' },
]

function normalizeCountKey(key?: string | null) {
  return (key ?? '').replace(/[-_\s]/g, '').toLowerCase()
}
function countValue(key: string) {
  const wanted = normalizeCountKey(key)
  return counts.value.find((item) => normalizeCountKey(item.key) === wanted)?.count ?? 0
}
</script>

<template>
  <BusinessLayout>
    <NvPageHeader title="生产驾驶舱" :breadcrumbs="[{ label: '制造执行' }]">
      <template #actions>
        <NvButton
          size="sm"
          type="button"
          variant="outline"
          :disabled="overviewPending"
          @click="refreshDashboard"
        >
          <RefreshCwIcon aria-hidden="true" />
          刷新
        </NvButton>
      </template>
    </NvPageHeader>

    <p
      v-if="overviewState === 'idle'"
      class="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground"
      role="alert"
    >
      尚未确定当前组织，现场数据未读取。
    </p>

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
    <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section class="grid min-w-0 gap-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-semibold">现场阻塞</h2>
          <RouterLink
            class="text-sm font-medium text-brand hover:underline"
            :to="showWorkOrdersLink ? '/mes/work-orders' : '/mes/capacity'"
          >
            {{ showWorkOrdersLink ? '进入工单与派工' : '查看异常与产能' }}
          </RouterLink>
        </div>
        <p v-if="overviewState === 'error'" class="text-sm text-destructive-strong">
          无法判断现场是否存在阻塞。
        </p>
        <NvDataTable
          :columns="blockerColumns"
          :rows="isReady ? blockers : []"
          :row-key="(r) => `${r.areaCode}-${r.code}`"
          :loading="overviewPending"
          :error="overviewError"
          :error-message="errorMessage"
          @retry="refreshOverview"
          :searchable="false"
          :column-settings="false"
          max-body-height="20rem"
          :empty-message="blockerEmptyMessage"
        >
          <template #cell-count="{ row }"
            ><span class="tabular-nums">{{ row.count ?? 0 }}</span></template
          >
        </NvDataTable>
      </section>
      <section class="grid min-w-0 gap-2">
        <h2 class="text-sm font-semibold">待办工作</h2>
        <div class="overflow-hidden rounded-lg border border-border bg-card">
          <div v-if="isReady && pendingWorkItems.length" class="divide-y">
            <RouterLink
              v-for="item in pendingWorkItems"
              :key="item.key"
              class="flex items-center justify-between gap-3 p-4 transition-colors hover:bg-muted/50"
              :to="{ path: item.route }"
            >
              <div class="flex min-w-0 flex-wrap items-baseline gap-x-3">
                <p class="text-sm font-semibold text-foreground">{{ item.workType }}</p>
                <p class="text-sm text-muted-foreground">{{ item.role }}</p>
              </div>
              <div class="flex items-center gap-3">
                <span class="text-lg font-semibold tabular-nums">{{ item.count }}</span>
                <ArrowRightIcon class="size-4 text-muted-foreground" aria-hidden="true" />
              </div>
            </RouterLink>
          </div>
          <p v-else class="px-4 py-6 text-sm text-muted-foreground">{{ pendingEmptyMessage }}</p>
        </div>
      </section>
    </div>
    <section class="grid gap-2" aria-label="全厂总量">
      <div class="flex flex-wrap items-baseline gap-x-3">
        <h2 class="text-sm font-semibold">全厂总量</h2>
        <span v-if="stateNote" class="text-sm text-muted-foreground">{{ stateNote }}</span>
      </div>
      <NvMetricStrip class="cockpit-metrics" :cells="overviewCells" />
    </section>
    <section class="grid gap-2">
      <h2 class="text-sm font-semibold">角色工作台</h2>
      <div
        class="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 xl:grid-cols-4"
      >
        <RouterLink
          v-for="lane in roleLanes"
          :key="lane.role"
          class="flex items-center justify-between gap-3 bg-card p-4 transition-colors hover:bg-muted"
          :to="{ path: lane.route }"
        >
          <div class="min-w-0">
            <p class="text-sm font-semibold text-foreground">{{ lane.role }}</p>
            <p class="text-sm text-muted-foreground">{{ lane.focus }}</p>
          </div>
          <div class="flex items-center gap-3">
            <span class="text-lg font-semibold tabular-nums">{{ lane.count }}</span>
            <ArrowRightIcon class="size-4 text-muted-foreground" aria-hidden="true" />
          </div>
        </RouterLink>
      </div>
    </section>
  </BusinessLayout>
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
