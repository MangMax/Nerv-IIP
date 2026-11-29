<script setup lang="ts">
import { queryFilterField } from '@/composables/shared/documentFilterFields'
import type { NvDataTableColumn } from '@nerv-iip/ui'
import { useMesCapacityImpacts } from '@/composables/mes'
import {
  mesCapacityStatusOptions,
  useMesReferenceLabels,
} from '@/composables/mes/useMesReferenceLabels'
import { describeEquipmentReason } from '@/composables/equipment/useBusinessEquipment'
import { useMasterDataDisplayNames } from '@/composables/master-data/useMasterDataDisplayNames'
import { useMesKeywordFilter } from '@/composables/mes/useMesKeywordFilter'
import { usePagedList } from '@/composables/shared/usePagedList'
import BusinessLayout from '@/layouts/BusinessLayout.vue'
import { BUSINESS_PERMISSION_CODES as P } from '@/permissions'
import { useAuthStore } from '@/stores/auth'
import { RouterLink } from 'vue-router'
import CodeWithNameCell from '@/components/business/CodeWithNameCell.vue'
import {
  NvButton,
  NvDataTable,
  NvInput,
  NvPageHeader,
  NvSelect,
  NvSelectContent,
  NvSelectItem,
  NvSelectTrigger,
  NvSelectValue,
  NvStatusBadge,
  NvToolbar,
} from '@nerv-iip/ui'
import { RefreshCwIcon } from '@lucide/vue'
import { computed, shallowRef, watch } from 'vue'
import { inlineErrorMessage } from '@/utils/notify'

definePage({
  meta: {
    requiresAuth: true,
    title: '产能影响',
    requiredPermissions: ['business.mes.capacity.read'],
  },
})

const {
  capacityImpacts,
  capacityImpactsError,
  capacityImpactsPending,
  capacityImpactsTotal,
  filters,
  sorts,
  refreshCapacityImpacts,
} = useMesCapacityImpacts()
const auth = useAuthStore()
const canReadDowntime = computed(() => auth.principal?.permissionCodes?.includes(P.mesDowntimeRead))
const { keyword } = useMesKeywordFilter(filters)
const { statusLabel } = useMesReferenceLabels()
const { page, pageSize } = usePagedList(filters, {
  resetOn: [() => filters.status, () => filters.keyword],
})
const statusFilter = shallowRef('all')

const openCount = computed(
  () => capacityImpacts.value.filter((item) => item.status?.toLowerCase() === 'open').length,
)
const errorMessage = computed(() => inlineErrorMessage(capacityImpactsError.value))
watch(statusFilter, (value) => {
  filters.status = value === 'all' ? undefined : value
})

// 产能影响读面只回工作中心 / 设备编码，中文名在主数据里，按编码 join 出来。
const { resolveDevice, resolveWorkCenter } = useMasterDataDisplayNames({
  devices: true,
  workCenters: true,
})

type ImpactRow = (typeof capacityImpacts)['value'][number]

function workCenterCode(row: ImpactRow) {
  return row.workCenterCode ?? row.workCenterId ?? ''
}
function workCenterName(row: ImpactRow) {
  return row.workCenterName ?? resolveWorkCenter(workCenterCode(row))
}
function deviceCode(row: ImpactRow) {
  return row.deviceAssetCode ?? row.deviceAssetId ?? ''
}
function deviceName(row: ImpactRow) {
  return row.deviceAssetName ?? resolveDevice(deviceCode(row))
}
/** 「名称 编码」纯文本，供排序 / 导出用；名录查不到就只有编码，不编名字。 */
function codeText(code: string, name: string | undefined, fallback: string) {
  if (!code) return fallback
  return name ? `${name} ${code}` : code
}

const queryFilters = computed(() => [
  queryFilterField('keyword', '关键字', keyword),
  queryFilterField('status', '状态', statusFilter, 'all', mesCapacityStatusOptions),
])

