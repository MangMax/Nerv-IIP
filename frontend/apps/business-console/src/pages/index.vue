<script setup lang="ts">
import { computed } from 'vue'
import { BellRingIcon, ListChecksIcon, RefreshCwIcon, ShieldAlertIcon } from '@lucide/vue'
import { NvButton, NvCard, NvPageHeader } from '@nerv-iip/ui'
import { notificationTitle } from '@/components/notifications/notificationFormatters'
import BusinessLayout from '@/layouts/BusinessLayout.vue'
import WorkbenchDomainTiles from '@/components/workbench/WorkbenchDomainTiles.vue'
import type { WorkbenchDomainTile } from '@/components/workbench/WorkbenchDomainTiles.vue'
import WorkbenchFocusCard from '@/components/workbench/WorkbenchFocusCard.vue'
import type { WorkbenchFocusItem } from '@/components/workbench/WorkbenchFocusCard.vue'
import { BUSINESS_DOMAINS, WORKBENCH_DOMAIN_ID, sideNavForDomain } from '@/navigation'
import { BUSINESS_DOMAIN_PERMISSIONS } from '@/permissions'
import { useAuthStore } from '@/stores/auth'
import { useBusinessWorkbenchSummary } from '@/composables/ops/useBusinessWorkbench'
import { useMasterDataDisplayNames } from '@/composables/master-data/useMasterDataDisplayNames'
import type {
  BusinessConsoleWorkbenchAlertItem,
  BusinessConsoleWorkbenchMessageItem,
  BusinessConsoleWorkbenchTodoItem,
} from '@nerv-iip/api-client'

definePage({
  meta: {
    requiresAuth: true,
    title: '业务工作台',
    requiredPermissions: [...BUSINESS_DOMAIN_PERMISSIONS.workbench],
  },
})

const auth = useAuthStore()
const {
  alertItems,
  availableKpis,
  contextReady,
  messageItems,
  refreshWorkbenchSummary,
  summary,
  summaryError,
  summaryPending,
  todoItems,
} = useBusinessWorkbenchSummary()

// 工作台读面只回设备编码，中文设备名在设备台账里，按编码 join 出来。
const { resolveDevice, resolveDeviceCode } = useMasterDataDisplayNames({ devices: true })

const permissionCodes = computed(() => auth.principal?.permissionCodes ?? [])

const todosAvailable = computed(() => isAvailable(summary.value?.todos?.status))
const messagesAvailable = computed(() => isAvailable(summary.value?.messages?.status))
const alertsAvailable = computed(() => isAvailable(summary.value?.alerts?.status))

const todoTotal = computed(() => (todosAvailable.value ? (summary.value?.todos?.total ?? 0) : 0))
const messageTotal = computed(() =>
  messagesAvailable.value ? (summary.value?.messages?.total ?? 0) : 0,
)
const messageUnread = computed(() =>
  messagesAvailable.value ? (summary.value?.messages?.unread ?? 0) : 0,
)
const alertTotal = computed(() => (alertsAvailable.value ? (summary.value?.alerts?.total ?? 0) : 0))
const alertCritical = computed(() =>
  alertsAvailable.value ? (summary.value?.alerts?.critical ?? 0) : 0,
)

/**
 * 三路来源各自的读面状态。**「取不到」「没接入」「真的是 0」是三件事**，页面必须分开表达：
 * 曾踩坑——`isAvailable` 把「未接入 / 无权限 / 暂不可用」一律折成 0 计入合计，页头与环图
 * 于是给出假读数，行动卡还照样写着「设备当前运行正常」。
 *
 * 另外注意：业务上下文未就绪时 `enabled: false`，pinia-colada 的 `asyncStatus` 停在
 * `idle`，`isLoading` 为 **false**——「压根没查」不会被 `summaryPending` 兜住，必须靠
 * `contextReady` 单独识别，否则会被当成「查过了、是 0」。
 */
// 只有「没就绪 **且** 手上确实没有摘要」才算未查询；已拿到结果就按实际数据走。
const summaryUnscoped = computed(() => !contextReady.value && summary.value === undefined)
const summaryFailed = computed(() => !summaryPending.value && summaryError.value != null)

const UNSCOPED_HINT = '尚未选择业务范围，工作台还没有发起查询——请先在顶部选择。'

