import type { ScheduleAssignmentContract, SchedulePlanContract } from '@nerv-iip/api-client'
import type {
  ConflictReason,
  ConflictSeverity,
  ChangeType,
  PlanStatus,
  ScheduleCalendar,
  ScheduleChange,
  ScheduleConflict,
  ScheduleLink,
  ScheduleModel,
  ScheduleTask,
  UnscheduledItem,
  MaterialRisk,
  EquipmentRisk,
} from './types'
import { productionMinutes } from './production-minutes'
import { BLOCK_LABELS, toBlockKind } from './blocks'

const taskId = (a: ScheduleAssignmentContract): string =>
  a.assignmentId ?? `${a.orderId ?? 'order'}:${a.operationId ?? 'op'}`

const orderNodeId = (orderId: string): string => `order:${orderId}`

function firstBy<T>(items: T[], key: (item: T) => string) {
  const result = new Map<string, T>()
  for (const item of items) {
    const id = key(item)
    if (!result.has(id)) result.set(id, item)
  }
  return result
}

const operationKey = (orderId?: string | null, operationId?: string | null) =>
  JSON.stringify({ orderId, operationId })

/** APS SchedulePlanContract → 引擎无关 ScheduleModel(纯函数)。 */
export function toModel(plan: SchedulePlanContract): ScheduleModel {
  const assignments = plan.assignments ?? []
  const context = plan.validationContext
  const validation = firstBy(context?.operations ?? [], (op) =>
    operationKey(op.orderId, op.operationId),
  )

  const operations: ScheduleTask[] = assignments.map((a) => ({
    id: taskId(a),
    orderId: a.orderId ?? '',
    operationId: a.operationId ?? '',
    operationSequence: a.operationSequence ?? 0,
    parentId: a.orderId ? orderNodeId(a.orderId) : undefined,
    type: 'operation',
    text: a.operationId ?? '',
    resourceId: a.resourceId ?? a.workCenterId ?? undefined,
    workCenterId: a.workCenterId ?? undefined,
    dimensions:
      a.workCenterId || a.resourceId
        ? {
            workCenter: {
              id: (a.workCenterId ?? a.resourceId)!,
              label: (a.workCenterId ?? a.resourceId)!,
            },
          }
        : undefined,
    startUtc: a.startUtc ?? '',
    endUtc: a.endUtc ?? '',
    segments: a.segments?.length
      ? a.segments.map((segment) => ({
          startUtc: segment.startUtc ?? '',
          endUtc: segment.endUtc ?? '',
        }))
      : undefined,
    dueUtc: validation.get(operationKey(a.orderId, a.operationId))?.dueUtc,
    currentExecution: a.currentExecution,
    executionResourceId: a.resourceId,
    locked: a.isLocked ?? false,
    hasConflict: false,
    conflictReason: null,
  }))

  // 工单分组父节点(order 视图):start=min(子),end=max(子)。
  const groups = Map.groupBy(operations, (op) => op.orderId)
  const byOperation = firstBy(operations, (op) => operationKey(op.orderId, op.operationId))
  const byId = firstBy(operations, (op) => op.id)
  const orderIds = [...groups.keys()].filter(Boolean)
  const orderNodes: ScheduleTask[] = orderIds.map((orderId) => {
    const kids = groups.get(orderId)!
    return {
      id: orderNodeId(orderId),
      orderId,
      operationId: '',
      operationSequence: 0,
      type: 'order',
      text: orderId,
      startUtc: kids.reduce((m, k) => (k.startUtc < m ? k.startUtc : m), kids[0]?.startUtc ?? ''),
      endUtc: kids.reduce((m, k) => (k.endUtc > m ? k.endUtc : m), kids[0]?.endUtc ?? ''),
      locked: false,
      hasConflict: false,
      conflictReason: null,
    }
  })

  // 有冻结校验依据时只消费真实前序；旧方案无依据时保留原有顺序契约。
  const links: ScheduleLink[] = []
  const previous = new Map<ScheduleTask, string[]>()
  for (const group of groups.values()) {
    const sequences = Map.groupBy(group, (op) => op.operationSequence)
    let previousIds: string[] = []
    for (const [, peers] of [...sequences].sort(([a], [b]) => a - b)) {
      for (const op of peers) previous.set(op, previousIds)
      previousIds = [peers[0].operationId]
    }
  }
  for (const target of operations) {
    const operation = validation.get(operationKey(target.orderId, target.operationId))
    const predecessors = operation
      ? (operation.predecessorOperationIds ?? [])
      : previous.get(target)!
    target.predecessors = predecessors.map((id) => `${target.orderId} · ${id}`)
    for (const id of predecessors) {
      const source = byOperation.get(operationKey(target.orderId, id))
      if (source)
        links.push({
          id: `${source.id}->${target.id}`,
          source: source.id,
          target: target.id,
          type: 'finish_to_start',
        })
    }
  }

  // 装配前置来自方案快照；子件全部工序完成后，母单首道工序才能开始。
  for (const dependency of plan.assemblyDependencies ?? []) {
    const child =
      dependency.childOrderId == null
        ? undefined
        : groups
            .get(dependency.childOrderId)
            ?.toSorted((a, b) => Date.parse(b.endUtc) - Date.parse(a.endUtc))[0]
    const parent =
      dependency.parentOrderId == null
        ? undefined
        : groups
            .get(dependency.parentOrderId)
            ?.toSorted((a, b) => a.operationSequence - b.operationSequence)[0]
    // 未排工单没有可连接的工序条，仍由未排列表呈现其原因。
    if (!child || !parent) continue
    links.push({
      id: `${child.id}->${parent.id}`,
      source: child.id,
      target: parent.id,
      type: 'finish_to_start',
    })
  }

  const incomingByTask = Map.groupBy(links, (link) => link.target)
  const outgoingByTask = Map.groupBy(links, (link) => link.source)
  for (const task of operations) {
    const incoming = (incomingByTask.get(task.id) ?? []).map((link) => byId.get(link.source)!)
    task.predecessors = [
      ...new Set([
        ...(task.predecessors ?? []),
        ...incoming.map((item) => `${item.orderId} · ${item.operationId}`),
      ]),
    ]
    task.successors = (outgoingByTask.get(task.id) ?? []).map((link) => {
      const item = byId.get(link.target)!
      return `${item.orderId} · ${item.operationId}`
    })
  }

  const conflicts: ScheduleConflict[] = (plan.conflicts ?? []).map((c) => {
    const t = byOperation.get(operationKey(c.orderId, c.operationId))
    return {
      id: c.conflictId ?? '',
      reason: (c.reasonCode ?? 'capacity') as ConflictReason,
      severity: (c.severity ?? 'warning') as ConflictSeverity,
      orderId: c.orderId,
      operationId: c.operationId,
      resourceId: c.resourceId,
      message: c.message ?? '',
      taskId: t?.id,
    }
  })
  // 把冲突标记回对应 task。
  for (const c of conflicts) {
    const t = c.taskId === undefined ? undefined : byId.get(c.taskId)
    if (t && !(c.reason === 'equipment' && c.severity === 'warning')) {
      t.hasConflict = true
      t.conflictReason = c.reason
    }
  }

  // 物料风险（软约束）：这些工序已排入计划，但开工前必须先备料。
  // 齐套是开工门槛不是排产门槛，所以它标在已排工序上，不进 unscheduled。
  const materialRisks: MaterialRisk[] = (plan.materialRisks ?? []).map((r) => ({
    orderId: r.orderId ?? '',
    operationId: r.operationId ?? '',
    reasonCodes: [...(r.reasonCodes ?? [])],
    shortages: (r.shortages ?? []).map((s) => ({
      materialId: s.materialId ?? '',
      materialLotId: s.materialLotId,
      requiredQuantity: s.requiredQuantity ?? 0,
      availableQuantity: s.availableQuantity ?? 0,
      shortageQuantity: s.shortageQuantity ?? 0,
    })),
    message: r.message ?? '',
    materialReadyUtc: r.materialReadyUtc,
  }))
  for (const risk of materialRisks) {
    const t = byOperation.get(operationKey(risk.orderId, risk.operationId))
    if (t) t.materialRisk = risk
  }

  // 设备数据风险（软约束）：这些工序排在状态未知的设备上（无快照 / 快照过期 / 采集源不可达）。
  // 「不知道」不等于「不可用」，所以它同样标在已排工序上，不进 unscheduled。
  const equipmentRisks: EquipmentRisk[] = (plan.equipmentRisks ?? []).map((r) => ({
    orderId: r.orderId ?? '',
    operationId: r.operationId ?? '',
    resourceId: r.resourceId ?? '',
    reasonCodes: [...(r.reasonCodes ?? [])],
    message: r.message ?? '',
  }))
  for (const risk of equipmentRisks) {
    const t = byOperation.get(operationKey(risk.orderId, risk.operationId))
    if (t) t.equipmentRisk = risk
  }

  const unscheduled: UnscheduledItem[] = (plan.unscheduledOperations ?? []).map((u) => ({
    orderId: u.orderId ?? '',
    operationId: u.operationId ?? '',
    reason: (u.reasonCode ?? 'noEligibleResource') as ConflictReason,
    message: u.message ?? '',
  }))

  const changes: ScheduleChange[] = (plan.changeSummary ?? []).map((c) => {
    const t = byOperation.get(operationKey(c.orderId, c.operationId))
    return {
      orderId: c.orderId ?? '',
      operationId: c.operationId ?? '',
      changeType: (c.changeType ?? 'preserved') as ChangeType,
      message: c.message ?? '',
      taskId: t?.id,
    }
  })

  const allStarts = operations
    .map((o) => o.startUtc)
    .filter(Boolean)
    .sort()
  const allEnds = operations
    .map((o) => o.endUtc)
    .filter(Boolean)
    .sort()

  // 资源不可用窗口(维护/停机/换线/换型):做成不可拖拽的「资源时间块」任务,
  // 引擎不把它们画成工单条,而是按泳道+时段给单元格上斜纹底纹。
  const blocks: ScheduleTask[] = (plan.blockWindows ?? []).map((w, index) => {
    const kind = toBlockKind(w.kind)
    // 泳道键与工序一致(资源板默认按工作中心铺泳道),否则块会另起一条孤立泳道。
    const laneId = w.workCenterId ?? w.resourceId ?? ''
    return {
      id: `block:${index}:${laneId}`,
      orderId: '',
      operationId: '',
      operationSequence: 0,
      type: 'operation' as const,
      text: BLOCK_LABELS[kind],
      resourceId: w.resourceId ?? undefined,
      workCenterId: w.workCenterId ?? undefined,
      dimensions: laneId ? { workCenter: { id: laneId, label: laneId } } : undefined,
      startUtc: w.startUtc ?? '',
      endUtc: w.endUtc ?? '',
      blockKind: kind,
      locked: true,
      hasConflict: false,
      conflictReason: null,
    }
  })

  const calendars: ScheduleCalendar[] = (plan.calendars ?? []).map((c) => ({
    calendarId: c.calendarId ?? '',
    resourceIds: [...(c.resourceIds ?? [])],
    workCenterIds: [...(c.workCenterIds ?? [])],
    shiftWindows: (c.shiftWindows ?? []).map((w) => ({
      startUtc: w.startUtc ?? '',
      endUtc: w.endUtc ?? '',
      shiftCode: w.shiftCode ?? '',
    })),
  }))

  return {
    tasks: [...orderNodes, ...operations, ...blocks],
    validationContext: context
      ? {
          horizon: { startUtc: context.horizonStartUtc ?? '', endUtc: context.horizonEndUtc ?? '' },
          resources: (context.resources ?? []).map((resource) => ({
            resourceId: resource.resourceId ?? '',
            workCenterId: resource.workCenterId ?? '',
            calendarId: resource.calendarId ?? '',
            capacityUnits: resource.capacityUnits ?? 0,
            utilizationRate: resource.utilizationRate ?? 0,
          })),
          operations: (context.operations ?? []).map((operation) => ({
            orderId: operation.orderId ?? '',
            operationId: operation.operationId ?? '',
            operationSequence: operation.operationSequence ?? undefined,
            eligibleResourceIds: operation.eligibleResourceIds ?? undefined,
            splitPolicy: operation.splitPolicy ?? undefined,
            predecessorOperationIds: [...(operation.predecessorOperationIds ?? [])],
            dueUtc: operation.dueUtc,
            durationMinutes: operation.durationMinutes,
            setupMinutes: operation.setupMinutes,
            isFixed: operation.isFixed ?? false,
          })),
          fixedReservations: (context.fixedReservations ?? []).map((reservation) => ({
            orderId: reservation.orderId ?? '',
            operationId: reservation.operationId ?? '',
            resourceId: reservation.resourceId ?? undefined,
            workCenterId: reservation.workCenterId ?? '',
            startUtc: reservation.startUtc ?? '',
            endUtc: reservation.endUtc ?? '',
          })),
        }
      : undefined,
    calendars: calendars.length ? calendars : undefined,
    freezeContext: plan.freezeContext,
    links,
    resources: [...new Set(operations.map((o) => o.resourceId).filter(Boolean) as string[])].map(
      (id) => ({ id, text: id }),
    ),
    baselineProductionMinutes: Object.fromEntries(
      [...Map.groupBy(operations, (task) => task.resourceId ?? '')].map(([id, tasks]) => [
        id,
        tasks.reduce((minutes, task) => minutes + productionMinutes(task), 0),
      ]),
    ),
    loads: (plan.resourceLoads ?? []).map((l) => ({
      resourceId: l.resourceId ?? '',
      windowStartUtc: l.windowStartUtc ?? '',
      windowEndUtc: l.windowEndUtc ?? '',
      assignedMinutes: l.assignedMinutes ?? 0,
      availableMinutes: l.availableMinutes ?? 0,
      utilization: l.utilization ?? 0,
    })),
    conflicts,
    unscheduled,
    materialRisks,
    equipmentRisks,
    changes,
    groupDimensions: operations.some((o) => o.dimensions?.workCenter)
      ? [{ key: 'workCenter', label: '工作中心' }]
      : [],
    horizon: {
      startUtc: context?.horizonStartUtc || allStarts[0] || '',
      endUtc: context?.horizonEndUtc || allEnds[allEnds.length - 1] || '',
    },
    meta: {
      planId: plan.planId ?? '',
      status: (plan.status ?? 'preview') as PlanStatus,
      algorithmVersion: plan.algorithmVersion ?? '',
    },
  }
}

/**
 * 锁定的工序 → assignment 契约,供重预览回传(order 分组父节点不回传)。
 * 资源时间块虽然也是 locked(不可拖拽),但它不是工序,绝不能当成锁定项回传给排程服务。
 */
export function toLockedAssignments(model: ScheduleModel): ScheduleAssignmentContract[] {
  return model.tasks
    .filter((t) => t.type === 'operation' && t.locked && !t.blockKind)
    .map((t) => ({
      assignmentId: t.id,
      orderId: t.orderId,
      operationId: t.operationId,
      operationSequence: t.operationSequence,
      resourceId: t.resourceId,
      workCenterId: t.workCenterId,
      startUtc: t.startUtc,
      endUtc: t.endUtc,
      isLocked: true,
      segments: t.segments,
    }))
}
