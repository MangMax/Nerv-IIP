import type { SchedulingWorkingDraftTask } from '@nerv-iip/api-client'
import { assignedResource, type ScheduleModel, type ScheduleTask } from '@nerv-iip/scheduling'
import type { WorkingSchedulePendingOperation } from './useWorkingScheduleDraft'

export interface PendingPlacement {
  resourceId: string
  startUtc: string
}

export const pendingDragType = 'application/x-nerv-scheduling-pending'

function facts(model: ScheduleModel, orderId: string, operationId: string) {
  return model.validationContext?.operations.find(
    (operation) => operation.orderId === orderId && operation.operationId === operationId,
  )
}

export function placementReason(model: ScheduleModel, item: WorkingSchedulePendingOperation) {
  if (item.task && item.canRestore) return ''
  if (item.taskId || item.task) return '该工序已有排程，可在图中查看'
  const operation = facts(model, item.orderId, item.operationId)
  if (operation?.isFixed) return '该工序已固定'
  if (
    operation?.operationSequence == null ||
    !(Number(operation.durationMinutes) > 0) ||
    operation.eligibleResourceIds == null
  )
    return '方案缺少工时或可用资源资料，请重新生成方案'
  return operation.eligibleResourceIds.length ? '' : '工艺未配置合格资源'
}

export function acceptsResource(
  model: ScheduleModel,
  item: WorkingSchedulePendingOperation,
  resourceId: string,
) {
  if (!resourceId || placementReason(model, item)) return false
  const eligible = facts(model, item.orderId, item.operationId)?.eligibleResourceIds
  if (eligible != null && !eligible.includes(resourceId)) return false
  // 历史方案未冻结可选资源，恢复到原设备仍然有效。
  if (item.task && eligible == null) return resourceId === item.task.resourceId
  return model.validationContext?.resources.some((r) => r.resourceId === resourceId) === true
}

export function manualPendingTask(
  model: ScheduleModel,
  item: Pick<WorkingSchedulePendingOperation, 'orderId' | 'operationId'>,
  placement: PendingPlacement,
  taskId: string,
): ScheduleTask | undefined {
  const operation = facts(model, item.orderId, item.operationId)
  const start = Date.parse(placement.startUtc)
  const minutes = operation?.durationMinutes
  if (!operation || operation.operationSequence == null || !minutes || !Number.isFinite(start))
    return
  const task: ScheduleTask = {
    id: taskId,
    type: 'operation',
    orderId: item.orderId,
    operationId: item.operationId,
    operationSequence: operation.operationSequence,
    parentId: 'order:' + item.orderId,
    text: item.operationId,
    startUtc: placement.startUtc,
    endUtc: new Date(start + minutes * 60_000).toISOString(),
    dueUtc: operation.dueUtc,
    locked: false,
    hasConflict: false,
  }
  return { ...task, ...assignedResource(model, task, placement.resourceId) }
}

export function placePendingTask(
  model: ScheduleModel,
  item: WorkingSchedulePendingOperation,
  placement?: PendingPlacement,
) {
  if (!placement) return item.task && item.canRestore ? structuredClone(item.task) : undefined
  if (
    !acceptsResource(model, item, placement.resourceId) ||
    !Number.isFinite(Date.parse(placement.startUtc))
  )
    return
  const task = item.task
  if (!task) return manualPendingTask(model, item, placement, crypto.randomUUID())
  const delta = Date.parse(placement.startUtc) - Date.parse(task.startUtc)
  const shift = (instant: string) => new Date(Date.parse(instant) + delta).toISOString()
  return {
    ...task,
    ...assignedResource(model, task, placement.resourceId),
    startUtc: placement.startUtc,
    endUtc: shift(task.endUtc),
    segments: task.segments?.map((segment) => ({
      startUtc: shift(segment.startUtc),
      endUtc: shift(segment.endUtc),
    })),
  }
}

export function savedManualTask(model: ScheduleModel, saved: SchedulingWorkingDraftTask) {
  if (
    !saved.orderId ||
    !saved.operationId ||
    !saved.resourceId ||
    !saved.startUtc ||
    !saved.taskId ||
    !model.unscheduled.some(
      (op) => op.orderId === saved.orderId && op.operationId === saved.operationId,
    )
  )
    return
  return manualPendingTask(
    model,
    { orderId: saved.orderId, operationId: saved.operationId },
    { resourceId: saved.resourceId, startUtc: saved.startUtc },
    saved.taskId,
  )
}
