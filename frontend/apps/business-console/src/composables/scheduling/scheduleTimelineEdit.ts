import {
  reservedProductionInterval,
  type ScheduleModel,
  type ScheduleTask,
} from '@nerv-iip/scheduling'

export type TimelineEdit =
  | { kind: 'shift'; taskIds: string[]; minutes: number; ripple: boolean }
  | { kind: 'split'; taskId: string; segment: number; afterMinutes: number; pauseMinutes: number }
  | { kind: 'merge'; taskId: string; segment: number }

export type TimelineEditResult =
  | { changes: Map<string, ScheduleTask>; error?: undefined }
  | { error: string; changes?: undefined }
type Segment = NonNullable<ScheduleTask['segments']>[number]
const minute = 60_000
const time = Date.parse
const stamp = (value: number) => new Date(value).toISOString()

function slide(segment: Segment, delta: number): Segment {
  return {
    startUtc: stamp(time(segment.startUtc) + delta),
    endUtc: stamp(time(segment.endUtc) + delta),
  }
}

// The persistence contract uses DateTimeOffset, which accepts years 1 through 9999.
function canOffset(instant: string, delta: number) {
  const year = new Date(time(instant) + delta).getUTCFullYear()
  return year >= 1 && year <= 9999
}

const operationKey = (task: { orderId: string; operationId: string }) =>
  JSON.stringify([task.orderId, task.operationId])

function validProduction(task: ScheduleTask) {
  return [task, ...(task.segments ?? [])].every(
    (segment) => time(segment.endUtc) > time(segment.startUtc),
  )
}

function editSegments(
  model: ScheduleModel,
  task: ScheduleTask,
  edit: Exclude<TimelineEdit, { kind: 'shift' }>,
): TimelineEditResult {
  const policy = model.validationContext?.operations.find(
    (operation) => operation.orderId === task.orderId && operation.operationId === task.operationId,
  )?.splitPolicy
  if (
    edit.kind === 'split' &&
    (policy === 'nonSplittable' || (!policy && !task.segments?.length))
  ) {
    return {
      error:
        policy === 'nonSplittable'
          ? '工艺规定此工序必须连续生产。'
          : '历史方案未记录此工序可中断，重新生成方案后可核对拆分策略。',
    }
  }
  const segments = task.segments?.length
    ? task.segments.slice()
    : [{ startUtc: task.startUtc, endUtc: task.endUtc }]
  const selected = segments[edit.segment]
  if (!selected) return { error: '此工序没有可编辑的生产段。' }
  if (edit.kind === 'split') {
    if (
      !Number.isSafeInteger(edit.afterMinutes) ||
      edit.afterMinutes < 1 ||
      !Number.isSafeInteger(edit.pauseMinutes) ||
      edit.pauseMinutes < 1
    ) {
      return { error: '生产时长与段间休息均须为正整数分钟。' }
    }
    const cut = time(selected.startUtc) + edit.afterMinutes * minute
    if (cut >= time(selected.endUtc)) return { error: '拆分位置必须在所选生产段内。' }
    const pause = edit.pauseMinutes * minute
    if (!canOffset(task.endUtc, pause)) return { error: '调整后的日期超出可保存范围。' }
    const tail = segments.slice(edit.segment + 1).map((segment) => slide(segment, pause))
    segments.splice(
      edit.segment,
      segments.length,
      { ...selected, endUtc: stamp(cut) },
      slide({ startUtc: stamp(cut), endUtc: selected.endUtc }, pause),
      ...tail,
    )
  } else {
    const next = segments[edit.segment + 1]
    if (!next) return { error: '请选择后面仍有生产段的相邻两段。' }
    const gap = time(next.startUtc) - time(selected.endUtc)
    const tail = segments.slice(edit.segment + 2).map((segment) => slide(segment, -gap))
    segments.splice(
      edit.segment,
      segments.length,
      { ...selected, endUtc: stamp(time(next.endUtc) - gap) },
      ...tail,
    )
  }
  const updated = {
    ...task,
    startUtc: segments[0].startUtc,
    endUtc: segments[segments.length - 1].endUtc,
    segments,
  }
  return { changes: new Map([[task.id, updated]]) }
}

