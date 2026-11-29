<script setup lang="ts">
import { queryFilterField } from '@/composables/shared/documentFilterFields'
import type { BusinessConsoleQualityItem } from '@nerv-iip/api-client'
import type { EntityPickerOption, NvDataTableColumn } from '@nerv-iip/ui'
import {
  NvButton,
  NvDataTable,
  NvEntityPicker,
  NvSelect,
  NvSelectContent,
  NvSelectItem,
  NvSelectTrigger,
  NvSelectValue,
  NvStatusBadge,
  NvToolbar,
} from '@nerv-iip/ui'
import { computed } from 'vue'

import { useQualityFirstArticleInspections } from '@/composables/quality/useBusinessQuality'
import { usePagedList } from '@/composables/shared/usePagedList'
import { inlineErrorMessage } from '@/utils/notify'

const props = defineProps<{
  skuOptions: EntityPickerOption[]
  skusPending: boolean
}>()
const emit = defineEmits<{
  'open-record': [recordId: string]
}>()

const {
  sorts,
  firstArticleRecords,
  firstArticleRecordsError,
  firstArticleRecordsPending,
  firstArticleRecordsTotal,
  recordFilters,
  refreshFirstArticleRecords,
} = useQualityFirstArticleInspections()
const { page, pageSize } = usePagedList(recordFilters, {
  resetOn: [
    sorts,
    () => recordFilters.skuCode,
    () => recordFilters.result,
    () => recordFilters.sourceType,
  ],
})

const errorMessage = computed(() => inlineErrorMessage(firstArticleRecordsError.value))
const resultModel = computed({
  get: () => recordFilters.result || 'all',
  set: (value: string) => {
    recordFilters.result = value === 'all' ? undefined : value
  },
})
function resetFilters() {
  recordFilters.sourceType = undefined
  recordFilters.skuCode = undefined
  recordFilters.result = undefined
  page.value = 1
}
defineExpose({ refresh: refreshFirstArticleRecords, resetFilters })
const sourceModel = computed({
  get: () => recordFilters.sourceType || 'all',
  set: (value: string) => {
    recordFilters.sourceType = value === 'all' ? undefined : value
  },
})
const sourceTypeOptions = [
  { value: 'all', label: '全部来源' },
  { value: 'first-article', label: '首件' },
  { value: 'receiving', label: '来料' },
  { value: 'operation', label: '过程（工序）' },
  { value: 'in-process', label: '过程检验' },
  { value: 'final', label: '终检' },
  { value: 'customer-return', label: '客户退货' },
  { value: 'maintenance', label: '维修' },
]
const resultOptions = [
  { value: 'all', label: '全部结果' },
  { value: 'passed', label: '合格' },
  { value: 'failed', label: '不合格' },
  { value: 'conditional-release', label: '让步放行' },
]
const skuModel = computed({
  get: () => recordFilters.skuCode ?? '',
  set: (value: string) => {
    recordFilters.skuCode = value || undefined
  },
})
const queryFilters = computed(() => [
  queryFilterField('sourceType', '来源', sourceModel, 'all', sourceTypeOptions),
  queryFilterField('sku', '物料', skuModel, '', props.skuOptions),
  queryFilterField('result', '结果', resultModel, 'all', resultOptions),
])
const columns: NvDataTableColumn<BusinessConsoleQualityItem>[] = [
  { key: 'code', header: '检验记录', cellClass: 'font-medium' },
  { key: 'skuCode', sortable: true, header: '物料' },
  { key: 'sourceDocumentId', sortable: true, header: '来源单据' },
  { key: 'status', sortable: true, header: '结果', width: 'w-28' },
  { key: 'batchNo', header: '批次 / 序列号' },
]

function recordIdOf(row: BusinessConsoleQualityItem) {
  return row.id?.trim() || row.code?.trim() || ''
}
</script>

<template>
  <section class="grid gap-3" aria-label="检验记录">
    <p v-if="errorMessage" class="text-sm text-destructive" role="alert">
      {{ errorMessage }}
    </p>

    <NvDataTable
      v-model:sorts="sorts"
      :query-filters="queryFilters"
      :client-sort="false"
      manual
      :page="page"
      :page-size="pageSize"
      :total-items="firstArticleRecordsTotal"
      :columns="columns"
      :rows="firstArticleRecords"
      :row-key="(row) => recordIdOf(row)"
      :loading="firstArticleRecordsPending"
      :searchable="false"
      preference-key="business-console.quality.first-article-inspection-records"
      empty-message="当前筛选下没有检验记录。"
      @update:page="page = $event"
      @update:page-size="(value) => (pageSize = String(value))"
    >
      <template #toolbar-start>
        <NvToolbar :show-search="false">
          <template #filters>
            <NvSelect v-model="sourceModel">
              <NvSelectTrigger class="w-36" aria-label="按来源筛选检验记录">
                <NvSelectValue placeholder="全部来源" />
              </NvSelectTrigger>
              <NvSelectContent>
                <NvSelectItem
                  v-for="option in sourceTypeOptions"
                  :key="option.value"
                  :value="option.value"
                  >{{ option.label }}</NvSelectItem
                >
              </NvSelectContent>
            </NvSelect>
            <NvEntityPicker
              v-model="recordFilters.skuCode"
              class="w-64"
              :options="skuOptions"
              :loading="skusPending"
              title="按物料筛选检验记录"
              placeholder="全部物料"
              clearable
              aria-label="按物料筛选检验记录"
            />
            <NvSelect v-model="resultModel">
              <NvSelectTrigger class="w-36" aria-label="按结果筛选检验记录">
                <NvSelectValue placeholder="全部结果" />
              </NvSelectTrigger>
              <NvSelectContent>
                <NvSelectItem
                  v-for="option in resultOptions"
                  :key="option.value"
                  :value="option.value"
                  >{{ option.label }}</NvSelectItem
                >
              </NvSelectContent>
            </NvSelect>
          </template>
        </NvToolbar>
      </template>
      <template #cell-code="{ row }">
        <NvButton
          v-if="recordIdOf(row)"
          type="button"
          variant="link"
          class="h-auto p-0 font-medium"
          @click="emit('open-record', recordIdOf(row))"
        >
          {{ row.code ?? row.id }}
        </NvButton>
        <span v-else>—</span>
      </template>
      <template #cell-status="{ row }">
        <NvStatusBadge :value="row.status" />
      </template>
      <template #cell-batchNo="{ row }">
        {{ [row.batchNo, row.serialNo].filter(Boolean).join(' / ') || '—' }}
      </template>
    </NvDataTable>
  </section>
</template>
