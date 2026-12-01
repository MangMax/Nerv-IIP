<script setup lang="ts">
import { documentFilterFields } from '@/composables/shared/documentFilterFields'
import type { BusinessConsoleWmsWcsTaskItem } from '@nerv-iip/api-client'
import type { NvDataTableColumn } from '@nerv-iip/ui'
import CarriedContextSummary from '@/components/business/CarriedContextSummary.vue'
import {
  labelFor,
  WCS_ADAPTER_TYPE_LABELS,
  WCS_TASK_STATUS_LABELS,
  wmsStatusTone,
} from '@/data/businessLabels'
import { hasBusinessContext } from '@/composables/shared/businessContextBinding'
import { useWmsWcsTasks } from '@/composables/wms'
import { usePagedList } from '@/composables/shared/usePagedList'
import BusinessLayout from '@/layouts/BusinessLayout.vue'
import { inlineErrorMessage, notifyOperationFailure, notifySuccess } from '@/utils/notify'
import {
  NvButton,
  NvDataTable,
  NvDialog,
  NvDialogClose,
  NvDialogContent,
  NvDialogDescription,
  NvDialogFooter,
  NvDialogHeader,
  NvDialogTitle,
  NvDropdownMenuItem,
  NvField,
  NvFieldDescription,
  NvFieldError,
  NvFieldGroup,
  NvFieldLabel,
  NvInput,
  NvSelect,
  NvSelectContent,
  NvSelectItem,
  NvSelectTrigger,
  NvSelectValue,
  NvPageHeader,
  NvRowActions,
  NvStatusBadge,
  NvToolbar,
} from '@nerv-iip/ui'
import { CheckCircle2Icon, RefreshCwIcon, SendIcon, XCircleIcon } from '@lucide/vue'
import { computed, reactive, shallowRef, watch } from 'vue'
import { RouterLink } from 'vue-router'

definePage({
  meta: {
    requiresAuth: true,
    title: 'WCS 任务',
    requiredPermissions: ['business.wms.automation.manage'],
  },
})

const {
  filters,
  sorts,
  wcsTasks,
  wcsTasksError,
  wcsTasksPending,
  wcsTasksTotal,
  refreshWcsTasks,
  dispatchWcs,
  dispatchWcsPending,
  failWcs,
  failWcsPending,
  completeWcs,
  completeWcsPending,
} = useWmsWcsTasks()
const { page, pageSize } = usePagedList(filters, {
  resetOn: [
    () => sorts?.value,
    () => filters.status,
    () => filters.externalTaskId,
    () => filters.warehouseTaskId,
  ],
})

const warehouseTaskDraft = shallowRef(filters.warehouseTaskId ?? '')
const warehouseIdPattern = /^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i
const invalidWarehouseTask = computed(() =>
  Boolean(
    warehouseTaskDraft.value.trim() && !warehouseIdPattern.test(warehouseTaskDraft.value.trim()),
  ),
)

function updateWarehouseTask(value: string | number) {
  warehouseTaskDraft.value = String(value)
  if (!invalidWarehouseTask.value)
    filters.warehouseTaskId = warehouseTaskDraft.value.trim() || undefined
}

watch(
  () => filters.warehouseTaskId,
  (value) => {
    warehouseTaskDraft.value = value ?? ''
  },
)

/**
 * 读错误只归列表区域。派发 / 标记失败 / 标记完成的失败一律走 toast，不并进这一条：
 * 两者共用一个变量时，「派发失败」会伪装成「列表加载失败」。
 */
const listErrorMessage = computed(() =>
  wcsTasksError.value
    ? `取不到设备任务列表，设备执行情况无法判断：${inlineErrorMessage(wcsTasksError.value)}`
    : '',
)

type Action = 'dispatch' | 'fail' | 'complete'
const openAction = shallowRef<Action | ''>('')
const pendingTask = shallowRef<WcsRow>()
const formError = shallowRef('')
const failForm = reactive({ failureCode: '', failureMessage: '' })
const completeForm = reactive<{ quantity: string | number }>({ quantity: '' })

const actionPending = computed(
  () => dispatchWcsPending.value || failWcsPending.value || completeWcsPending.value,
)