function linkSerialResourceQueue(
  model: ScheduleModel,
  operations: Map<string, ScheduleTask>,
  link: (previous: ScheduleTask, next: ScheduleTask, gap: number) => void,
) {
  const contexts = new Map(
    model.validationContext?.operations.map((operation) => [operationKey(operation), operation]),
  )
  const serialResources = new Map(
    model.validationContext?.resources
      .filter((resource) => resource.capacityUnits === 1)
      .map((resource) => [resource.resourceId, resource]),
  )
  const scheduledKeys = new Set([...operations.values()].map(operationKey))
  const reservations =
    model.validationContext?.fixedReservations.filter(
      (row) => !scheduledKeys.has(operationKey(row)),
    ) ?? []
  const reservationsByResource = Map.groupBy(reservations, (row) => row.resourceId)
  const queues = Map.groupBy(
    [...operations.values()].filter(
      (task) => task.resourceId && serialResources.has(task.resourceId),
    ),
    (task) => task.resourceId!,
  )
  for (const [resourceId, queue] of queues) {
    const resource = serialResources.get(resourceId)!
    const production = queue.flatMap((task) =>
      (task.segments?.length ? task.segments : [task]).map((segment, index) => ({
        task,
        index,
        start: time(segment.startUtc),
        end: time(segment.endUtc),
      })),
    )
    production.sort((a, b) => a.start - b.start || a.task.id.localeCompare(b.task.id))
    let earliestEnd = Infinity
    for (const row of reservationsByResource.get(resourceId) ?? []) {
      if (contexts.has(operationKey(row))) earliestEnd = Math.min(earliestEnd, time(row.endUtc))
    }
    const occupied = production.map((segment) => {
      const context = contexts.get(operationKey(segment.task))
      const interval = reservedProductionInterval(
        segment,
        resource.utilizationRate > 0 ? resource.utilizationRate : 1,
        context?.setupMinutes ?? 0,
        context?.isFixed ?? false,
        segment.index === 0 && earliestEnd <= segment.start,
      )
      earliestEnd = Math.min(earliestEnd, segment.end)
      return { task: segment.task, ...interval }
    })
    for (let i = 1; i < occupied.length; i++) {
      const previous = occupied[i - 1]
      const next = occupied[i]
      link(previous.task, next.task, next.start - previous.end)
    }
  }
}

function shiftTasks(
  model: ScheduleModel,
  operations: Map<string, ScheduleTask>,
  edit: Extract<TimelineEdit, { kind: 'shift' }>,
): TimelineEditResult {
  if (!Number.isSafeInteger(edit.minutes) || !edit.minutes) {
    return { error: '移动时长须为非零整数分钟。' }
  }
  const offsets = new Map(edit.taskIds.map((id) => [id, Math.abs(edit.minutes) * minute]))
  if (edit.ripple) {
    // 已重叠的边以零余量联动，避免进一步扩大原有重叠。
    const edges = new Map<string, { id: string; slack: number }[]>()
    function link(previous: ScheduleTask, next: ScheduleTask, gap: number) {
      if (previous.id === next.id) return
      const from = edit.minutes > 0 ? previous : next
      const to = edit.minutes > 0 ? next : previous
      const neighbors = edges.get(from.id) ?? []
      neighbors.push({ id: to.id, slack: Math.max(0, gap) })
      edges.set(from.id, neighbors)
    }
    for (const edge of model.links) {
      const previous = operations.get(edge.source)
      const next = operations.get(edge.target)
      if (previous && next) link(previous, next, time(next.startUtc) - time(previous.endUtc))
    }
    linkSerialResourceQueue(model, operations, link)
    const pending = [...offsets.keys()]
    for (let i = 0; i < pending.length; i++) {
      const id = pending[i]
      for (const edge of edges.get(id) ?? []) {
        if (!Number.isFinite(edge.slack)) return { error: '联动工序时间不完整，请先核对该工序。' }
        const required = offsets.get(id)! - edge.slack
        if (required <= (offsets.get(edge.id) ?? 0)) continue
        if (operations.get(edge.id)?.locked)
          return { error: '联动会移动已锁定工序，请缩短移动时长或先解锁。' }
        offsets.set(edge.id, required)
        pending.push(edge.id)
      }
    }
  }
  const changes = new Map<string, ScheduleTask>()
  for (const [id, offset] of offsets) {
    const task = operations.get(id)!
    if (!validProduction(task)) return { error: '工序的生产时间无效，请先核对起止时间。' }
    const delta = offset * Math.sign(edit.minutes)
    if (!canOffset(task.startUtc, delta) || !canOffset(task.endUtc, delta))
      return { error: '调整后的日期超出可保存范围。' }
    changes.set(id, {
      ...task,
      ...slide(task, delta),
      segments: task.segments?.map((segment) => slide(segment, delta)),
    })
  }
  return { changes }
}

export function previewTimelineEdit(model: ScheduleModel, edit: TimelineEdit): TimelineEditResult {
  const operations = new Map(
    model.tasks
      .filter((task) => task.type === 'operation' && !task.blockKind)
      .map((task) => [task.id, task]),
  )
  const ids = edit.kind === 'shift' ? edit.taskIds : [edit.taskId]
  if (!ids.length || ids.some((id) => !operations.has(id)))
    return { error: '请选择仍在图上的工序。' }
  if (ids.some((id) => operations.get(id)!.locked)) return { error: '请先解锁选中的工序。' }
  if (ids.some((id) => !validProduction(operations.get(id)!)))
    return { error: '工序的生产时间无效，请先核对起止时间。' }
  const result =
    edit.kind === 'shift'
      ? shiftTasks(model, operations, edit)
      : editSegments(model, operations.get(edit.taskId)!, edit)
  const fixed = new Set(
    model.validationContext?.operations.filter((operation) => operation.isFixed).map(operationKey),
  )
  if (result.changes && [...result.changes.values()].some((task) => fixed.has(operationKey(task))))
    return { error: '调整范围包含已固定执行的工序。' }
  const horizon = model.validationContext?.horizon
  if (
    result.changes &&
    horizon &&
    [...result.changes.values()].some(
      (task) =>
        time(task.startUtc) < time(horizon.startUtc) || time(task.endUtc) > time(horizon.endUtc),
    )
  ) {
    return { error: '调整后的时间超出本方案排程窗口。' }
  }
  return result
}
