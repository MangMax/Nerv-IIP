<script setup lang="ts">
import { queryFilterField } from '@/composables/shared/documentFilterFields'
import { usePermission } from '@/composables/usePermission'
import { BUSINESS_PERMISSION_CODES as P } from '@/permissions'
import type { NvDataTableColumn } from '@nerv-iip/ui'
import { useMesLineSideInventoryBalances, useMesMaterialIssueRequests } from '@/composables/mes'
import LineSideInventoryBalancesPanel from '@/components/mes/LineSideInventoryBalancesPanel.vue'
import {
  mesMaterialIssueStatusOptions,
  useMesReferenceLabels,
} from '@/composables/mes/useMesReferenceLabels'
import { useMesDisplayNames } from '@/composables/mes/useMesDisplayNames'
import { usePagedList } from '@/composables/shared/usePagedList'
import BusinessLayout from '@/layouts/BusinessLayout.vue'
import {
  NvButton,
  NvDataTable,
  NvPageHeader,
  NvSelect,
  NvSelectContent,
  NvSelectItem,
  NvSelectTrigger,
  NvSelectValue,
  NvStatusBadge,
  NvToolbar,
} from '@nerv-iip/ui'
import { ArrowUpRightIcon, RefreshCwIcon } from '@lucide/vue'
import { computed, shallowRef, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { inlineErrorMessage } from '@/utils/notify'

definePage({
  meta: {
    requiresAuth: true,
    title: '领料与齐套',
    requiredPermissions: ['business.mes.materials.read'],
  },
})

const {
  sorts,
  filters,
  materialIssueRequests,
  materialIssueRequestsError,
  materialIssueRequestsPending,
  materialIssueRequestsTotal,
  refreshMaterialIssueRequests,
} = useMesMaterialIssueRequests()
const {
  lineSideInventoryBalances,
  lineSideSorts,
  lineSideFilters,
  lineSideInventoryError,
  lineSideInventoryPage,
  lineSideInventoryPageCount,
  lineSideInventoryPageSize,
  lineSideInventoryPending,
  lineSideInventoryReady,
  lineSideInventoryTotal,
  goToLineSideInventoryPage,
  refreshLineSideInventory,
} = useMesLineSideInventoryBalances()
const { page, pageSize } = usePagedList(filters, {
  resetOn: [() => filters.status, () => filters.keyword],
})
const { resolveSku } = useMesDisplayNames()
const { statusLabel } = useMesReferenceLabels()
const router = useRouter()
const { can } = usePermission()
const canReadOutbound = computed(() => can(P.wmsShipmentsRead))
const statusFilter = shallowRef('all')

// 待收料：已下发但收料未齐的领料申请——驱动「催收料」动作（非机械计数，不冒充后端总量）。
const awaitingReceiptCount = computed(
  () =>
    materialIssueRequests.value.filter(
      (r) =>
        (r.status === 'Requested' || r.status === 'PartiallyReceived') && receiptShortfall(r) > 0,
    ).length,
)
const errorMessage = computed(() => inlineErrorMessage(materialIssueRequestsError.value))
watch(statusFilter, (value) => {
  filters.status = value === 'all' ? undefined : value
})

type RequestRow = (typeof materialIssueRequests)['value'][number]
const keyword = computed({
  get: () => filters.keyword ?? '',
  set: (value: string) => {
    filters.keyword = value || undefined
  },
})
const queryFilters = computed(() => [
  queryFilterField('keyword', '关键字', keyword),
  queryFilterField('status', '状态', statusFilter, 'all', mesMaterialIssueStatusOptions),
])
const columns: NvDataTableColumn<RequestRow>[] = [
  {
    key: 'requestId',
    sortable: true,
    header: '申请号',
    cellClass: 'font-medium',
    accessor: (r) => r.requestId ?? '无',
  },
  {
    key: 'workOrderId',
    sortable: true,
    header: '工单',
    accessor: (r) => r.workOrderNo ?? r.workOrderId ?? '无',
  },
  {
    key: 'materialId',
    sortable: true,
    header: '物料',
    accessor: (r) => resolveSku(r.materialCode ?? r.materialId) ?? '无',
  },
  { key: 'receivedQuantity', sortable: true, header: '已收量 / 申请量', width: 'w-44' },
  { key: 'status', sortable: true, header: '状态', width: 'w-24' },
  { key: 'wmsRequestId', sortable: true, header: '出库单', width: 'w-28' },
  { key: 'requestedAtUtc', sortable: true, header: '申请时间', width: 'w-44' },
]

// 收料缺口 = 应领 − 已收（缺口 > 0 表示尚未收齐）。
function receiptShortfall(row: RequestRow) {
  return Math.max(0, (row.requestedQuantity ?? 0) - (row.receivedQuantity ?? 0))
}
// 收料完成度（0–1），用于进度条宽度与够料/缺料的颜色区分。
function receiptRatio(row: RequestRow) {
  const requested = row.requestedQuantity ?? 0
  if (requested <= 0) return row.receivedQuantity != null ? 1 : 0
  return Math.min(1, Math.max(0, (row.receivedQuantity ?? 0) / requested))
}
function formatQuantity(value?: number | null) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(value ?? 0)
}
function formatDateTime(value?: string | null) {
  if (!value) return '未指定'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}
