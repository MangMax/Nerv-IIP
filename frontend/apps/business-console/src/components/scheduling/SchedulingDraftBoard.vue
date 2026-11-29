<script setup lang="ts">
import {
  GanttChart,
  withFactoryTimeContext,
  ResourceSchedulerBoard,
  SchedulingToolbar,
  SchedulingLegend,
  TaskDetailPanel,
  TaskFacts,
  resolveTimeScale,
  SCALE_ORDER,
  conflictReasonLabel,
  type EngineCommand,
  type TimeScale,
  type ScheduleModel,
  type TaskDragPayload,
  type DraftFeedback,
} from '@nerv-iip/scheduling'
import type {
  SchedulingTimeContextItem,
  BusinessConsoleSchedulingMaterialShortageSummary,
} from '@nerv-iip/api-client'
import SchedulingMaterialShortageSummary from './SchedulingMaterialShortageSummary.vue'
import SchedulingPlanRisks from './SchedulingPlanRisks.vue'
import { useScheduleDetailFocus } from './useScheduleDetailFocus'
import SchedulingTimelineEditor from './SchedulingTimelineEditor.vue'
import type { TimelineEdit } from '@/composables/scheduling/scheduleTimelineEdit'
import SchedulingDraftFeedback from './SchedulingDraftFeedback.vue'
import SchedulingWorkOrderLink from './SchedulingWorkOrderLink.vue'
import type { WorkingSchedulePendingOperation } from '@/composables/scheduling/useWorkingScheduleDraft'
import SchedulingPendingTray from './SchedulingPendingTray.vue'
import {
  acceptsResource,
  pendingDragType,
  type PendingPlacement,
} from '@/composables/scheduling/pendingPlacement'
import { LayersIcon, GanttChartIcon, Table2Icon } from '@lucide/vue'
import type { EntityPickerOption } from '@nerv-iip/ui'
import {
  NvButton,
  NvEntityPicker,
  NvCheckbox,
  NvStatusBadge,
  NvTabs,
  NvTabsContent,
  NvTabsList,
  NvTabsTrigger,
  NvDatePicker,
} from '@nerv-iip/ui'
import { computed, nextTick, shallowRef, watch } from 'vue'
import { notifySuccess } from '@/utils/notify'
import { factoryTimeInput, factoryTimeInstant } from '@/utils/schedulingFactoryTime'
import { WORK_CENTER_FAMILY_LIST } from '@/data/workCenterFamilies'