function focusSourceState(available: boolean, name: string) {
  if (summaryFailed.value) {
    return { error: summaryError.value, unavailable: false, unavailableHint: undefined }
  }
  if (summaryUnscoped.value) {
    return { error: undefined, unavailable: true, unavailableHint: UNSCOPED_HINT }
  }
  return {
    error: undefined,
    unavailable: !available,
    unavailableHint: `${name}来源未接入或当前账号无权查看，工作台无法统计这一路，请联系管理员确认接入状态。`,
  }
}

const todoCardState = computed(() => focusSourceState(todosAvailable.value, '待办'))
const messageCardState = computed(() => focusSourceState(messagesAvailable.value, '消息'))
const alertCardState = computed(() => focusSourceState(alertsAvailable.value, '设备预警'))

/**
 * 首屏总量：只累加**当前可用**的来源；不可用的一路记 `null` 并被排除，绝不折成 0 进合计。
 * 一路可用来源都没有时整体为 `null`，页头与环图一律显 `—`。
 */
const pendingContributions = computed<(number | null)[]>(() =>
  summaryFailed.value || summaryUnscoped.value
    ? [null, null, null]
    : [
        todosAvailable.value ? todoTotal.value : null,
        messagesAvailable.value ? messageUnread.value : null,
        alertsAvailable.value ? alertTotal.value : null,
      ],
)

const pendingTotal = computed<number | null>(() => {
  const values = pendingContributions.value.filter((value): value is number => value !== null)
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) : null
})

/** 有多少路"没算进来"——大于 0 时任何合计读数都只是部分事实，必须在文案里注明。 */
const missingSourceCount = computed(
  () => pendingContributions.value.filter((value) => value === null).length,
)

/** 页头读数：加载中不出数，取不到就直说取不到，部分缺失就注明是部分。 */
const pendingHeadline = computed(() => {
  if (summaryPending.value) return undefined
  if (summaryFailed.value) return '待处理数量取不到'
  if (pendingTotal.value === null) return '待处理数量暂不可用'
  return missingSourceCount.value > 0
    ? `${pendingTotal.value} 项待处理（另有 ${missingSourceCount.value} 路取不到）`
    : `${pendingTotal.value} 项待处理`
})

const displayedKpis = computed(() =>
  availableKpis.value
    .filter((kpi) => kpi.value != null)
    .map((kpi) => {
      const key = normalize(kpi.key)
      const preset = KPI_PRESENTATION[key]
      return {
        key: `${kpi.source}-${key}`,
        label: preset?.label ?? chineseOrFallback(kpi.label, '业务指标'),
        value: kpi.value,
        unit: preset?.unit,
      }
    }),
)

const todoFocusItems = computed<WorkbenchFocusItem[]>(() =>
  todoItems.value.map((item) => ({
    key: `${normalize(item.source)}-${normalize(item.itemId)}`,
    primary: todoLabel(item),
    secondary: todoMeta(item),
  })),
)

const messageFocusItems = computed<WorkbenchFocusItem[]>(() =>
  messageItems.value.map((item) => ({
    key: normalize(item.messageId),
    primary: readableCode(item.resourceId) || messageLabel(item),
    secondary: messageMeta(item),
  })),
)

const alertFocusItems = computed<WorkbenchFocusItem[]>(() =>
  alertItems.value.map((item) => ({
    key: normalize(item.alarmEventId),
    primary: alertLabel(item),
    secondary: alertMeta(item),
  })),
)

/**
 * 业务域磁贴：落点取该域中当前角色**第一个有权限**的页面；一个可进入页面都没有的域
 * 直接不出现（前端可见性与网关授权保持一致，不留点进去 403 的入口）。
 */
const domainTiles = computed<WorkbenchDomainTile[]>(() =>
  BUSINESS_DOMAINS.filter((domain) => domain.id !== WORKBENCH_DOMAIN_ID)
    .map((domain) => {
      const items = sideNavForDomain(domain.id, permissionCodes.value).flatMap(
        (group) => group.items,
      )
      const first = items[0]
      const to = first ? (typeof first.to === 'string' ? first.to : (first.to.path ?? '')) : ''

      return {
        id: domain.id,
        title: domain.title,
        icon: domain.icon,
        moduleCount: items.length,
        to,
      }
    })
    .filter((tile) => tile.moduleCount > 0 && tile.to.length > 0),
)

/** facade KPI key → 业务展示口径。未登记的 key 按 facade 标签原样展示，不硬编码兜底。 */
const KPI_PRESENTATION: Record<string, { label: string; unit: string }> = {
  openNcrs: { label: '未关闭质量异常', unit: '项' },
  releasedWorkOrders: { label: '已下达工单', unit: '张' },
}

function isAvailable(status: string | null | undefined) {
  return normalize(status).toLowerCase() === 'available'
}