function openDialog(action: Action, row: WcsRow) {
  pendingTask.value = row
  formError.value = ''
  if (action === 'fail') {
    failForm.failureCode = ''
    failForm.failureMessage = ''
  } else if (action === 'complete') {
    // 累计完成数量默认带出计划数量：设备回执通常就是整单做完。
    completeForm.quantity = row.plannedQuantity === undefined ? '' : String(row.plannedQuantity)
  }
  openAction.value = action
}

// 重新下发原报文：任务身份与报文都由系统沿用，操作员只确认。
async function submitDispatch() {
  const task = pendingTask.value
  if (!task?.warehouseTaskId) return
  try {
    await dispatchWcs(task.warehouseTaskId, {
      adapterType: task.adapterType ?? '',
      externalTaskId: task.externalTaskId ?? '',
      expectedVersion: task.warehouseTaskVersion,
    })
    openAction.value = ''
    notifySuccess('已按原报文重新下发给设备')
  } catch (error) {
    notifyOperationFailure('重新下发失败', error, '重新下发失败，请稍后重试。')
  }
}

async function submitFail() {
  const id = pendingTask.value?.externalTaskId
  if (!id) return
  if (!failForm.failureCode.trim() || !failForm.failureMessage.trim()) {
    formError.value = '请填写失败代码与说明。'
    return
  }
  try {
    await failWcs(id, {
      failureCode: failForm.failureCode.trim(),
      failureMessage: failForm.failureMessage.trim(),
    })
    openAction.value = ''
    notifySuccess('已标记为失败')
  } catch (error) {
    notifyOperationFailure('标记为失败未成功', error, '标记失败未成功，请稍后重试。')
  }
}

async function submitComplete() {
  const task = pendingTask.value
  if (!task?.externalTaskId) return
  // 数字输入框回写的是数字，空着时是空串。
  const raw = String(completeForm.quantity).trim()
  const quantity = Number(raw)
  if (!raw || !(quantity > 0)) {
    formError.value = '请填写大于 0 的累计完成数量。'
    return
  }
  try {
    await completeWcs(task.externalTaskId, {
      completionPayloadJson: JSON.stringify({ actualQuantity: quantity }),
    })
    openAction.value = ''
    // 累计数量没到计划数量时，后端只记进度、任务仍在执行，不能说「已完成」。
    if (task.plannedQuantity !== undefined && quantity < task.plannedQuantity) {
      notifySuccess(`已记录进度，未完成：累计 ${quantity}，计划 ${task.plannedQuantity}`)
    } else {
      notifySuccess('设备任务已完成')
    }
  } catch (error) {
    notifyOperationFailure('标记完成失败', error, '标记完成失败，请稍后重试。')
  }
}

// 任务身份由所选行带出，只读展示。
const taskContextItems = computed(() => {
  const task = pendingTask.value
  if (!task) return []
  // 仓库任务只有 GUID（读面缺 taskNo），GUID 不上屏，这里就不摆这一行。
  return [
    { label: '外部任务号', value: task.externalTaskId },
    { label: '设备类型', value: adapterTypeLabel(task.adapterType) },
  ]
})
const completeContextItems = computed(() => [
  ...taskContextItems.value,
  { label: '计划数量', value: formatQuantity(pendingTask.value?.plannedQuantity) },
  { label: '已完成', value: formatQuantity(pendingTask.value?.executedQuantity) },
])
function formatQuantity(value?: number) {
  return value === undefined ? '—' : String(value)
}
/**
 * 数字口径：页头与「设备任务」KPI 一律用**服务端总数**；失败/执行中只能按当前页算，
 * 一律带「本页」前缀。读不到数（上下文未就绪 / 读取中 / 读失败）时显 `—` 并明说取不到，
 * 不断言 0，更不敢说「运行正常」——那是把故障伪装成一切正常。
 */
