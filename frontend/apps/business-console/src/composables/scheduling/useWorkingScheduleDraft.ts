import type {
  BusinessConsoleSchedulePlan,
  BusinessConsoleSchedulingLockedAssignment,
  BusinessConsoleSchedulingPlanImpact,
  SchedulingWorkingDraftState,
  SchedulingWorkingDraftTask,
} from '@nerv-iip/api-client'
import {
  assignedResource,
  evaluateDraft,
  toModel,
  type ScheduleModel,
  type ScheduleTask,
  type TaskDragPayload,
} from '@nerv-iip/scheduling'
import { computed, shallowRef, type MaybeRefOrGetter, toValue } from 'vue'

import { previewTimelineEdit, type TimelineEdit } from './scheduleTimelineEdit'

import { placePendingTask, savedManualTask, type PendingPlacement } from './pendingPlacement'

export interface WorkingScheduleOrder {
  workOrderId: string
  priority: number
  isRush: boolean
  included: boolean
}

export interface WorkingSchedulePendingOperation {
  id: string
  taskId?: string
  orderId: string
  operationId: string
  source: 'unscheduled' | 'invalidated' | 'removed'
  reasonCode?: string
  message: string
  canRestore: boolean
  task?: ScheduleTask
}

interface DraftSnapshot {
  orders: WorkingScheduleOrder[]
  model?: ScheduleModel
  pendingOperations: WorkingSchedulePendingOperation[]
}