const props = defineProps<{
  timeContext?: SchedulingTimeContextItem[]
  model?: ScheduleModel
  feedback?: DraftFeedback
  materialShortageSummary?: BusinessConsoleSchedulingMaterialShortageSummary[] | null
  pendingOperations?: WorkingSchedulePendingOperation[]
  readOnly?: boolean
  /**
   * 本次会话内落库成功的 override 工序键（`orderId:operationId`）。
   * 仅为会话内乐观回显：override 目前没有读接口，刷新或换会话后无法回读，徽标即消失。
   * followUp: 待后端补 override 查询 facade 后，改为服务端回读、跨会话回显。
   */
  persistedOperationKeys?: string[]
  /** 持久化请求进行中（禁用所有持久锁定按钮，避免并发重复提交）。 */
  persistPending?: boolean
}>()
const emit = defineEmits<{
  timelineEdit: [edit: TimelineEdit]
  move: [payload: TaskDragPayload]
  update: [taskId: string, patch: { resourceId?: string; startUtc?: string; endUtc?: string }]
  lock: [taskId: string, locked: boolean]
  lockedAttempt: [taskId: string]
  moveToPending: [taskId: string]
  restorePending: [id: string, placement?: PendingPlacement]
  persistOverride: [taskId: string]
}>()
const timeErrors = shallowRef<Record<string, string>>({})
function timeZone(task: ScheduleModel['tasks'][number]) {
  const context = props.timeContext?.find((item) => item.workCenterCode === task.workCenterId)
  return context?.timezone ?? ''
}
function timeContextLabel(task: ScheduleModel['tasks'][number]) {
  const context = props.timeContext?.find((item) => item.workCenterCode === task.workCenterId)
  if (!context) return '工厂时区尚未读取，保留当前草案'
  if (context.unresolvedReason) return context.unresolvedReason
  if (!factoryTimeInput(task.startUtc, timeZone(task))) return '工厂时区不可解析，保留当前草案'
  return `${context.plantName ?? context.plantCode} · ${context.timezone}`
}
function editTime(
  task: ScheduleModel['tasks'][number],
  field: 'startUtc' | 'endUtc',
  value: string,
) {
  const instant = factoryTimeInstant(value, timeZone(task), task[field])
  const key = `${task.id}:${field}`
  timeErrors.value = {
    ...timeErrors.value,
    [key]: instant ? '' : '请输入该工厂时区内唯一有效的日期时间',
  }
  if (instant && instant !== task[field]) emit('update', task.id, { [field]: instant })
}
const timedModel = computed(() =>
  props.model ? withFactoryTimeContext(props.model, props.timeContext) : undefined,
)
const view = shallowRef('gantt')
const scale = shallowRef<TimeScale>('auto')
const ganttRef = shallowRef<InstanceType<typeof GanttChart>>()
const resourceRef = shallowRef<InstanceType<typeof ResourceSchedulerBoard>>()
const resourceGroup = shallowRef('resource')
const draggingId = shallowRef('')
const dropHint = shallowRef('')
const dropMarker = shallowRef<{ x: number; y: number; alignEnd: boolean }>()
function startPendingDrag(id: string) {
  draggingId.value = id
  dropHint.value = ''
  dropMarker.value = undefined
  if (id) {
    view.value = 'resource'
    resourceGroup.value = 'resource'
  }
}
async function place(id: string, placement?: PendingPlacement) {
  if (props.readOnly) return
  const pending = props.pendingOperations?.find((item) => item.id === id || item.taskId === id)
  if (!pending) return
  if (placement) emit('restorePending', id, placement)
  else emit('restorePending', id)
  await nextTick()
  if (props.pendingOperations?.some((item) => item.id === pending.id)) return
  const task = props.model?.tasks.find(
    (task) =>
      task.type === 'operation' &&
      (pending.taskId
        ? task.id === pending.taskId
        : task.orderId === pending.orderId && task.operationId === pending.operationId),
  )
  if (!task) return
  view.value = 'resource'
  await nextTick()
  sendCommand({ kind: 'revealTask', taskId: task.id })
  sendCommand({ kind: 'selectTask', taskId: task.id })
  selectedTaskId.value = task.id
  notifySuccess(`${pending.orderId} · ${pending.operationId} 已排入 ${task.resourceId}`)
  canvasRegion.value?.focus({ preventScroll: true })
}
function dropTarget(event: DragEvent) {
  const data = event.dataTransfer
  if (
    !draggingId.value ||
    props.readOnly ||
    !timedModel.value ||
    !data?.types.includes(pendingDragType)
  )
    return
  const item = props.pendingOperations?.find((item) => item.id === draggingId.value)
  const target = resourceRef.value?.dropTargetAt(event.clientX, event.clientY)
  if (!item || !target || !acceptsResource(timedModel.value, item, target.resourceId)) {
    dropMarker.value = undefined
    dropHint.value = '请移到该工序可使用的资源泳道内'
    return
  }
  const zone = props.timeContext?.find(
    (context) =>
      context.workCenterCode ===
      (props.model?.validationContext?.resources.find((r) => r.resourceId === target.resourceId)
        ?.workCenterId ?? item.task?.workCenterId),
  )?.timezone
  const localTime = zone && factoryTimeInput(target.startUtc, zone)
  if (!localTime) {
    dropMarker.value = undefined
    dropHint.value = '目标资源的工厂时区未就绪，请检查工作中心配置'
    return
  }
  dropHint.value = `${target.resourceId} · ${localTime.replace('T', ' ')} ${zone}`
  const region = (event.currentTarget as HTMLElement).getBoundingClientRect()
  dropMarker.value = {
    x: target.clientX - region.left,
    y: target.clientY - region.top,
    alignEnd: region.right - target.clientX < 220,
  }
  event.preventDefault()
  data.dropEffect = 'move'
  return target
}
function leaveResourceBoard(event: DragEvent) {
  const region = event.currentTarget as HTMLElement
  if (event.relatedTarget instanceof Node && region.contains(event.relatedTarget)) return
  dropMarker.value = undefined
}
function dropPending(event: DragEvent) {
  const target = dropTarget(event)
  const id = event.dataTransfer?.getData(pendingDragType)
  if (target && id && id === draggingId.value) void place(id, target)
  startPendingDrag('')
}
const activeBoard = computed(() => (view.value === 'gantt' ? ganttRef.value : resourceRef.value))
const editSelection = shallowRef<string[]>([])
const selectedForEdit = computed(() => new Set(editSelection.value))
const editableIds = computed(() =>
  (props.model?.tasks ?? [])
    .filter((task) => task.type === 'operation' && !task.blockKind && !task.locked)
    .map((task) => task.id),
)
function toggleSelected(id: string, checked: boolean) {
  const next = new Set(editSelection.value)
  if (checked) next.add(id)
  else next.delete(id)
  editSelection.value = [...next]
}
const timelineEditor = shallowRef<InstanceType<typeof SchedulingTimelineEditor>>()
const selectedTaskId = shallowRef('')
const selectedTask = computed(() =>
  timedModel.value?.tasks.find((task) => task.id === selectedTaskId.value),
)
const selectedConflicts = computed(() =>
  (props.model?.conflicts ?? []).filter((conflict) => conflict.taskId === selectedTaskId.value),
)
const attentionTasks = computed(() =>
  (props.model?.tasks ?? []).flatMap((task) => {
    const feedback = props.feedback?.tasks[task.id]
    const issues = feedback?.issues.filter((issue) => issue.kind !== 'unknown') ?? []
    return issues.length ? [{ task, issues }] : []
  }),
)
const detailTitle = computed(() =>
  selectedTask.value?.blockKind
    ? '资源时间块详情'
    : selectedTask.value?.type === 'order'
      ? '工单详情'
      : '工序详情',
)
const search = shallowRef('')
const matchCursor = shallowRef(0)
const searchMatches = computed(() => {
  const query = search.value.trim().toLowerCase()
  if (!query) return []
  return (props.model?.tasks ?? []).filter(
    (task) =>
      task.type === 'operation' &&
      !task.blockKind &&
      [
        task.orderId,
        task.operationId,
        task.text,
        task.resourceId,
        task.workCenterId,
        task.dimensions?.workCenter?.label,
        task.product,
      ].some((value) => value?.toLowerCase().includes(query)),
  )
})
const legendCategories = computed(() => {
  const used = new Set(
    (props.model?.tasks ?? [])
      .filter((task) => task.type === 'operation')
      .map((task) => task.colorKey),
  )
  return WORK_CENTER_FAMILY_LIST.filter((family) => used.has(family.key)).map(({ key, label }) => ({
    key,
    label,
  }))
})
function sendCommand(command: EngineCommand) {
  activeBoard.value?.command(command)
}
function handleMove(payload: TaskDragPayload) {
  selectedTaskId.value = payload.taskId
  emit('move', payload)
}
function setScale(value: TimeScale) {
  scale.value = value
  sendCommand({ kind: 'scaleTo', scale: value })
}
function zoom(direction: -1 | 1) {
  const scales = SCALE_ORDER
  const current = resolveTimeScale(scale.value, props.model?.horizon)
  setScale(scales[Math.max(0, Math.min(scales.length - 1, scales.indexOf(current) + direction))])
}
// 同一工单的工序可能拆成多个排程任务，列出全部匹配项供计划员选择。
const assignmentsByOperation = computed(() => {
  const assignments = (props.model?.tasks ?? []).filter(
    (task) => task.type === 'operation' && !task.blockKind,
  )
  return Object.groupBy(assignments, (task) => JSON.stringify([task.orderId, task.operationId]))
})
const { canvasRegion, detailRegion, onCanvasClick, focusDetailOnNarrowScreen, returnToCanvas } =
  useScheduleDetailFocus()