// 业务范围是否选定走全站唯一判定，不在页面里另写一份——判定分叉了，
// 「还没查」和「真的 0 条」很快又会混回同一个渲染。
const contextReady = computed(() => hasBusinessContext(filters))
const listReady = computed(
  () => contextReady.value && !wcsTasksError.value && !wcsTasksPending.value,
)
const headerCount = computed(() => {
  if (!contextReady.value) return '未选择业务范围'
  if (wcsTasksError.value) return '任务数取不到'
  if (wcsTasksPending.value) return '加载中'
  return `${wcsTasksTotal.value} 个任务`
})
// 只按当前状态算：重新下发后失败时间仍留在记录里，但任务已不在失败状态。
function isFailed(task: WcsRow) {
  return (task.status ?? '').toLowerCase() === 'failed'
}
function canRecordReceipt(task: WcsRow) {
  return Boolean(task.externalTaskId) && task.status?.toLowerCase() === 'dispatched'
}
const failedCount = computed(() => wcsTasks.value.filter(isFailed).length)
const runningCount = computed(
  () => wcsTasks.value.filter((t) => (t.status ?? '').toLowerCase() === 'dispatched').length,
)
type WcsRow = BusinessConsoleWmsWcsTaskItem
const columns: NvDataTableColumn<WcsRow>[] = [
  {
    key: 'externalTaskId',
    sortable: true,
    header: '外部任务号',
    cellClass: 'font-medium',
    accessor: (r) => r.externalTaskId ?? '无',
  },
  {
    key: 'adapterType',
    header: '设备类型',
    accessor: (r) => adapterTypeLabel(r.adapterType),
  },
  { key: 'status', sortable: true, header: '状态', width: 'w-28' },
  {
    key: 'attemptCount',
    header: '尝试次数',
    align: 'end',
    width: 'w-24',
    accessor: (r) => r.attemptCount ?? 0,
  },
  { key: 'failure', header: '失败原因' },
  {
    key: 'dispatchedAtUtc',
    sortable: true,
    header: '派发时间',
    accessor: (r) => formatDateTime(r.dispatchedAtUtc),
  },
  { key: 'actions', header: '操作', align: 'end', width: 'w-12' },
]

function rowKey(row: WcsRow) {
  return row.wcsTaskId ?? row.externalTaskId ?? 'WCS 任务'
}
/**
 * 适配器类型说人话。后端是自由文本技术标识（`agv` / `stacker-crane`），
 * 词表里有就只显中文设备名（技术标识对现场没有信息量，不并列展示）；
 * 没收录就退回技术标识，不编名字。
 */
function adapterTypeLabel(value?: string | null) {
  if (!value) return '无'
  const name = labelFor(WCS_ADAPTER_TYPE_LABELS, value, '')
  if (!name && import.meta.env.DEV) {
    console.warn(`[WCS] 词表缺失: ${value}，请补 businessLabels.ts 的 WCS_ADAPTER_TYPE_LABELS`)
  }
  return name || value
}
const taskStatuses = ['Dispatched', 'Completed', 'Failed', 'Cancelled'] as const
const statusFilter = computed({
  get: () => filters.status ?? 'all',
  set: (status: string) => {
    filters.status = status === 'all' ? undefined : status
    filters.skip = 0
  },
})
function statusLabel(value?: string | null) {
  return labelFor(WCS_TASK_STATUS_LABELS, value, '未知状态')
}
function formatDateTime(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}
</script>