function normalize(value: string | null | undefined) {
  return value?.trim() ?? ''
}

/** 只在文本含中文时采用，否则退回占位——不把后端英文 label 直接印上屏。 */
function chineseOrFallback(value: string | null | undefined, fallback: string) {
  const text = normalize(value)
  return text && /[一-鿿]/.test(text) ? text : fallback
}

function sourceLabel(source: string | null | undefined) {
  const labels: Record<string, string> = {
    BusinessApproval: '审批',
    BusinessInventory: '库存管理',
    BusinessMES: '制造执行',
    BusinessQuality: '质量管理',
    IndustrialTelemetry: '设备预警',
    Notification: '通知复核',
  }

  const key = normalize(source)
  return labels[key] ?? '业务来源'
}

/**
 * 条目状态（待办 / 消息自己的生命周期）。这里刻意不复用「来源接入状态」那套词表——
 * 曾踩坑：两者共用一张表时 `unread` / `pending` 全部落进兜底，真机上每条消息都写着
 * "待确认"。认不出的状态返回空串，由调用处丢弃，绝不编一个词糊上去。
 */
function itemStatusLabel(status: string | null | undefined) {
  const labels: Record<string, string> = {
    acknowledged: '已确认',
    approved: '已通过',
    completed: '已完成',
    open: '待处理',
    pending: '待处理',
    read: '已读',
    rejected: '已驳回',
    unread: '未读',
  }

  return labels[normalize(status).toLowerCase()] ?? ''
}

/**
 * 只有**人读**编码才配上条目主行。facade 的 referenceId / resourceId 可能是内部
 * GUID（真机实测：审批链消息的 resourceId 就是 GUID），那种值一律不进 UI。
 */
const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function readableCode(value: string | null | undefined) {
  const code = normalize(value)
  return code && !GUID_PATTERN.test(code) ? code : ''
}

function resourceLabel(resourceType: string | null | undefined) {
  const labels: Record<string, string> = {
    'approval-chain': '审批流转',
    'inventory-count': '盘点任务',
    'purchase-order': '采购单据',
    'quality-ncr': '质量异常',
    'work-order': '生产工单',
  }

  return labels[normalize(resourceType).toLowerCase()] ?? ''
}

const hasNotificationTodos = computed(() =>
  todoItems.value.some((item) => item.source === 'Notification'),
)
const showApprovalLink = computed(
  () =>
    !hasNotificationTodos.value ||
    todoItems.value.some((item) => item.source === 'BusinessApproval'),
)

function todoLabel(item: BusinessConsoleWorkbenchTodoItem) {
  const code = readableCode(item.referenceId)
  if (normalize(item.source) === 'Notification') {
    const shortId = normalize(item.itemId).slice(-8)
    return (
      notificationTitle(normalize(item.notificationTitle)) ||
      ['通知复核', shortId].filter(Boolean).join(' · ')
    )
  }
  const typeLabels: Record<string, string> = {
    'inventory-count': '盘点任务',
    'purchase-order': '采购单据',
    quality: '质量处置',
  }
  const type = typeLabels[normalize(item.itemType)] ?? '待办事项'
  return code || type
}

function todoMeta(item: BusinessConsoleWorkbenchTodoItem) {
  const parts = [sourceLabel(item.source), itemStatusLabel(item.status)]
  if (item.dueAtUtc) {
    parts.push(`到期 ${formatDateTime(item.dueAtUtc)}`)
  }
  return parts.filter(Boolean).join(' · ')
}

function messageLabel(item: BusinessConsoleWorkbenchMessageItem) {
  return resourceLabel(item.resourceType) || `${severityLabel(item.severity)}消息`
}

function messageMeta(item: BusinessConsoleWorkbenchMessageItem) {
  const parts = [severityLabel(item.severity), itemStatusLabel(item.status)]
  if (item.createdAtUtc) {
    parts.push(formatDateTime(item.createdAtUtc))
  }
  return parts.filter(Boolean).join(' · ')
}

function alertLabel(item: BusinessConsoleWorkbenchAlertItem) {
  const id = normalize(item.deviceAssetId)
  const name = resolveDevice(id)
  const codeLabel = resolveDeviceCode(id) || readableCode(id)
  const device = [...new Set([name, codeLabel].filter(Boolean))].join(' ') || '设备'
  // 报警码的中文描述要由遥测读面下发（前端没有报警码名录），这里如实显示原码。
  const code = normalize(item.alarmCode) || '报警'
  return `${device} · ${code}`
}