export function useWorkingScheduleDraft(readOnly: MaybeRefOrGetter<boolean> = false) {
  const orders = shallowRef<WorkingScheduleOrder[]>([])
  let baselineUnscheduled: ScheduleModel['unscheduled'] = []
  let baselinePlan: BusinessConsoleSchedulePlan | undefined
  let candidateOrders: WorkingScheduleOrder[] = []
  const model = shallowRef<ScheduleModel>()
  const baselineTasks = shallowRef(new Map<string, ScheduleTask>())
  const baselineLinks = shallowRef<ScheduleModel['links']>([])
  const pendingOperations = shallowRef<WorkingSchedulePendingOperation[]>([])
  const changeVersion = shallowRef(0)
  const history = shallowRef<DraftSnapshot[]>([])
  const future = shallowRef<DraftSnapshot[]>([])

  function assertMutable() {
    if (toValue(readOnly)) throw new Error('Working schedule draft is read-only.')
  }

  function snapshot(): DraftSnapshot {
    return structuredClone({
      orders: orders.value,
      model: model.value,
      pendingOperations: pendingOperations.value,
    })
  }

  function mutate(change: () => void) {
    assertMutable()
    history.value = [...history.value, snapshot()]
    future.value = []
    change()
    changeVersion.value++
  }

  function setOrders(candidates: Array<{ workOrderId?: string; priority?: number }>) {
    const existing = new Map(orders.value.map((order) => [order.workOrderId, order]))
    candidateOrders = candidates
      .filter((candidate): candidate is { workOrderId: string; priority?: number } =>
        Boolean(candidate.workOrderId?.trim()),
      )
      .map((candidate) => ({
        workOrderId: candidate.workOrderId,
        priority: candidate.priority ?? 100,
        isRush: false,
        included: false,
      }))
    const candidateIds = new Set(candidateOrders.map((order) => order.workOrderId))
    orders.value = candidateOrders.map((order) => existing.get(order.workOrderId) ?? order)
    orders.value = [
      ...orders.value,
      ...[...existing.values()].filter(
        (order) => order.included && !candidateIds.has(order.workOrderId),
      ),
    ]
  }

  function setIncluded(workOrderIds: string[], included: boolean) {
    mutate(() => {
      const selected = new Set(workOrderIds)
      orders.value = orders.value.map((order) =>
        selected.has(order.workOrderId) ? { ...order, included } : order,
      )
    })
  }

  function updateOrder(
    workOrderId: string,
    patch: Partial<Pick<WorkingScheduleOrder, 'priority' | 'isRush'>>,
  ) {
    mutate(() => {
      orders.value = orders.value.map((order) =>
        order.workOrderId === workOrderId ? { ...order, ...patch } : order,
      )
    })
  }

  function loadPlan(
    plan: BusinessConsoleSchedulePlan,
    impact?: BusinessConsoleSchedulingPlanImpact,
  ) {
    history.value = []
    future.value = []
    baselinePlan = plan
    const nextModel = toModel(plan)
    baselineUnscheduled = nextModel.unscheduled
    model.value = nextModel
    baselineTasks.value = new Map(nextModel.tasks.map((task) => [task.id, structuredClone(task)]))
    baselineLinks.value = structuredClone(nextModel.links)
    pendingOperations.value = buildPendingOperations(nextModel, impact)
    changeVersion.value++
  }

  function updateTask(
    taskId: string,
    patch: Partial<Pick<ScheduleTask, 'resourceId' | 'startUtc' | 'endUtc'>>,
    lane?: TaskDragPayload['destinationLane'],
  ) {
    const task = model.value?.tasks.find((candidate) => candidate.id === taskId)
    if (!task || task.type !== 'operation' || task.locked) return
    const startUtc = patch.startUtc ?? task.startUtc
    const endUtc = patch.endUtc ?? task.endUtc
    let segments = task.segments
    if (segments?.length && (patch.startUtc || patch.endUtc)) {
      if (segments.length === 1) {
        segments = [{ startUtc, endUtc }]
      } else {
        const delta = Date.parse(startUtc) - Date.parse(task.startUtc)
        if (!Number.isFinite(delta) || delta !== Date.parse(endUtc) - Date.parse(task.endUtc))
          return
        segments = segments.map((segment) => ({
          startUtc: new Date(Date.parse(segment.startUtc) + delta).toISOString(),
          endUtc: new Date(Date.parse(segment.endUtc) + delta).toISOString(),
        }))
      }
    }
    mutate(() => {
      const current = model.value!
      const assignment =
        patch.resourceId && (patch.resourceId !== task.resourceId || lane)
          ? assignedResource(current, task, patch.resourceId, lane)
          : {}
      const updated = { ...task, ...patch, ...assignment, segments }
      const tasks = current.tasks.map((candidate) =>
        candidate.id === taskId ? updated : candidate,
      )
      model.value = { ...current, tasks: recomputeOrderNodes(tasks) }
    })
  }

  function applyTimelineEdit(edit: TimelineEdit) {
    if (!model.value) return
    const { changes } = previewTimelineEdit(model.value, edit)
    if (!changes) return
    mutate(() => {
      const current = model.value!
      model.value = {
        ...current,
        tasks: recomputeOrderNodes(current.tasks.map((task) => changes.get(task.id) ?? task)),
      }
    })
  }

  function moveTask(payload: TaskDragPayload) {
    updateTask(
      payload.taskId,
      {
        ...(payload.resourceId ? { resourceId: payload.resourceId } : {}),
        startUtc: payload.startUtc,
        endUtc: payload.endUtc,
      },
      payload.destinationLane,
    )
  }

  function setLocked(taskId: string, locked: boolean) {
    const task = model.value?.tasks.find((candidate) => candidate.id === taskId)
    if (!task || task.type !== 'operation' || task.locked === locked) return
    mutate(() => {
      if (!model.value) return
      model.value = {
        ...model.value,
        tasks: model.value.tasks.map((task) => (task.id === taskId ? { ...task, locked } : task)),
      }
    })
  }

  function lockModifiedTasks() {
    const modified = new Set(modifiedUnlockedTaskIds.value)
    if (modified.size === 0) return
    mutate(() => {
      if (!model.value) return
      model.value = {
        ...model.value,
        tasks: model.value.tasks.map((task) =>
          modified.has(task.id) ? { ...task, locked: true } : task,
        ),
      }
    })
  }

  function moveTaskToPending(taskId: string) {
    const task = model.value?.tasks.find((candidate) => candidate.id === taskId)
    if (!task || task.type !== 'operation' || task.locked) return
    mutate(() => {
      if (!model.value) return
      const related = pendingOperations.value.filter(
        (item) =>
          item.orderId === task.orderId &&
          item.operationId === task.operationId &&
          (!item.taskId || item.taskId === task.id),
      )
      const replaced = new Set(related.map((item) => item.id))
      pendingOperations.value = [
        ...pendingOperations.value.filter((item) => !replaced.has(item.id)),
        {
          id: `removed:${task.id}`,
          taskId: task.id,
          orderId: task.orderId,
          operationId: task.operationId,
          source: 'removed',
          reasonCode: related[0]?.reasonCode,
          message:
            related
              .map((item) => item.message)
              .filter(Boolean)
              .join('；') || '规划员移回待排',
          canRestore: true,
          task: structuredClone(task),
        },
      ]
      const tasks = model.value.tasks.filter((candidate) => candidate.id !== taskId)
      rebuildGraph(tasks)
    })
  }

  function rebuildGraph(tasks: ScheduleTask[]) {
    const source = model.value
    if (!source || !baselinePlan) return
    const active = tasks.filter((task) => task.type === 'operation' && !task.blockKind)
    const manual = active.filter((task) => !baselineTasks.value.has(task.id))
    if (!manual.length) {
      model.value = {
        ...source,
        unscheduled: baselineUnscheduled,
        tasks: recomputeOrderNodes(tasks),
        links: visibleBaselineLinks(tasks, baselineLinks.value),
      }
      return
    }
    // 复用方案映射规则，首度排入的工序也参与工单层级、工艺前序与跨单装配关系。
    const graph = toModel({
      assignments: active.map((task) => ({
        assignmentId: task.id,
        orderId: task.orderId,
        operationId: task.operationId,
        operationSequence: task.operationSequence,
        startUtc: task.startUtc,
        endUtc: task.endUtc,
      })),
      validationContext: baselinePlan.validationContext,
      assemblyDependencies: baselinePlan.assemblyDependencies,
    })
    const byId = new Map(tasks.map((task) => [task.id, task]))
    model.value = {
      ...source,
      links: graph.links,
      unscheduled: baselineUnscheduled.filter(
        (op) =>
          !manual.some(
            (task) => task.orderId === op.orderId && task.operationId === op.operationId,
          ),
      ),
      tasks: [
        ...graph.tasks.map((graphTask) =>
          graphTask.type === 'order'
            ? graphTask
            : {
                ...byId.get(graphTask.id)!,
                predecessors: graphTask.predecessors,
                successors: graphTask.successors,
              },
        ),
        ...tasks.filter((task) => task.blockKind),
      ],
    }
  }

  function restorePendingTask(id: string, placement?: PendingPlacement) {
    const pending = pendingOperations.value.find((item) => item.id === id || item.taskId === id)
    if (!pending || !model.value) return
    const restored = placePendingTask(model.value, pending, placement)
    if (!restored || model.value.tasks.some((task) => task.id === restored.id)) return
    mutate(() => {
      if (!model.value) return
      const parent = restored.parentId ? baselineTasks.value.get(restored.parentId) : undefined
      rebuildGraph([
        ...model.value.tasks,
        ...(parent && !model.value.tasks.some((task) => task.id === parent.id)
          ? [structuredClone(parent)]
          : []),
        restored,
      ])
      pendingOperations.value = pendingOperations.value.filter((item) => item.id !== pending.id)
    })
    return restored.id
  }

  function restore(target: DraftSnapshot) {
    orders.value = structuredClone(target.orders)
    model.value = structuredClone(target.model)
    pendingOperations.value = structuredClone(target.pendingOperations)
  }

  function undo() {
    assertMutable()
    const previous = history.value.at(-1)
    if (!previous) return
    future.value = [snapshot(), ...future.value]
    history.value = history.value.slice(0, -1)
    restore(previous)
    changeVersion.value++
  }

  function redo() {
    assertMutable()
    const next = future.value[0]
    if (!next) return
    history.value = [...history.value, snapshot()]
    future.value = future.value.slice(1)
    restore(next)
    changeVersion.value++
  }

  function exportState(): SchedulingWorkingDraftState {
    return structuredClone({
      contractVersion: 1,
      orders: orders.value,
      tasks:
        model.value?.tasks
          .filter((task) => task.type === 'operation' && !task.blockKind)
          .map(toSavedTask) ?? [],
      pendingOperations: pendingOperations.value.map((item) => ({
        ...item,
        task: item.task ? toSavedTask(item.task) : undefined,
      })),
    })
  }

  function restoreSaved(plan: BusinessConsoleSchedulePlan, state: SchedulingWorkingDraftState) {
    loadPlan(plan)
    const savedOrders = new Map(
      state.orders!.map((order) => [
        order.workOrderId!,
        {
          workOrderId: order.workOrderId!,
          priority: order.priority!,
          isRush: order.isRush!,
          included: order.included!,
        },
      ]),
    )
    orders.value = [
      ...candidateOrders.map((order) => savedOrders.get(order.workOrderId) ?? order),
      ...[...savedOrders.values()].filter(
        (order) =>
          !candidateOrders.some((candidate) => candidate.workOrderId === order.workOrderId),
      ),
    ]
    const savedTasks = new Map(state.tasks!.map((task) => [task.taskId!, task]))
    const source = model.value!
    const tasks = source.tasks
      .filter((task) => task.type !== 'operation' || task.blockKind || savedTasks.has(task.id))
      .map((task) =>
        savedTasks.has(task.id) ? applySavedTask(source, task, savedTasks.get(task.id)!) : task,
      )
    function hydrate(saved: SchedulingWorkingDraftTask) {
      const original = baselineTasks.value.get(saved.taskId!) ?? savedManualTask(source, saved)
      return original ? applySavedTask(source, original, saved) : undefined
    }
    for (const saved of savedTasks.values()) {
      if (baselineTasks.value.has(saved.taskId!)) continue
      const task = hydrate(saved)
      if (task) tasks.push(task)
    }
    rebuildGraph(tasks)
    pendingOperations.value = state.pendingOperations!.map((item) => ({
      id: item.id!,
      orderId: item.orderId!,
      operationId: item.operationId!,
      source: item.source!,
      message: item.message!,
      canRestore: item.canRestore!,
      taskId: item.taskId ?? undefined,
      reasonCode: item.reasonCode ?? undefined,
      task: item.task ? hydrate(item.task) : undefined,
    }))
    history.value = []
    future.value = []
  }

  function clear() {
    orders.value = orders.value.map((order) => ({ ...order, included: false }))
    model.value = undefined
    baselinePlan = undefined
    baselineUnscheduled = []
    baselineTasks.value = new Map()
    baselineLinks.value = []
    pendingOperations.value = []
    history.value = []
    future.value = []
  }

  const includedOrders = computed(() => orders.value.filter((order) => order.included))
  const modifiedUnlockedTaskIds = computed(() =>
    (model.value?.tasks ?? [])
      .filter((task) => {
        if (task.type !== 'operation' || task.locked) return false
        const baseline = baselineTasks.value.get(task.id)
        return (
          baseline === undefined ||
          baseline.resourceId !== task.resourceId ||
          baseline.startUtc !== task.startUtc ||
          baseline.endUtc !== task.endUtc ||
          JSON.stringify(baseline.segments) !== JSON.stringify(task.segments)
        )
      })
      .map((task) => task.id),
  )
  const lockedAssignments = computed<BusinessConsoleSchedulingLockedAssignment[]>(() =>
    (model.value?.tasks ?? [])
      // 资源时间块(维护/停机/换线/换型)也是 locked(不可拖拽),但它不是工序,不能当锁定项回传。
      .filter((task) => task.type === 'operation' && task.locked && !task.blockKind)
      .map((task) => ({
        assignmentId: task.id,
        orderId: task.orderId,
        operationId: task.operationId,
        operationSequence: task.operationSequence,
        resourceId: task.resourceId,
        workCenterId: task.workCenterId,
        startUtc: task.startUtc,
        endUtc: task.endUtc,
        lockReasonCode: 'planner-draft-lock',
        segments: task.segments,
      })),
  )

  return {
    feedback: computed(() => (model.value ? evaluateDraft(model.value) : undefined)),
    canRedo: computed(() => future.value.length > 0),
    canUndo: computed(() => history.value.length > 0),
    includedOrders,
    changeVersion,
    clear,
    exportState,
    applyTimelineEdit,
    restoreSaved,
    loadPlan,
    lockModifiedTasks,
    lockedAssignments,
    model,
    modifiedUnlockedTaskIds,
    moveTask,
    moveTaskToPending,
    orders,
    pendingOperations,
    redo,
    restorePendingTask,
    setIncluded,
    setLocked,
    setOrders,
    undo,
    updateOrder,
    updateTask,
  }
}

