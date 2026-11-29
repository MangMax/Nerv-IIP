<script setup lang="ts">
import ConfirmAction from '@/components/console/ConfirmAction.vue'
import { consolePagePermissions } from '@/router/access'
import {
  NOTIFICATION_DLQ_STATUS_LABELS,
  notificationDlqStatusLabel,
} from '@/components/notifications/notificationFormatters'
import type { NotificationDeadLetterResponse } from '@nerv-iip/api-client'
import {
  useNotificationDeadLetters,
  type DeadLetterStatusFilter,
} from '@/composables/useNotificationDeadLetters'
import { useHasPermission } from '@/composables/usePermissions'
import DefaultLayout from '@/layouts/DefaultLayout.vue'
import {
  Button,
  NvInput,
  NvTextarea,
  NvSelect,
  NvSelectContent,
  NvSelectItem,
  NvSelectTrigger,
  NvSelectValue,
  NvPageHeader,
  toast,
} from '@nerv-iip/ui'
import { BanIcon, EyeIcon, PlayIcon, RefreshCwIcon, RotateCwIcon } from '@lucide/vue'
import { computed, ref, watch } from 'vue'

definePage({
  meta: {
    requiresAuth: true,
    requiredPermissions: consolePagePermissions['/notifications/dlq'],
    title: '死信队列',
  },
})

const {
  allError,
  consumerNameFilter,
  consoleContext,
  deadLetters,
  detailPending,
  eventTypeFilter,
  failedCount,
  ignore,
  ignorePending,
  listPending,
  listError,
  metricsPending,
  pendingCount,
  refreshDeadLetters,
  replay,
  replayBatchPending,
  replayFiltered,
  replayPending,
  selectedDeadLetter,
  selectedDeadLetterId,
  statusFilter,
} = useNotificationDeadLetters()

const canManage = useHasPermission('notifications.dlq.manage')
const batchStatus = computed(() => statusFilter.value || 'Pending')
const canReplay = (status?: string | null) => status === 'Pending' || status === 'Failed'
const ignoreReason = ref('')
const actionPending = computed(
  () => replayPending.value || replayBatchPending.value || ignorePending.value,
)
const refreshPending = computed(() => listPending.value || metricsPending.value)
const errorMessage = computed(() => allError.value?.message ?? '')
const canReplaySelected = computed(() => canReplay(selectedDeadLetter.value?.status))
const canIgnoreSelected = computed(
  () =>
    selectedDeadLetter.value &&
    canReplay(selectedDeadLetter.value.status) &&
    ignoreReason.value.trim().length > 0,
)
const ignoreHandledError = (_error: unknown) => {}

watch(
  deadLetters,
  (items) => {
    if (!selectedDeadLetterId.value && items[0]?.id) {
      selectedDeadLetterId.value = items[0].id
    }
    if (
      selectedDeadLetterId.value &&
      !items.some((item) => item.id === selectedDeadLetterId.value)
    ) {
      selectedDeadLetterId.value = items[0]?.id
    }
  },
  { immediate: true },
)

watch(selectedDeadLetterId, () => {
  ignoreReason.value = ''
})

async function handleRefresh() {
  await refreshDeadLetters().catch(ignoreHandledError)
}

async function handleReplay(deadLetterId: string | undefined) {
  if (!canManage.value || !deadLetterId) return

  try {
    const result = await replay(deadLetterId)
    if (result?.succeeded) toast.success('死信消息已重放')
    else toast.error(result?.message || '此死信未重放')
  } catch (error) {
    ignoreHandledError(error)
  }
}

async function handleReplayFiltered(close: () => void) {
  if (
    !canManage.value ||
    !canReplay(batchStatus.value) ||
    actionPending.value ||
    !deadLetters.value.some((item) => item.status === batchStatus.value)
  )
    return

  try {
    const result = await replayFiltered()
    close()
    const items = result.items ?? []
    const succeeded = items.filter((item) => item.succeeded).length
    const failed = items.filter((item) => !item.succeeded && item.status === 'Failed').length
    const message = `成功 ${succeeded} 条，失败 ${failed} 条，跳过 ${items.length - succeeded - failed} 条`
    if (failed) toast.error(message)
    else toast.info(message)
  } catch (error) {
    ignoreHandledError(error)
  }
}

async function handleIgnore() {
  const deadLetterId = selectedDeadLetter.value?.id
  if (!canManage.value || !deadLetterId || !ignoreReason.value.trim()) return

  try {
    await ignore(deadLetterId, ignoreReason.value)
    toast.success('死信消息已忽略')
    ignoreReason.value = ''
  } catch (error) {
    ignoreHandledError(error)
  }
}

function clearFilters() {
  eventTypeFilter.value = ''
  consumerNameFilter.value = ''
  statusFilter.value = ''
}

function selectDeadLetter(item: NotificationDeadLetterResponse) {
  selectedDeadLetterId.value = item.id
}