<template>
  <BusinessLayout>
    <NvPageHeader title="WCS 任务" :breadcrumbs="[{ label: '仓储作业' }]" :count="headerCount">
      <template #actions>
        <NvButton
          size="sm"
          type="button"
          variant="outline"
          :disabled="wcsTasksPending"
          @click="refreshWcsTasks"
        >
          <RefreshCwIcon aria-hidden="true" />
          刷新
        </NvButton>
      </template>
    </NvPageHeader>

    <!-- 读失败 / 未选组织环境都由表格自己的三态呈现，绝不退化成「暂无设备任务」。 -->
    <NvDataTable
      v-model:sorts="sorts"
      :client-sort="false"
      :query-filters="
        documentFilterFields(
          filters,
          taskStatuses.map((value) => ({ value, label: statusLabel(value) })),
          ['externalTaskId', 'warehouseTaskId'],
        )
      "
      manual
      :page="page"
      :page-size="pageSize"
      :total-items="wcsTasksTotal"
      @update:page="page = $event"
      @update:page-size="(v) => (pageSize = String(v))"
      :columns="columns"
      :rows="wcsTasks"
      :row-key="rowKey"
      :loading="wcsTasksPending"
      :error="wcsTasksError"
      :error-message="listErrorMessage"
      :awaiting-scope="!contextReady"
      awaiting-scope-message="请先在顶部选择业务范围，再查看设备任务。"
      :searchable="false"
      preference-key="business-console.wms.wcs"
      empty-message="当前范围暂无设备任务。"
      @retry="refreshWcsTasks"
    >
      <template #toolbar-start>
        <NvToolbar :show-search="false">
          <template #filters>
            <NvInput
              v-model="filters.externalTaskId"
              class="h-9 w-40"
              placeholder="外部任务号"
              aria-label="外部任务号"
            />
            <div class="w-40">
              <NvInput
                :model-value="warehouseTaskDraft"
                class="h-9"
                placeholder="仓库任务 ID"
                aria-label="仓库任务 ID"
                :aria-invalid="invalidWarehouseTask || undefined"
                :aria-describedby="invalidWarehouseTask ? 'wcs-task-id-error' : undefined"
                @update:model-value="updateWarehouseTask"
              />
              <p
                v-if="invalidWarehouseTask"
                id="wcs-task-id-error"
                class="mt-1 text-xs text-destructive"
              >
                请输入完整的仓库任务 ID 以应用筛选。
              </p>
            </div>
            <NvSelect v-model="statusFilter">
              <NvSelectTrigger class="w-32" aria-label="任务状态"
                ><NvSelectValue
              /></NvSelectTrigger>
              <NvSelectContent>
                <NvSelectItem value="all">全部状态</NvSelectItem>
                <NvSelectItem v-for="status in taskStatuses" :key="status" :value="status">
                  {{ statusLabel(status) }}
                </NvSelectItem>
              </NvSelectContent>
            </NvSelect>
          </template>
        </NvToolbar>
      </template>
      <template #empty>
        <p class="text-sm font-medium">当前范围暂无设备任务</p>
        <p class="max-w-md text-sm text-muted-foreground">
          设备任务由上架或拣货作业下发后产生，可回到原作业查看进度。
        </p>
        <div class="flex gap-2">
          <NvButton size="sm" type="button" variant="outline" as-child>
            <RouterLink to="/wms/putaway">上架任务</RouterLink>
          </NvButton>
          <NvButton size="sm" type="button" variant="outline" as-child>
            <RouterLink to="/wms/picking">拣货任务</RouterLink>
          </NvButton>
        </div>
      </template>
      <!-- 设备类型是技术标识不是设备编码：词表命中就只显中文名（`agv` 这类原样并列没有信息量），
           没收录才退回原标识，仍不编造名字。 -->
      <template #cell-adapterType="{ row }">
        <span v-if="!row.adapterType" class="text-muted-foreground">无</span>
        <span v-else>{{ adapterTypeLabel(row.adapterType) }}</span>
      </template>
      <template #cell-status="{ row }"
        ><NvStatusBadge
          :value="row.status"
          :label="statusLabel(row.status)"
          :tone="wmsStatusTone(row.status)"
      /></template>
      <template #cell-failure="{ row }">
        <div v-if="isFailed(row)" class="flex flex-col gap-0.5">
          <span class="text-sm text-destructive">{{ row.failureCode ?? '失败' }}</span>
          <span v-if="row.failureMessage" class="text-xs text-muted-foreground">{{
            row.failureMessage
          }}</span>
        </div>
        <span v-else class="text-muted-foreground">无</span>
      </template>
      <template #cell-actions="{ row }">
        <NvRowActions :label="`WCS 任务操作 ${row.externalTaskId ?? ''}`">
          <NvDropdownMenuItem
            :disabled="
              !row.warehouseTaskId ||
              !row.externalTaskId ||
              !Number.isInteger(row.warehouseTaskVersion) ||
              !isFailed(row)
            "
            @click="openDialog('dispatch', row)"
          >
            <SendIcon aria-hidden="true" />
            重新下发
          </NvDropdownMenuItem>
          <NvDropdownMenuItem :disabled="!canRecordReceipt(row)" @click="openDialog('fail', row)">
            <XCircleIcon aria-hidden="true" />
            标记失败
          </NvDropdownMenuItem>
          <NvDropdownMenuItem
            :disabled="!canRecordReceipt(row)"
            @click="openDialog('complete', row)"
          >
            <CheckCircle2Icon aria-hidden="true" />
            标记完成
          </NvDropdownMenuItem>
        </NvRowActions>
      </template>
    </NvDataTable>
    <p
      v-if="listReady && wcsTasks.length"
      class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground"
    >
      <span>本页执行中 {{ runningCount }} 条</span>
      <span v-if="failedCount" class="text-destructive"
        >本页执行失败 {{ failedCount }} 条，需人工跟进。请在设备侧确认后重新下发。</span
      >
      <span v-else>本页无失败</span>
    </p>

    <NvDialog
      :open="openAction === 'dispatch'"
      @update:open="
        (v) => {
          if (!v) openAction = ''
        }
      "
    >
      <NvDialogContent>
        <NvDialogHeader>
          <NvDialogTitle>重新下发设备任务</NvDialogTitle>
          <NvDialogDescription>按原报文重新下发给设备，任务内容不变。</NvDialogDescription>
        </NvDialogHeader>
        <form class="grid gap-4" @submit.prevent="submitDispatch">
          <CarriedContextSummary label="下发对象" :items="taskContextItems" />
          <NvDialogFooter>
            <NvDialogClose as-child>
              <NvButton type="button" variant="outline">取消</NvButton>
            </NvDialogClose>
            <NvButton type="submit" :disabled="actionPending">确认重新下发</NvButton>
          </NvDialogFooter>
        </form>
      </NvDialogContent>
    </NvDialog>

    <NvDialog
      :open="openAction === 'fail'"
      @update:open="
        (v) => {
          if (!v) openAction = ''
        }
      "
    >
      <NvDialogContent>
        <NvDialogHeader>
          <NvDialogTitle>标记 WCS 任务失败</NvDialogTitle>
          <!-- 任务身份已在下方只读区呈现；此处仅供读屏播报。 -->
          <NvDialogDescription class="sr-only">
            外部任务 {{ pendingTask?.externalTaskId ?? '' }} 的失败登记。
          </NvDialogDescription>
        </NvDialogHeader>
        <form class="grid gap-4" @submit.prevent="submitFail">
          <CarriedContextSummary label="失败任务" :items="taskContextItems" />
          <NvFieldGroup>
            <NvField>
              <NvFieldLabel for="wcs-failure-code">失败代码</NvFieldLabel>
              <NvInput id="wcs-failure-code" v-model="failForm.failureCode" autocomplete="off" />
            </NvField>
            <NvField>
              <NvFieldLabel for="wcs-failure-message">失败说明</NvFieldLabel>
              <NvInput
                id="wcs-failure-message"
                v-model="failForm.failureMessage"
                autocomplete="off"
              />
            </NvField>
            <NvFieldError v-if="formError" :errors="[formError]" />
          </NvFieldGroup>
          <NvDialogFooter>
            <NvDialogClose as-child>
              <NvButton type="button" variant="outline">取消</NvButton>
            </NvDialogClose>
            <NvButton type="submit" variant="destructive" :disabled="actionPending"
              >标记失败</NvButton
            >
          </NvDialogFooter>
        </form>
      </NvDialogContent>
    </NvDialog>

    <NvDialog
      :open="openAction === 'complete'"
      @update:open="
        (v) => {
          if (!v) openAction = ''
        }
      "
    >
      <NvDialogContent>
        <NvDialogHeader>
          <NvDialogTitle>标记设备任务完成</NvDialogTitle>
          <!-- 任务身份已在下方只读区呈现；此处仅供读屏播报。 -->
          <NvDialogDescription class="sr-only">
            外部任务 {{ pendingTask?.externalTaskId ?? '' }} 的完成回执。
          </NvDialogDescription>
        </NvDialogHeader>
        <form class="grid gap-4" @submit.prevent="submitComplete">
          <CarriedContextSummary label="完成任务" :items="completeContextItems" />
          <NvFieldGroup>
            <NvField :data-invalid="Boolean(formError) || undefined">
              <NvFieldLabel for="wcs-completion">累计完成数量</NvFieldLabel>
              <NvInput
                id="wcs-completion"
                v-model="completeForm.quantity"
                type="number"
                min="0"
                step="any"
                inputmode="decimal"
                autocomplete="off"
              />
              <NvFieldDescription
                >填设备回报的累计数量；不足计划数量时只记录进度。</NvFieldDescription
              >
            </NvField>
            <NvFieldError v-if="formError" :errors="[formError]" />
          </NvFieldGroup>
          <NvDialogFooter>
            <NvDialogClose as-child>
              <NvButton type="button" variant="outline">取消</NvButton>
            </NvDialogClose>
            <NvButton type="submit" :disabled="actionPending">标记完成</NvButton>
          </NvDialogFooter>
        </form>
      </NvDialogContent>
    </NvDialog>
  </BusinessLayout>
</template>