const columns: NvDataTableColumn<ImpactRow>[] = [
  {
    key: 'impactId',
    sortable: true,
    header: '影响编号',
    cellClass: 'font-medium',
    accessor: (r) => r.impactId ?? '无',
  },
  {
    key: 'workCenterId',
    sortable: true,
    header: '工作中心',
    accessor: (r) => codeText(workCenterCode(r), workCenterName(r), '无'),
  },
  {
    key: 'deviceAssetId',
    sortable: true,
    header: '设备',
    accessor: (r) => codeText(deviceCode(r), deviceName(r), '未指定'),
  },
  { key: 'status', sortable: true, header: '状态', width: 'w-24' },
  { key: 'effectiveFromUtc', sortable: true, header: '开始', width: 'w-44' },
  { key: 'effectiveToUtc', sortable: true, header: '结束', width: 'w-44' },
  {
    key: 'reasonCode',
    sortable: true,
    header: '原因',
    // 产能影响的原因来自设备不可用/停机口径（equipment.*），与设备页同一份说法；
    // 非标准码（工厂自定义文本）原样显示。
    accessor: (r) => (r.reasonCode ? describeEquipmentReason(r.reasonCode).label : '无'),
  },
]

function formatDateTime(value?: string | null) {
  if (!value) return '无'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}
</script>

<template>
  <BusinessLayout>
    <NvPageHeader
      title="产能影响"
      :breadcrumbs="[{ label: '制造执行' }]"
      :count="`${capacityImpactsTotal} 条影响`"
    >
      <template #actions>
        <NvButton v-if="canReadDowntime" size="sm" variant="outline" as-child>
          <RouterLink to="/mes/downtime">查看停机事件</RouterLink>
        </NvButton>
        <NvButton
          size="sm"
          type="button"
          variant="outline"
          :disabled="capacityImpactsPending"
          @click="refreshCapacityImpacts"
        >
          <RefreshCwIcon aria-hidden="true" />
          刷新
        </NvButton>
      </template>
    </NvPageHeader>

    <p
      v-if="!capacityImpactsError && !capacityImpactsPending && openCount > 0"
      class="text-sm font-medium text-destructive"
    >
      本页有 {{ openCount }} 条产能影响尚未恢复
    </p>

    <NvDataTable
      v-model:sorts="sorts"
      :client-sort="false"
      :query-filters="queryFilters"
      @update:sorts="page = 1"
      manual
      :page="page"
      :page-size="pageSize"
      :total-items="capacityImpactsTotal"
      @update:page="page = $event"
      @update:page-size="(v) => (pageSize = String(v))"
      :columns="columns"
      :rows="capacityImpacts"
      row-key="impactId"
      :loading="capacityImpactsPending"
      :error="capacityImpactsError"
      :error-message="errorMessage"
      :searchable="false"
      preference-key="business-console.mes.capacity"
      empty-message="暂无产能影响记录。"
      @retry="refreshCapacityImpacts"
    >
      <template #toolbar-start>
        <NvToolbar :show-search="false">
          <template #filters>
            <NvInput
              v-model="keyword"
              class="h-9 w-56"
              placeholder="工作中心 / 设备 / 原因"
              aria-label="搜索产能影响"
            />
            <NvSelect v-model="statusFilter">
              <NvSelectTrigger class="h-9 w-32" aria-label="影响状态"
                ><NvSelectValue
              /></NvSelectTrigger>
              <NvSelectContent>
                <NvSelectItem
                  v-for="option in mesCapacityStatusOptions"
                  :key="option.value"
                  :value="option.value"
                  >{{ option.label }}</NvSelectItem
                >
              </NvSelectContent>
            </NvSelect>
          </template>
        </NvToolbar>
      </template>
      <template #cell-workCenterId="{ row }">
        <CodeWithNameCell :code="workCenterCode(row)" :name="workCenterName(row)" fallback="无" />
      </template>
      <template #cell-deviceAssetId="{ row }">
        <CodeWithNameCell :code="deviceCode(row)" :name="deviceName(row)" fallback="未指定" />
      </template>
      <template #cell-status="{ row }">
        <NvStatusBadge :value="row.status" :label="statusLabel(row.status)" />
      </template>
      <template #cell-effectiveFromUtc="{ row }">{{
        formatDateTime(row.effectiveFromUtc)
      }}</template>
      <template #cell-effectiveToUtc="{ row }">{{ formatDateTime(row.effectiveToUtc) }}</template>
    </NvDataTable>
  </BusinessLayout>
</template>