async function openResourceView() {
  if (!props.model) return
  view.value = 'resource'
  await nextTick()
  const tab = resourceTab.value?.$el as HTMLElement | undefined
  tab?.focus({ preventScroll: true })
  tab?.scrollIntoView?.({ block: 'center' })
}
const resourceTab = shallowRef<InstanceType<typeof NvTabsTrigger>>()
defineExpose({ openResourceView })

function closeDetail() {
  const taskId = selectedTaskId.value
  selectedTaskId.value = ''
  sendCommand({ kind: 'selectTask', taskId: '' })
  void returnToCanvas(taskId)
}
async function locateTask(taskId: string) {
  if (view.value === 'table') {
    view.value = 'gantt'
    await nextTick()
  }
  selectedTaskId.value = taskId
  sendCommand({ kind: 'revealTask', taskId })
  sendCommand({ kind: 'selectTask', taskId })
  await nextTick()
  canvasRegion.value?.focus({ preventScroll: true })
  canvasRegion.value?.scrollIntoView?.({ block: 'nearest' })
  await focusDetailOnNarrowScreen()
}
function revealMatch(index: number) {
  const matches = searchMatches.value
  if (!matches.length) return
  const next = ((index % matches.length) + matches.length) % matches.length
  matchCursor.value = next + 1
  selectedTaskId.value = matches[next].id
  sendCommand({ kind: 'revealTask', taskId: selectedTaskId.value })
  sendCommand({ kind: 'selectTask', taskId: selectedTaskId.value })
}
// 切换图面时应用当前查阅状态，草案本身始终来自父页面。
watch(
  [activeBoard, searchMatches],
  () => {
    sendCommand({ kind: 'setSearchHighlight', taskIds: searchMatches.value.map((task) => task.id) })
    matchCursor.value = 0
    if (searchMatches.value.length) {
      const selectedIndex = searchMatches.value.findIndex(
        (task) => task.id === selectedTaskId.value,
      )
      revealMatch(selectedIndex < 0 ? 0 : selectedIndex)
    } else if (selectedTask.value) {
      sendCommand({ kind: 'revealTask', taskId: selectedTaskId.value })
      sendCommand({ kind: 'selectTask', taskId: selectedTaskId.value })
    }
  },
  { flush: 'post' },
)
watch(
  () => props.model,
  () => {
    if (!selectedTask.value) selectedTaskId.value = ''
  },
)
watch(
  () => props.model?.meta.planId,
  () => {
    search.value = ''
    selectedTaskId.value = ''
  },
)
// 物料风险（软约束）：已排但缺料的工序，开工前必须先备料。
const materialRisks = computed(() => props.model?.materialRisks ?? [])
// 设备数据风险（软约束）：排在状态未知设备上的工序，开工前需人工确认设备可用。
const equipmentRisks = computed(() => props.model?.equipmentRisks ?? [])
// 改派资源只能在本排程的资源泳道之间挑，与资源排产板拖拽换泳道同一口径。
const resourceOptions = computed<EntityPickerOption[]>(() =>
  (props.model?.resources ?? []).map((resource) => ({
    value: resource.id,
    label: resource.text || resource.id,
  })),
)
</script>