function alertMeta(item: BusinessConsoleWorkbenchAlertItem) {
  const parts = [severityLabel(item.severity)]
  if (item.raisedAtUtc) {
    parts.push(formatDateTime(item.raisedAtUtc))
  }
  return parts.filter(Boolean).join(' · ')
}

function severityLabel(severity: string | null | undefined) {
  const labels: Record<string, string> = {
    critical: '紧急',
    error: '严重',
    info: '提示',
    warning: '预警',
  }

  return labels[normalize(severity).toLowerCase()] ?? '业务'
}

function formatDateTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return ''
  }

  return new Intl.DateTimeFormat('zh-CN', {
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    month: '2-digit',
  }).format(date)
}
</script>

<template>
  <BusinessLayout>
    <NvPageHeader
      title="业务工作台"
      :breadcrumbs="[{ label: '数字化工作台' }]"
      :count="pendingHeadline"
    >
      <template #actions>
        <NvButton
          size="sm"
          type="button"
          variant="outline"
          :disabled="summaryPending"
          @click="refreshWorkbenchSummary"
        >
          <RefreshCwIcon aria-hidden="true" />
          刷新
        </NvButton>
      </template>
    </NvPageHeader>

    <NvCard
      v-if="summaryError && !summaryPending"
      class="flex items-center justify-between gap-4 border-destructive/30 bg-destructive/[0.04] px-5 py-4"
      role="alert"
    >
      <div>
        <p class="text-sm font-medium text-destructive-strong">工作台摘要读取失败</p>
        <p class="mt-1 text-sm text-muted-foreground">请重试以更新待办、消息和设备预警。</p>
      </div>
      <NvButton size="sm" type="button" variant="outline" @click="refreshWorkbenchSummary">
        <RefreshCwIcon aria-hidden="true" />
        重试
      </NvButton>
    </NvCard>

    <section class="grid gap-3" aria-label="工作队列">
      <WorkbenchFocusCard
        title="待办"
        :icon="ListChecksIcon"
        tone="warning"
        :count="todoTotal"
        unit="项"
        :items="todoFocusItems"
        :pending="summaryPending"
        :error="todoCardState.error"
        :unavailable="todoCardState.unavailable"
        :unavailable-hint="todoCardState.unavailableHint"
        empty-title="待办已清空"
        empty-hint="新的审批或通知复核任务会出现在这里。"
        :to="showApprovalLink ? '/approval' : undefined"
        action-label="查看审批待办"
        @retry="refreshWorkbenchSummary"
      />

      <WorkbenchFocusCard
        title="消息"
        :icon="BellRingIcon"
        tone="brand"
        :count="messageUnread"
        unit="条未读"
        :badge="messageTotal > messageUnread ? `共 ${messageTotal} 条` : undefined"
        :items="messageFocusItems"
        :pending="summaryPending"
        :error="messageCardState.error"
        :unavailable="messageCardState.unavailable"
        :unavailable-hint="messageCardState.unavailableHint"
        empty-title="没有未读消息"
        empty-hint="有新的业务通知时会第一时间出现在这里。"
        @retry="refreshWorkbenchSummary"
      />

      <WorkbenchFocusCard
        title="设备预警"
        :icon="ShieldAlertIcon"
        :tone="alertCritical > 0 ? 'danger' : 'neutral'"
        :count="alertTotal"
        unit="条"
        :badge="alertCritical > 0 ? `紧急 ${alertCritical}` : undefined"
        :items="alertFocusItems"
        :pending="summaryPending"
        :error="alertCardState.error"
        :unavailable="alertCardState.unavailable"
        :unavailable-hint="alertCardState.unavailableHint"
        empty-title="没有未解除的设备预警"
        empty-hint="一旦有设备报出异常就会立刻出现在这里。"
        to="/equipment/alarms"
        action-label="查看设备报警"
        @retry="refreshWorkbenchSummary"
      />
    </section>

    <dl
      v-if="displayedKpis.length && !summaryFailed && !summaryPending"
      aria-label="跨域指标"
      class="flex flex-wrap gap-x-8 gap-y-2 border-y py-3 text-sm"
    >
      <div v-for="metric in displayedKpis" :key="metric.key" class="flex items-baseline gap-2">
        <dt class="text-muted-foreground">{{ metric.label }}</dt>
        <dd class="font-semibold tabular-nums">{{ metric.value }} {{ metric.unit }}</dd>
      </div>
    </dl>
    <WorkbenchDomainTiles :tiles="domainTiles" />
  </BusinessLayout>
</template>