function buildPendingOperations(
  model: ScheduleModel,
  impact?: BusinessConsoleSchedulingPlanImpact,
): WorkingSchedulePendingOperation[] {
  const affected = new Set(impact?.affectedOperationIds ?? [])
  const affectedOrders = new Set(impact?.affectedWorkOrderIds ?? [])
  const isAffected = (orderId: string, operationId: string) =>
    Boolean(
      impact?.isInvalidated &&
      affected.has(operationId) &&
      (affectedOrders.size === 0 || affectedOrders.has(orderId)),
    )
  const unscheduled = model.unscheduled.map((item) => {
    const invalidated = isAffected(item.orderId, item.operationId)
    return {
      id: `${invalidated ? 'invalidated' : 'unscheduled'}:${item.orderId}:${item.operationId}`,
      orderId: item.orderId,
      operationId: item.operationId,
      source: invalidated ? ('invalidated' as const) : ('unscheduled' as const),
      reasonCode: invalidated ? (impact?.reasonCode ?? undefined) : item.reason,
      message: invalidated ? `${item.message}；基线失效影响` : item.message,
      canRestore: false,
    }
  })
  if (!impact?.isInvalidated) return unscheduled

  const pendingKeys = new Set(unscheduled.map((item) => `${item.orderId}:${item.operationId}`))
  return [
    ...unscheduled,
    ...model.tasks
      .filter(
        (task) =>
          task.type === 'operation' &&
          affected.has(task.operationId) &&
          (affectedOrders.size === 0 || affectedOrders.has(task.orderId)) &&
          !pendingKeys.has(`${task.orderId}:${task.operationId}`),
      )
      .map((task) => ({
        id: `invalidated:${task.id}`,
        taskId: task.id,
        orderId: task.orderId,
        operationId: task.operationId,
        source: 'invalidated' as const,
        reasonCode: impact.reasonCode ?? undefined,
        message: '基线失效影响；候选方案中已重新计算',
        canRestore: false,
      })),
  ]
}