function statusClass(status: string | null | undefined) {
  switch ((status ?? '').toLowerCase()) {
    case 'pending':
      return 'border-amber-200 bg-amber-50 text-amber-700'
    case 'failed':
      return 'border-red-200 bg-red-50 text-red-700'
    case 'replayed':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700'
    case 'ignored':
      return 'border-slate-200 bg-slate-50 text-slate-700'
    default:
      return 'border-muted bg-muted text-muted-foreground'
  }
}

function formatDate(value: string | null | undefined) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(date)
}

function shortText(value: string | null | undefined, fallback = '-') {
  if (!value) return fallback
  return value.length > 42 ? `${value.slice(0, 39)}...` : value
}

function formatEventJson(value: string | null | undefined) {
  if (!value) return '-'
  try {
    return JSON.stringify(JSON.parse(value), null, 2)
  } catch {
    return value
  }
}
</script>

<template>
  <DefaultLayout>
    <section class="grid gap-6">
      <NvPageHeader
        title="死信队列"
        :breadcrumbs="[{ label: '通知' }]"
        :count="
          listPending || listError || !consoleContext ? undefined : `${deadLetters.length} 条`
        "
      >
        <template #actions>
          <Button
            :disabled="refreshPending"
            size="sm"
            type="button"
            variant="outline"
            aria-label="刷新死信队列"
            @click="handleRefresh"
          >
            <RefreshCwIcon class="size-4" aria-hidden="true" />
            刷新
          </Button>
          <ConfirmAction
            v-if="canManage && consoleContext"
            :key="
              JSON.stringify([consoleContext, batchStatus, eventTypeFilter, consumerNameFilter])
            "
            title="批量重放死信"
            action="确认重放"
            :disabled="
              actionPending ||
              !canReplay(batchStatus) ||
              !deadLetters.some((item) => item.status === batchStatus)
            "
            :pending="actionPending"
            :error="errorMessage"
            @confirm="handleReplayFiltered"
          >
            <Button
              :disabled="
                actionPending ||
                !canReplay(batchStatus) ||
                !deadLetters.some((item) => item.status === batchStatus)
              "
              size="sm"
              type="button"
              aria-label="重放当前筛选死信"
            >
              <RotateCwIcon class="size-4" aria-hidden="true" />
              批量重放
            </Button>
            <template #description>
              将重放最多 100 条「{{ notificationDlqStatusLabel(batchStatus) }}」死信。
              事件类型：{{ eventTypeFilter.trim() || '全部' }}，消费者：{{
                consumerNameFilter.trim() || '全部'
              }}。
            </template>
          </ConfirmAction>
        </template>
      </NvPageHeader>

      <p v-if="errorMessage" class="text-sm text-destructive" role="alert">
        无法更新死信队列：{{ errorMessage }}
      </p>

      <section class="grid gap-3 rounded-lg border bg-card p-4">
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <span class="text-muted-foreground">队列总览</span>
          <Button
            v-for="item in [
              { status: 'Pending' as const, label: '待重放', count: pendingCount },
              { status: 'Failed' as const, label: '重放失败', count: failedCount },
            ]"
            :key="item.status"
            type="button"
            size="sm"
            :variant="statusFilter === item.status ? 'secondary' : 'ghost'"
            :aria-pressed="statusFilter === item.status"
            @click="statusFilter = item.status"
          >
            {{ item.label }} {{ item.count ?? '—' }}
          </Button>
        </div>
        <div class="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_12rem]">
          <label class="grid gap-1 text-sm font-medium">
            <span>事件类型</span>
            <NvInput v-model="eventTypeFilter" placeholder="ops.OperationTaskFailed" />
          </label>
          <label class="grid gap-1 text-sm font-medium">
            <span>消费者</span>
            <NvInput
              v-model="consumerNameFilter"
              placeholder="notification.operation-task-failed"
            />
          </label>
          <div class="grid gap-1 text-sm font-medium">
            <label for="dlq-status">状态</label>
            <NvSelect
              :model-value="statusFilter || '__all__'"
              @update:model-value="
                statusFilter = $event === '__all__' ? '' : ($event as DeadLetterStatusFilter)
              "
            >
              <NvSelectTrigger id="dlq-status">
                <NvSelectValue />
              </NvSelectTrigger>
              <NvSelectContent>
                <NvSelectItem value="__all__">全部</NvSelectItem>
                <NvSelectItem
                  v-for="(label, status) in NOTIFICATION_DLQ_STATUS_LABELS"
                  :key="status"
                  :value="status"
                  >{{ label }}</NvSelectItem
                >
              </NvSelectContent>
            </NvSelect>
          </div>
        </div>
      </section>

      <div class="grid items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_24rem]">
        <section class="min-w-0 overflow-hidden rounded-lg border bg-card">
          <div class="overflow-x-auto">
            <table class="w-full min-w-[48rem] text-left text-sm">
              <thead class="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th class="px-3 py-2 font-medium">状态</th>
                  <th class="px-3 py-2 font-medium">事件类型</th>
                  <th class="px-3 py-2 font-medium">消费者</th>
                  <th class="px-3 py-2 font-medium">原因</th>
                  <th class="px-3 py-2 font-medium">进入时间</th>
                  <th class="px-3 py-2 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="listPending">
                  <td class="px-3 py-6 text-center text-muted-foreground" colspan="6">正在加载</td>
                </tr>
                <tr v-else-if="deadLetters.length === 0 && (listError || !consoleContext)">
                  <td class="px-3 py-6 text-center text-muted-foreground" colspan="6">
                    {{ listError ? '未能读取队列，请刷新重试。' : '请先选择组织和环境。' }}
                  </td>
                </tr>
                <tr v-else-if="deadLetters.length === 0">
                  <td class="px-3 py-6 text-center text-muted-foreground" colspan="6">
                    暂无匹配死信消息
                    <Button type="button" size="sm" variant="ghost" @click="clearFilters"
                      >清除筛选</Button
                    >
                  </td>
                </tr>
                <template v-else>
                  <tr
                    v-for="item in deadLetters"
                    :key="item.id"
                    class="border-b last:border-b-0 hover:bg-muted/40"
                    :class="item.id === selectedDeadLetterId ? 'bg-muted/50' : ''"
                  >
                    <td class="px-3 py-3 align-top">
                      <button
                        class="rounded-full border px-2 py-0.5 text-xs font-medium"
                        :class="statusClass(item.status)"
                        type="button"
                        @click="selectDeadLetter(item)"
                      >
                        {{ notificationDlqStatusLabel(item.status) }}
                      </button>
                    </td>
                    <td class="px-3 py-3 align-top font-medium">
                      {{ shortText(item.eventType) }}
                    </td>
                    <td class="px-3 py-3 align-top text-muted-foreground">
                      {{ shortText(item.consumerName) }}
                    </td>
                    <td class="px-3 py-3 align-top text-muted-foreground">
                      {{ item.failureCode }}
                    </td>
                    <td class="px-3 py-3 align-top text-muted-foreground">
                      {{ formatDate(item.deadLetteredAtUtc) }}
                    </td>
                    <td class="px-3 py-3 align-top">
                      <div class="flex justify-end gap-1">
                        <Button
                          size="icon-sm"
                          type="button"
                          variant="ghost"
                          title="查看死信"
                          :aria-label="`查看死信：${item.eventId ?? item.id}`"
                          @click="selectDeadLetter(item)"
                        >
                          <EyeIcon class="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon-sm"
                          type="button"
                          variant="ghost"
                          title="重放死信"
                          v-if="canManage && canReplay(item.status)"
                          :disabled="actionPending"
                          :aria-label="`重放死信：${item.eventId ?? item.id}`"
                          @click="handleReplay(item.id)"
                        >
                          <PlayIcon class="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>
        </section>

        <aside class="grid min-w-0 gap-4 rounded-lg border bg-card p-4">
          <header class="grid gap-1">
            <h2 class="text-base font-semibold">死信详情</h2>
            <p class="text-xs text-muted-foreground">
              {{ selectedDeadLetter?.eventId ?? selectedDeadLetterId ?? '未选择' }}
            </p>
          </header>

          <div v-if="detailPending" class="text-sm text-muted-foreground">正在加载详情</div>
          <div v-else-if="selectedDeadLetter" class="grid gap-3 text-sm">
            <dl class="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-2">
              <dt class="text-muted-foreground">状态</dt>
              <dd>{{ notificationDlqStatusLabel(selectedDeadLetter.status) }}</dd>
              <dt class="text-muted-foreground">事件类型</dt>
              <dd class="break-all">{{ selectedDeadLetter.eventType ?? '-' }}</dd>
              <dt class="text-muted-foreground">消费者</dt>
              <dd class="break-all">{{ selectedDeadLetter.consumerName }}</dd>
              <dt class="text-muted-foreground">来源</dt>
              <dd>{{ selectedDeadLetter.sourceService ?? '-' }}</dd>
              <dt class="text-muted-foreground">失败原因</dt>
              <dd class="break-words">{{ selectedDeadLetter.failureCode }}</dd>
              <dt class="text-muted-foreground">重放时间</dt>
              <dd>{{ formatDate(selectedDeadLetter.replayedAtUtc) }}</dd>
            </dl>

            <pre
              class="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md bg-muted p-3 text-xs leading-relaxed"
              >{{ formatEventJson(selectedDeadLetter.eventJson) }}</pre>

            <div v-if="canManage" class="grid gap-2">
              <NvTextarea v-model="ignoreReason" aria-label="忽略原因" placeholder="忽略原因" />
              <div class="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  :disabled="actionPending || !canReplaySelected"
                  aria-label="重放选中死信"
                  @click="handleReplay(selectedDeadLetter.id)"
                >
                  <PlayIcon class="size-4" aria-hidden="true" />
                  重放
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  :disabled="actionPending || !canIgnoreSelected"
                  aria-label="忽略选中死信"
                  @click="handleIgnore"
                >
                  <BanIcon class="size-4" aria-hidden="true" />
                  忽略
                </Button>
              </div>
            </div>
          </div>
          <p v-else class="text-sm text-muted-foreground">请选择一条死信消息。</p>
        </aside>
      </div>
    </section>
  </DefaultLayout>
</template>
