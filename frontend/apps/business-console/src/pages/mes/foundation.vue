<script setup lang="ts">
import type { BusinessConsoleMesReadinessArea } from '@nerv-iip/api-client'
import type { NvDataTableColumn } from '@nerv-iip/ui'
import { useMesFoundationReadiness } from '@/composables/mes'
import {
  useMesMaterialVersionCatalog,
  useProductionScopeCatalog,
} from '@/composables/mes/useMesPickerCatalog'
import { labelFor, MES_READINESS_AREA_LABELS } from '@/data/businessLabels'
import BusinessLayout from '@/layouts/BusinessLayout.vue'
import {
  NvButton,
  NvDataTable,
  NvEntityPicker,
  NvField,
  NvFieldGroup,
  NvFieldLabel,
  NvPageHeader,
  NvStatusBadge,
} from '@nerv-iip/ui'
import { RefreshCwIcon } from '@lucide/vue'
import { computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import FoundationIssues from '@/components/mes/FoundationIssues.vue'
import { BUSINESS_PERMISSION_CODES as P } from '@/permissions'
import { useAuthStore } from '@/stores/auth'
import { inlineErrorMessage, isForbiddenError } from '@/utils/notify'

definePage({
  meta: {
    requiresAuth: true,
    title: '生产准备检查',
    requiredPermissions: ['business.mes.foundation.read'],
  },
})

const route = useRoute()
const { filters, readiness, readinessError, readinessPending, refreshReadiness } =
  useMesFoundationReadiness()

// ── 检查范围（工厂 ▸ 产线 ▸ 工作中心 层级 / 物料 ▸ 生产版本 从属）────────────
// filters 上是 `string | undefined`（留空=全部），选择器要 `string`，这里做一层空串代理。
const {
  siteOptions,
  sitesPending,
  lineOptions,
  linesPending,
  workCenterOptions,
  workCentersPending,
} = useProductionScopeCatalog()
const {
  skuOptions,
  skusPending,
  skusError,
  refreshSkus,
  productionVersionOptions,
  productionVersionsPending,
} = useMesMaterialVersionCatalog()

const auth = useAuthStore()
const skusForbidden = computed(
  () =>
    !auth.principal?.permissionCodes?.includes(P.masterDataProductsRead) ||
    isForbiddenError(skusError.value),
)
const skuReadMessage = computed(() => {
  if (skusForbidden.value) return '当前角色没有物料读取权限，请联系管理员确认岗位授权。'
  return skusError.value
    ? inlineErrorMessage(skusError.value, '物料读取失败，请重试读取物料。')
    : ''
})

function scopeModel(
  field: 'siteCode' | 'lineCode' | 'workCenterCode' | 'skuId' | 'productionVersionId',
) {
  return computed({
    get: () => filters[field] ?? '',
    set: (value: string) => {
      filters[field] = value.trim() ? value : undefined
    },
  })
}
const siteValue = scopeModel('siteCode')
const lineValue = scopeModel('lineCode')
const workCenterValue = scopeModel('workCenterCode')
const skuValue = scopeModel('skuId')
const productionVersionValue = scopeModel('productionVersionId')

const lineChoices = computed(() => lineOptions(siteValue.value))
const workCenterChoices = computed(() => workCenterOptions(siteValue.value, lineValue.value))
const productionVersionChoices = computed(() => productionVersionOptions(skuValue.value))

// 注册层级 watcher 前恢复整组范围，避免清掉合法子级。
for (const field of [
  'siteCode',
  'lineCode',
  'workCenterCode',
  'skuId',
  'productionVersionId',
] as const) {
  const value = route.query[field]
  if (typeof value === 'string') filters[field] = value
}

// 层级规则：上游一变，下游已选值立即作废（否则会留下「A 厂 + B 厂产线」这种不存在的组合）。
watch(siteValue, () => {
  lineValue.value = ''
  workCenterValue.value = ''
})
watch(lineValue, () => {
  workCenterValue.value = ''
})
watch(skuValue, () => {
  productionVersionValue.value = ''
})

const areas = computed(() => readiness.value?.areas ?? [])
const blockingIssues = computed(() => readiness.value?.blockingIssues ?? [])
const warningIssues = computed(() => readiness.value?.warningIssues ?? [])
const errorMessage = computed(() => inlineErrorMessage(readinessError.value))

// 区域码 → 中文（开工前各就绪来源）；未知码回退原值，不暴露裸码占位。
// 词表与生产驾驶舱共用一份（`@/data/businessLabels`），两页说法不会漂移。
function areaLabel(code?: string) {
  if (!code) return '未知区域'
  return labelFor(MES_READINESS_AREA_LABELS, code)
}

function statusMeta(status?: string): {
  label: string
  tone: 'success' | 'warning' | 'danger' | 'neutral'
} {
  const s = (status ?? '').toLowerCase()
  if (s === 'ready') return { label: '就绪', tone: 'success' }
  if (s === 'warning') return { label: '警告', tone: 'warning' }
  if (s === 'blocked') return { label: '阻塞', tone: 'danger' }
  return { label: status ?? '未知', tone: 'neutral' }
}
const readinessStatusPill = computed(() => {
  if (readinessError.value) return { label: '结论未取得', tone: 'neutral' as const }
  if (!readiness.value) return { label: '尚未检查', tone: 'neutral' as const }
  if (blockingIssues.value.length) return { label: '基础准备有阻塞', tone: 'danger' as const }
  if (warningIssues.value.length) return { label: '基础准备有提醒', tone: 'warning' as const }
  return { label: '基础准备就绪', tone: 'success' as const }
})

const columns: NvDataTableColumn<BusinessConsoleMesReadinessArea>[] = [
  {
    key: 'areaCode',
    header: '检查区域',
    cellClass: 'font-medium',
    width: 'w-40',
    filter: 'enum',
    accessor: (row) => areaLabel(row.areaCode),
  },
  {
    key: 'status',
    header: '状态',
    width: 'w-24',
    filter: 'enum',
    accessor: (row) => statusMeta(row.status).label,
  },
  { key: 'issues', header: '问题' },
]
</script>

<template>
  <BusinessLayout>
    <NvPageHeader
      title="生产准备检查"
      :breadcrumbs="[{ label: '制造执行' }]"
      :count="`${areas.length} 个检查区域`"
    >
      <template #actions>
        <NvButton
          size="sm"
          type="button"
          variant="outline"
          :disabled="readinessPending"
          @click="refreshReadiness"
        >
          <RefreshCwIcon aria-hidden="true" />
          重新检查
        </NvButton>
      </template>
    </NvPageHeader>

    <p class="text-sm text-muted-foreground">
      员工与技能、权限在工序检查中核验。工序能否开工仍以工序开工检查为准。
    </p>

    <div class="grid gap-3 rounded-lg border bg-card p-4">
      <NvFieldGroup class="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
        <NvField>
          <NvFieldLabel for="foundation-site">工厂</NvFieldLabel>
          <NvEntityPicker
            id="foundation-site"
            v-model="siteValue"
            :options="siteOptions"
            title="选择工厂"
            placeholder="全部"
            empty-text="暂无工厂，请先在基础数据维护"
            :loading="sitesPending"
            aria-label="工厂"
            clearable
          />
        </NvField>
        <NvField>
          <NvFieldLabel for="foundation-line">产线</NvFieldLabel>
          <NvEntityPicker
            id="foundation-line"
            v-model="lineValue"
            :options="lineChoices"
            title="选择产线"
            placeholder="全部"
            :empty-text="
              siteValue ? '所选工厂下暂无产线，请先在基础数据维护' : '暂无产线，请先在基础数据维护'
            "
            :loading="linesPending"
            aria-label="产线"
            clearable
          />
        </NvField>
        <NvField>
          <NvFieldLabel for="foundation-work-center">工作中心</NvFieldLabel>
          <NvEntityPicker
            id="foundation-work-center"
            v-model="workCenterValue"
            :options="workCenterChoices"
            title="选择工作中心"
            placeholder="全部"
            empty-text="所选范围下暂无工作中心，请先在基础数据维护"
            :loading="workCentersPending"
            aria-label="工作中心"
            clearable
          />
        </NvField>
        <NvField>
          <NvFieldLabel for="foundation-sku">物料</NvFieldLabel>
          <NvEntityPicker
            id="foundation-sku"
            v-model="skuValue"
            :options="skuOptions"
            title="选择物料"
            placeholder="全部"
            empty-text="暂无物料，请先在基础数据维护"
            :loading="skusPending"
            :disabled="skusForbidden || !!skusError"
            aria-label="物料"
            clearable
          />
          <p v-if="skuReadMessage" class="text-sm text-muted-foreground" role="status">
            {{ skuReadMessage }}
          </p>
          <NvButton
            v-if="skusError && !skusForbidden"
            type="button"
            variant="outline"
            size="sm"
            :disabled="skusPending"
            @click="refreshSkus"
            >重试读取物料</NvButton
          >
        </NvField>
        <NvField>
          <NvFieldLabel for="foundation-version">生产版本</NvFieldLabel>
          <NvEntityPicker
            id="foundation-version"
            v-model="productionVersionValue"
            :options="productionVersionChoices"
            title="选择生产版本"
            :placeholder="skuValue ? '全部' : '先选物料'"
            :disabled="!skuValue"
            empty-text="该物料暂无生产版本，请先在工程数据维护"
            :loading="productionVersionsPending"
            aria-label="生产版本"
            clearable
            :show-code="false"
          />
        </NvField>
      </NvFieldGroup>
    </div>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" aria-live="polite">
      <NvStatusBadge :label="readinessStatusPill.label" :tone="readinessStatusPill.tone" />
      <template v-if="readiness && !readinessError">
        <span v-if="blockingIssues.length">{{ blockingIssues.length }} 项阻塞</span>
        <span v-if="warningIssues.length">{{ warningIssues.length }} 项警告</span>
      </template>
    </div>

    <NvDataTable
      :columns="columns"
      :rows="areas"
      row-key="areaCode"
      :loading="readinessPending"
      :error="readinessError"
      :error-message="errorMessage"
      :searchable="false"
      preference-key="business-console.mes.foundation"
      empty-message="暂无检查结果。点「重新检查」按当前范围运行就绪检查。"
      @retry="refreshReadiness"
    >
      <template #cell-areaCode="{ row }">{{ areaLabel(row.areaCode) }}</template>
      <template #cell-status="{ row }">
        <NvStatusBadge :label="statusMeta(row.status).label" :tone="statusMeta(row.status).tone" />
      </template>
      <template #cell-issues="{ row }">
        <FoundationIssues :issues="row.issues ?? []" :filters="filters" />
      </template>
    </NvDataTable>
  </BusinessLayout>
</template>