function visibleBaselineLinks(tasks: ScheduleTask[], baselineLinks: ScheduleModel['links']) {
  const visibleTaskIds = new Set(tasks.map((task) => task.id))
  return baselineLinks
    .filter((link) => visibleTaskIds.has(link.source) && visibleTaskIds.has(link.target))
    .map((link) => structuredClone(link))
}

function recomputeOrderNodes(tasks: ScheduleTask[]) {
  const bounds = new Map<string, { startUtc: string; endUtc: string }>()
  for (const task of tasks) {
    if (task.type !== 'operation' || task.blockKind) continue
    const span = bounds.get(task.orderId)
    if (!span) {
      bounds.set(task.orderId, { startUtc: task.startUtc, endUtc: task.endUtc })
    } else {
      if (Date.parse(task.startUtc) < Date.parse(span.startUtc)) span.startUtc = task.startUtc
      if (Date.parse(task.endUtc) > Date.parse(span.endUtc)) span.endUtc = task.endUtc
    }
  }
  return tasks.flatMap((task) => {
    if (task.type !== 'order') return [task]
    const span = bounds.get(task.orderId)
    return span ? [{ ...task, ...span }] : []
  })
}

function toSavedTask(task: ScheduleTask): SchedulingWorkingDraftTask {
  return {
    taskId: task.id,
    orderId: task.orderId,
    operationId: task.operationId,
    resourceId: task.resourceId,
    workCenterId: task.workCenterId,
    startUtc: task.startUtc,
    endUtc: task.endUtc,
    locked: task.locked,
    segments: task.segments,
  }
}

function applySavedTask(
  model: ScheduleModel,
  baseline: ScheduleTask,
  saved: SchedulingWorkingDraftTask,
): ScheduleTask {
  return {
    ...baseline,
    ...assignedResource(
      model,
      baseline,
      saved.resourceId!,
      undefined,
      saved.workCenterId ?? undefined,
    ),
    startUtc: saved.startUtc!,
    endUtc: saved.endUtc!,
    locked: saved.locked!,
    segments: saved.segments?.map((segment) => ({
      startUtc: segment.startUtc!,
      endUtc: segment.endUtc!,
    })),
  }
}