<template>
  <section
    class="grid grid-cols-1 gap-3 rounded-lg border bg-card p-4"
    data-testid="scheduling-draft-board"
  >
    <header>
      <h2 class="font-semibold">排程草案工作区</h2>
    </header>
    <p v-if="feedback && !model?.validationContext" class="text-sm text-muted-foreground">
      方案未记录校验依据，日历、占用、前序和交期暂无法核对。
    </p>
    <details
      v-if="attentionTasks.length"
      class="rounded-md border px-3 py-1.5"
      data-testid="draft-feedback-attention"
    >
      <summary class="cursor-pointer text-sm font-semibold">
        即时反馈 · {{ attentionTasks.length }} 道工序需核对
      </summary>
      <ul class="grid max-h-40 gap-2 overflow-auto text-xs">
        <li v-for="item in attentionTasks" :key="item.task.id">
          <NvButton
            size="sm"
            variant="link"
            type="button"
            class="h-auto p-0 text-xs"
            @click="locateTask(item.task.id)"
          >
            {{ item.task.orderId }} · {{ item.task.text }}
          </NvButton>
          <p class="text-warning">{{ item.issues.map((issue) => issue.message).join('；') }}</p>
        </li>
      </ul>
    </details>
    <div
      v-if="!model"
      class="flex min-h-48 items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground"
    >
      选择待排工单并生成首版方案后开始编辑。
    </div>
    <NvTabs v-else v-model="view">
      <div class="flex flex-wrap items-start gap-x-2 gap-y-1">
        <NvTabsList aria-label="排程视图">
          <NvTabsTrigger value="gantt"><GanttChartIcon aria-hidden="true" />工单甘特</NvTabsTrigger>
          <NvTabsTrigger ref="resourceTab" value="resource"
            ><LayersIcon aria-hidden="true" />资源排产板</NvTabsTrigger
          >
          <NvTabsTrigger value="table"><Table2Icon aria-hidden="true" />表格编辑</NvTabsTrigger>
        </NvTabsList>
        <SchedulingTimelineEditor
          v-if="!readOnly && timedModel"
          ref="timelineEditor"
          class="min-w-0"
          v-model:selection="editSelection"
          :model="timedModel"
          :focused-id="selectedTaskId"
          @apply="emit('timelineEdit', $event)"
        />
      </div>
      <SchedulingToolbar
        v-if="view !== 'table'"
        :scale="scale"
        :read-only="Boolean(readOnly)"
        :can-undo="false"
        :can-redo="false"
        :dirty="false"
        :busy="false"
        :can-edit="false"
        :can-repreview="false"
        :can-release="false"
        :group-dimensions="view === 'resource' ? timedModel?.groupDimensions : undefined"
        :group-by="resourceGroup"
        @group-change="resourceGroup = $event"
        searchable
        :search="search"
        :match-count="searchMatches.length"
        :match-index="matchCursor"
        @scale-change="setScale"
        @zoom-in="zoom(-1)"
        @zoom-out="zoom(1)"
        @today="sendCommand({ kind: 'scrollToToday' })"
        @fit="sendCommand({ kind: 'fitToScreen' })"
        @update:search="search = $event"
        @search-prev="revealMatch(matchCursor - 2)"
        @search-next="revealMatch(matchCursor)"
      />
      <div class="flex flex-col gap-3 xl:flex-row">
        <div
          ref="canvasRegion"
          @click="onCanvasClick"
          tabindex="-1"
          class="min-w-0 flex-1 scroll-mt-36"
          aria-label="排程视图"
          role="region"
        >
          <NvTabsContent value="gantt" class="h-[34rem] overflow-hidden rounded-md border">
            <GanttChart
              ref="ganttRef"
              :scale="scale"
              :model="timedModel"
              @task-select="selectedTaskId = $event"
              @conflict-click="locateTask"
              :read-only="readOnly"
              @task-drag-end="handleMove"
              @locked-drag-attempt="emit('lockedAttempt', $event)"
            />
          </NvTabsContent>
          <NvTabsContent
            value="resource"
            @dragover="dropTarget"
            @dragleave="leaveResourceBoard"
            @drop="dropPending"
            class="relative h-[34rem] overflow-hidden rounded-md border"
          >
            <ResourceSchedulerBoard
              ref="resourceRef"
              :group-by="resourceGroup"
              :scale="scale"
              :model="timedModel"
              @task-select="selectedTaskId = $event"
              @conflict-click="locateTask"
              :read-only="readOnly"
              @task-drag-end="handleMove"
              @locked-drag-attempt="emit('lockedAttempt', $event)"
            />
            <div
              v-if="draggingId && dropMarker"
              data-testid="pending-placement-marker"
              aria-hidden="true"
              class="pointer-events-none absolute z-10 h-7 -translate-y-1/2 border-s-2 border-primary"
              :style="{ left: dropMarker.x + 'px', top: dropMarker.y + 'px' }"
            >
              <span
                class="absolute bottom-full rounded bg-primary px-2 py-1 text-xs whitespace-nowrap text-primary-foreground"
                :class="dropMarker.alignEnd ? 'right-0' : 'left-0'"
                >{{ dropHint }}</span
              >
            </div>
            <p
              v-if="draggingId && !dropMarker"
              class="pointer-events-none absolute right-2 bottom-2 rounded border bg-popover px-2 py-1 text-xs text-popover-foreground"
            >
              {{ dropHint || '拖到可用资源泳道，松开后排入草稿' }}
            </p>
          </NvTabsContent>
          <NvTabsContent value="table" class="max-h-[34rem] overflow-auto rounded-md border">
            <table class="w-full table-fixed text-sm">
              <thead class="sticky top-0 z-10 bg-muted text-left">
                <tr>
                  <th class="w-[22%] p-2">
                    <span class="inline-flex items-center gap-2"
                      ><NvCheckbox
                        v-if="!readOnly"
                        aria-label="选择全部可编辑工序"
                        :disabled="!editableIds.length"
                        :model-value="
                          editableIds.length > 0 &&
                          editableIds.every((id) => selectedForEdit.has(id))
                        "
                        @update:model-value="editSelection = $event ? [...editableIds] : []"
                      />
                      工单 / 工序</span
                    >
                  </th>
                  <th class="w-[30%] p-2">资源与时间</th>
                  <th class="w-[22%] p-2">锁定 / 待排</th>
                  <th class="w-[26%] p-2">即时反馈 / 风险</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="task in model.tasks.filter(
                    (item) => item.type === 'operation' && !item.blockKind,
                  )"
                  :key="task.id"
                  class="border-t align-top"
                >
                  <td class="break-words p-2">
                    <p class="flex items-center gap-2 font-medium">
                      <NvCheckbox
                        v-if="!readOnly"
                        :aria-label="'选入调整 ' + task.orderId + ' ' + task.operationId"
                        :disabled="task.locked"
                        :model-value="selectedForEdit.has(task.id)"
                        @update:model-value="toggleSelected(task.id, Boolean($event))"
                      />{{ task.orderId }} · {{ task.operationId }}
                    </p>
                    <TaskFacts
                      :task="task"
                      class="mt-2 [&_dl>div]:flex-col [&_dl>div]:gap-0.5 [&_dd]:min-w-0 [&_dd]:text-left [&_dd]:[overflow-wrap:anywhere]"
                    />
                  </td>
                  <td class="space-y-2 p-2">
                    <p class="text-xs text-muted-foreground">资源</p>
                    <NvEntityPicker
                      class="w-full"
                      :disabled="readOnly || task.locked"
                      :model-value="task.resourceId"
                      :options="resourceOptions"
                      title="选择资源"
                      placeholder="选择资源"
                      empty-text="本排程没有可用资源"
                      :show-code="false"
                      :aria-label="`${task.orderId} · ${task.operationId} 的资源`"
                      @update:model-value="emit('update', task.id, { resourceId: $event })"
                    />
                    <p class="text-xs text-muted-foreground">{{ timeContextLabel(task) }}</p>
                    <p class="text-xs text-muted-foreground">开始</p>
                    <NvDatePicker
                      class="h-8 w-full min-w-0"
                      :aria-label="`${task.orderId} · ${task.operationId} 的开始时间`"
                      :disabled="
                        readOnly ||
                        task.locked ||
                        !factoryTimeInput(task.startUtc, timeZone(task)) ||
                        (task.segments?.length ?? 0) > 1
                      "
                      :model-value="factoryTimeInput(task.startUtc, timeZone(task))"
                      show-time
                      @update:model-value="editTime(task, 'startUtc', String($event))"
                    />
                    <p class="text-xs text-muted-foreground">结束</p>
                    <NvDatePicker
                      class="h-8 w-full min-w-0"
                      :aria-label="`${task.orderId} · ${task.operationId} 的结束时间`"
                      :disabled="
                        readOnly ||
                        task.locked ||
                        !factoryTimeInput(task.startUtc, timeZone(task)) ||
                        (task.segments?.length ?? 0) > 1
                      "
                      :model-value="factoryTimeInput(task.endUtc, timeZone(task))"
                      show-time
                      @update:model-value="editTime(task, 'endUtc', String($event))"
                    />
                    <p
                      v-if="timeErrors[`${task.id}:startUtc`] || timeErrors[`${task.id}:endUtc`]"
                      class="text-sm text-destructive"
                    >
                      {{ timeErrors[`${task.id}:startUtc`] || timeErrors[`${task.id}:endUtc`] }}
                    </p>
                    <p
                      v-for="(segment, index) in task.segments"
                      :key="index"
                      class="break-words text-xs"
                    >
                      第 {{ index + 1 }} 段 ·
                      {{ factoryTimeInput(segment.startUtc, timeZone(task)).replace('T', ' ') }} 至
                      {{ factoryTimeInput(segment.endUtc, timeZone(task)).replace('T', ' ') }}
                    </p>
                    <p
                      v-if="(task.segments?.length ?? 0) > 1"
                      class="text-xs text-muted-foreground"
                    >
                      可在“调整工序”中拆分或合并生产段，草案锁定将保留各段。
                    </p>
                    <span v-else class="text-xs text-muted-foreground">连续排程</span>
                  </td>
                  <td class="space-y-2 p-2">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <NvButton
                        size="sm"
                        :variant="task.locked ? 'secondary' : 'outline'"
                        type="button"
                        :disabled="readOnly"
                        @click="emit('lock', task.id, !task.locked)"
                        >{{ task.locked ? '解锁' : '锁定' }}</NvButton
                      >
                      <NvButton
                        size="sm"
                        variant="outline"
                        type="button"
                        :disabled="
                          readOnly ||
                          persistPending ||
                          !task.resourceId ||
                          (task.segments?.length ?? 0) > 1
                        "
                        :title="
                          (task.segments?.length ?? 0) > 1
                            ? '多段工序请使用草案锁定保留各段；暂不支持持久锁定'
                            : task.resourceId
                              ? '固定该工序的资源与起止时间，之后重新排程也保持不变'
                              : '该工序未分配资源，先指定资源再持久锁定'
                        "
                        @click="emit('persistOverride', task.id)"
                        >持久锁定</NvButton
                      >
                      <NvStatusBadge
                        v-if="
                          persistedOperationKeys?.includes(`${task.orderId}:${task.operationId}`)
                        "
                        label="已持久锁定"
                        tone="success"
                        title="该工序的资源与起止时间已固定，之后重新排程也保持不变。刷新页面后此标记不再显示，但锁定仍然有效。"
                      />
                    </div>
                    <NvButton
                      size="sm"
                      variant="ghost"
                      type="button"
                      :disabled="readOnly || task.locked"
                      @click="emit('moveToPending', task.id)"
                      >移回待排</NvButton
                    >
                  </td>
                  <td class="space-y-2 break-words p-2">
                    <SchedulingDraftFeedback
                      :timezone="timeZone(task)"
                      :feedback="feedback?.tasks[task.id]"
                    />
                    <p class="text-xs text-muted-foreground">方案物料风险</p>
                    <span
                      v-if="task.materialRisk"
                      class="inline-flex items-center rounded border border-warning/50 bg-warning/10 px-1.5 text-xs font-semibold text-warning"
                      :title="task.materialRisk.message"
                      >缺料待备</span
                    >
                    <span v-else class="text-xs text-muted-foreground">无已记录风险</span>
                    <p class="text-xs text-muted-foreground">方案设备风险</p>
                    <span
                      v-if="task.equipmentRisk"
                      class="inline-flex items-center rounded border border-border bg-muted px-1.5 text-xs font-semibold text-muted-foreground"
                      :title="task.equipmentRisk.message"
                      >状态未知</span
                    >
                    <span v-else class="text-xs text-muted-foreground">无已记录风险</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </NvTabsContent>
        </div>
        <aside
          ref="detailRegion"
          tabindex="-1"
          v-if="selectedTask"
          class="max-h-[34rem] overflow-y-auto rounded-md border xl:w-[21rem] xl:flex-none"
          data-testid="scheduling-draft-task-detail"
          :aria-label="detailTitle"
        >
          <div class="flex items-center justify-between gap-2 px-4 pt-3">
            <h3 class="text-sm font-semibold">{{ detailTitle }}</h3>
            <NvButton
              size="sm"
              variant="ghost"
              type="button"
              :aria-label="`关闭${detailTitle}`"
              @click="closeDetail"
              >关闭</NvButton
            >
          </div>
          <TaskDetailPanel
            :task="selectedTask"
            :read-only="readOnly"
            @toggle-lock="(taskId, locked) => emit('lock', taskId, locked)"
          />
          <div
            v-if="
              !readOnly &&
              selectedTask.type === 'operation' &&
              !selectedTask.blockKind &&
              !selectedTask.locked
            "
            class="flex flex-wrap gap-1 px-4"
          >
            <NvButton size="sm" variant="outline" @click="timelineEditor?.open(selectedTask.id)"
              >选入调整</NvButton
            >
            <NvButton size="sm" variant="ghost" @click="emit('moveToPending', selectedTask.id)"
              >移回待排</NvButton
            >
          </div>
          <p v-if="!selectedTask.blockKind" class="px-4 py-3 text-sm">
            工单
            <SchedulingWorkOrderLink
              :work-order-id="selectedTask.orderId"
              :operation-task-id="
                selectedTask.type === 'operation' ? selectedTask.operationId : undefined
              "
            />
          </p>
          <ul
            v-if="selectedConflicts.length"
            aria-label="方案冲突说明"
            class="grid gap-1 px-4 text-sm text-warning"
          >
            <li v-for="conflict in selectedConflicts" :key="conflict.id || conflict.message">
              {{ conflict.message || conflictReasonLabel[conflict.reason] }}
            </li>
          </ul>
          <SchedulingDraftFeedback
            v-if="selectedTask.type === 'operation' && !selectedTask.blockKind"
            class="px-4 py-3"
            :timezone="timeZone(selectedTask)"
            :feedback="feedback?.tasks[selectedTask.id]"
          />
        </aside>
      </div>
      <SchedulingPendingTray
        v-if="timedModel && pendingOperations?.length"
        :model="timedModel"
        :items="pendingOperations"
        :time-context="timeContext"
        :read-only="readOnly"
        @drag="startPendingDrag"
        @place="place"
      />

      <SchedulingLegend
        v-if="view !== 'table'"
        :model="timedModel"
        :scale="scale"
        :view="view === 'gantt' ? 'order' : 'resource'"
        :categories="legendCategories"
      />
    </NvTabs>
    <p v-if="!pendingOperations?.length" class="text-xs text-muted-foreground">
      工序待排池 · 0 道工序
    </p>
    <SchedulingMaterialShortageSummary v-if="model" :shortages="materialShortageSummary ?? []" />
    <SchedulingPlanRisks
      v-if="model && (materialRisks.length || equipmentRisks.length)"
      :material-risks="materialRisks"
      :equipment-risks="equipmentRisks"
    >
      <template #operation-action="{ risk }">
        <NvButton
          v-for="task in assignmentsByOperation[JSON.stringify([risk.orderId, risk.operationId])]"
          :key="task.id"
          size="sm"
          variant="link"
          type="button"
          :aria-label="`定位 ${task.orderId} · ${task.operationId} · ${task.resourceId ?? task.text}`"
          @click="locateTask(task.id)"
          >定位 {{ task.resourceId || task.text }}</NvButton
        >
      </template>
    </SchedulingPlanRisks>
  </section>
</template>