</script>

<template>
  <BusinessLayout>
    <NvPageHeader
      title="领料与齐套"
      :breadcrumbs="[{ label: '制造执行' }]"
      :count="`${materialIssueRequestsTotal} 条领料申请`"
    >
      <template #actions>
        <NvButton
          size="sm"
          type="button"
          variant="outline"
          :disabled="materialIssueRequestsPending"
          @click="refreshMaterialIssueRequests"
        >
          <RefreshCwIcon aria-hidden="true" />
          刷新
        </NvButton>
      </template>
    </NvPageHeader>

    <div
      v-if="
        !materialIssueRequestsPending && !materialIssueRequestsError && awaitingReceiptCount > 0
      "
      class="flex flex-wrap items-center gap-2 text-sm"
    >
      <span>本页有 {{ awaitingReceiptCount }} 单领料申请尚未收齐</span>
      <NvButton
        v-if="canReadOutbound"
        size="sm"
        variant="link"
        @click="router.push({ path: '/wms/outbound' })"
        >去仓库跟催</NvButton
      >
    </div>

    <NvDataTable
      v-model:sorts="sorts"
      @update:sorts="page = 1"
      :client-sort="false"
      :query-filters="queryFilters"
      manual
      :page="page"
      :page-size="pageSize"
      :total-items="materialIssueRequestsTotal"
      @update:page="page = $event"
      @update:page-size="(v) => (pageSize = String(v))"
      :columns="columns"
      :rows="materialIssueRequests"
      row-key="requestId"
      :loading="materialIssueRequestsPending"
      :error="materialIssueRequestsError"
      :error-message="errorMessage"
      :searchable="false"
      preference-key="business-console.mes.materials"
      :empty-message="
        filters.keyword || filters.status
          ? '没有符合条件的领料申请。'
          : '暂无领料申请。可从工单详情发起领料，在这里跟踪申请量与已收量。'
      "
      @retry="refreshMaterialIssueRequests"
    >
      <template #toolbar-start>
        <NvToolbar v-model:search="keyword" search-placeholder="搜索申请号、工单、物料或批次">
          <template #filters>
            <NvSelect v-model="statusFilter">
              <NvSelectTrigger class="h-9 w-32" aria-label="领料状态"
                ><NvSelectValue
              /></NvSelectTrigger>
              <NvSelectContent>
                <NvSelectItem
                  v-for="option in mesMaterialIssueStatusOptions"
                  :key="option.value"
                  :value="option.value"
                  >{{ option.label }}</NvSelectItem
                >
              </NvSelectContent>
            </NvSelect>
          </template>
        </NvToolbar>
      </template>
      <template #cell-receivedQuantity="{ row }">
        <div class="flex flex-col gap-1">
          <span class="text-sm tabular-nums">
            已收 {{ formatQuantity(row.receivedQuantity) }} / 申请
            {{ formatQuantity(row.requestedQuantity) }}
          </span>
          <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="presentation">
            <div
              class="h-full rounded-full transition-all"
              :class="receiptShortfall(row) > 0 ? 'bg-warning' : 'bg-success'"
              :style="{ width: `${Math.round(receiptRatio(row) * 100)}%` }"
            />
          </div>
        </div>
      </template>
      <template #cell-status="{ row }">
        <NvStatusBadge :value="row.status" :label="statusLabel(row.status)" />
      </template>
      <template #cell-wmsRequestId="{ row }">
        <p v-if="row.wmsRequestId" class="text-sm">已下发 · {{ row.wmsRequestId }}</p>
        <p v-else class="text-sm text-muted-foreground">未下发</p>
        <RouterLink
          v-if="canReadOutbound && row.wmsRequestId"
          class="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
          :to="{ path: '/wms/outbound', query: { keyword: row.wmsRequestId } }"
        >
          查看出库
          <ArrowUpRightIcon class="size-3.5" aria-hidden="true" />
        </RouterLink>
      </template>
      <template #cell-requestedAtUtc="{ row }">{{ formatDateTime(row.requestedAtUtc) }}</template>
    </NvDataTable>

    <LineSideInventoryBalancesPanel
      v-model:sorts="lineSideSorts"
      :filters="lineSideFilters"
      :items="lineSideInventoryBalances"
      :page="lineSideInventoryPage"
      :page-count="lineSideInventoryPageCount"
      :page-size="lineSideInventoryPageSize"
      :total="lineSideInventoryTotal"
      :pending="lineSideInventoryPending"
      :error="lineSideInventoryError"
      :ready="lineSideInventoryReady"
      @update-page="goToLineSideInventoryPage"
      @refresh="refreshLineSideInventory"
    />
  </BusinessLayout>
</template>
