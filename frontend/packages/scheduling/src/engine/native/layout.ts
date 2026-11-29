import { productionMinutes } from '../../model/production-minutes'
import { freezeWindow } from '../../model/freeze-window'
import type { ScheduleModel, ScheduleTask } from '../../model/types'
import type { SchedulingEngineOptions } from '../engine'

export const ROW = 36

export interface Span {
  start: number
  end: number
}

export function lowerBound<T>(items: T[], before: (item: T) => boolean) {
  let first = 0
  let last = items.length
  while (first < last) {
    const mid = (first + last) >>> 1
    if (before(items[mid])) first = mid + 1
    else last = mid
  }
  return first
}

export class TimeIndex<T extends Span> {
  private items: T[]
  private ends: number[]

  constructor(items: T[]) {
    this.items = [...items].sort((a, b) => a.start - b.start)
    let end = -Infinity
    this.ends = this.items.map((item) => (end = Math.max(end, item.end)))
  }

  *within(start: number, end: number): IterableIterator<T> {
    for (let i = lowerBound(this.ends, (value) => value < start); i < this.items.length; i++) {
      const item = this.items[i]
      if (item.start > end) break
      if (item.end >= start) yield item
    }
  }
}

export interface TaskSpan extends Span {
  task: ScheduleTask
  track: number
}

export interface TaskPosition {
  item: TaskSpan
  row: Row
}

interface Track {
  items: TaskSpan[]
  end: number
}

export interface Row {
  id: string
  label: string
  y: number
  height: number
  parent?: boolean
  child?: boolean
  task?: ScheduleTask
  lane?: boolean
  dropResourceId?: string
  group?: string
  count?: number
  utilization?: number
  load?: { assigned: number; available: number }
  draftLoad?: { current: number; delta: number }
  metrics?: string[]
  tracks: TimeIndex<TaskSpan>[]
  shifts?: TimeIndex<Span>
  blocks: TimeIndex<TaskSpan>
  freeze?: ReturnType<typeof freezeWindow>
}

function span(task: ScheduleTask): TaskSpan {
  return { task, start: Date.parse(task.startUtc), end: Date.parse(task.endUtc), track: 0 }
}

export function project(
  model: ScheduleModel,
  options: SchedulingEngineOptions,
  collapsed: Set<string>,
) {
  const group = options.groupBy ?? 'workCenter'
  const resources = new Map(model.resources.map((resource) => [resource.id, resource]))
  const tasks = model.tasks
    .map(span)
    .filter(({ start, end }) => Number.isFinite(start) && end >= start)
  const operations = tasks.filter(
    ({ task }) =>
      !task.blockKind &&
      task.type === 'operation' &&
      (options.view === 'order' || !task.isMilestone),
  )
  const positions = new Map<string, TaskPosition>()
  const rows: Row[] = []
  let height = 0

  const shifts = new Map<string, Span[]>()
  const centerShifts = new Map<string, Span[]>()
  for (const calendar of model.calendars ?? []) {
    const windows = calendar.shiftWindows.map((window) => ({
      start: Date.parse(window.startUtc),
      end: Date.parse(window.endUtc),
    }))
    for (const id of calendar.resourceIds.length ? [] : calendar.workCenterIds)
      centerShifts.set(id, [...(centerShifts.get(id) ?? []), ...windows])
    for (const id of calendar.resourceIds) shifts.set(id, [...(shifts.get(id) ?? []), ...windows])
  }

  const blockGroups = new Map<string, TaskSpan[]>()
  const laneId = (task: ScheduleTask) =>
    task.dimensions?.[group]?.id ??
    (group === 'resource' || group === 'device' ? task.resourceId : undefined) ??
    (group === 'workCenter' ? (task.workCenterId ?? task.resourceId) : undefined) ??
    ''
  for (const item of tasks.filter(({ task }) => task.blockKind)) {
    const { resourceId, workCenterId } = item.task
    const id = resourceId
      ? `resource:${resourceId}`
      : workCenterId
        ? `center:${workCenterId}`
        : `group:${laneId(item.task)}`
    if (!resourceId && !workCenterId && !laneId(item.task)) continue
    const blocks = blockGroups.get(id) ?? []
    blocks.push(item)
    blockGroups.set(id, blocks)
  }

  function add(
    row: Omit<Row, 'y' | 'height' | 'tracks' | 'blocks' | 'shifts'>,
    items: TaskSpan[],
    keys: string[],
    calendarKeys: string[] = keys,
    calendarCenters: string[] = [],
  ) {
    const tracks: Track[] = []
    for (const item of [...items].sort((a, b) => a.start - b.start)) {
      let track = tracks.findIndex((track) => track.end <= item.start)
      if (track < 0) {
        track = tracks.length
        tracks.push({ items: [], end: item.end })
      }
      tracks[track].items.push(item)
      tracks[track].end = Math.max(item.end, item.start + 1)
      item.track = track
    }
    const direct = calendarKeys.flatMap((key) => shifts.get(key) ?? [])
    const windows = new Set(
      direct.length ? direct : calendarCenters.flatMap((key) => centerShifts.get(key) ?? []),
    )
    const entry: Row = {
      ...row,
      y: height,
      height: Math.max(1, tracks.length) * ROW,
      tracks: tracks.map(({ items }) => new TimeIndex(items)),
      shifts: windows.size ? new TimeIndex([...windows]) : undefined,
      blocks: new TimeIndex([...new Set(keys.flatMap((key) => blockGroups.get(key) ?? []))]),
    }
    height += entry.height
    rows.push(entry)
    for (const item of items) positions.set(item.task.id, { item, row: entry })
  }

  if (options.view === 'order') {
    const orders = new Map(
      tasks
        .filter(({ task }) => task.type === 'order')
        .map((item) => [item.task.id, { item, children: [] as TaskSpan[] }]),
    )
    for (const item of operations) orders.get(item.task.parentId ?? '')?.children.push(item)
    const addOperation = (item: TaskSpan, child: boolean) => {
      const { task } = item
      add(
        { id: task.id, label: task.text, child, task },
        [item],
        [`resource:${task.resourceId ?? ''}`, `center:${task.workCenterId ?? ''}`],
        [task.resourceId ?? ''],
        [task.workCenterId ?? ''],
      )
    }
    for (const [id, { item, children }] of orders) {
      add({ id, label: item.task.text, parent: children.length > 0, task: item.task }, [item], [])
      if (!collapsed.has(id)) for (const child of children) addOperation(child, true)
    }
    for (const item of operations)
      if (!orders.has(item.task.parentId ?? '')) addOperation(item, false)
  } else {
    const groups = new Map<string, { label: string; items: TaskSpan[] }>()
    const resourcesByCenter = new Map<string, Set<string>>()
    const blockedResources = new Map<string, Set<string>>()
    const blockedCenters = new Map<string, Set<string>>()
    const centerByResource = new Map<string, string>()
    for (const { resourceId, workCenterId } of model.validationContext?.resources ?? []) {
      centerByResource.set(resourceId, workCenterId)
      const members = resourcesByCenter.get(workCenterId) ?? new Set<string>()
      members.add(resourceId)
      resourcesByCenter.set(workCenterId, members)
    }
    for (const value of model.groupValues?.[group] ?? [])
      groups.set(value.id, { label: value.label, items: [] })
    if (group === 'workCenter') {
      for (const id of resourcesByCenter.keys())
        if (!groups.has(id)) groups.set(id, { label: resources.get(id)?.text ?? id, items: [] })
      const deviceIds = new Set([
        ...centerByResource.keys(),
        ...operations
          .filter(({ task }) => task.resourceId !== laneId(task))
          .map(({ task }) => task.resourceId),
      ])
      const centers = new Set(operations.map(({ task }) => laneId(task)))
      for (const resource of model.resources)
        if (!groups.has(resource.id) && (!deviceIds.has(resource.id) || centers.has(resource.id)))
          groups.set(resource.id, { label: resource.text, items: [] })
    }
    const directResource = group === 'device' || group === 'resource'
    if (directResource) {
      for (const id of new Set([...resources.keys(), ...centerByResource.keys()]))
        if (!groups.has(id)) groups.set(id, { label: resources.get(id)?.text ?? id, items: [] })
    }
    for (const item of [...operations, ...tasks.filter(({ task }) => task.blockKind)]) {
      const { task } = item
      const id = laneId(task)
      if (!id && task.blockKind) continue
      const lane = groups.get(id) ?? {
        label: task.dimensions?.[group]?.label ?? resources.get(id)?.text ?? (id || '未分配资源'),
        items: [],
      }
      if (!task.blockKind) lane.items.push(item)
      else if (task.resourceId) {
        const members = blockedResources.get(id) ?? new Set<string>()
        members.add(task.resourceId)
        blockedResources.set(id, members)
      }
      if (task.blockKind && task.workCenterId) {
        const members = blockedCenters.get(id) ?? new Set<string>()
        members.add(task.workCenterId)
        blockedCenters.set(id, members)
      }
      groups.set(id, lane)
    }
    const loads = new Map<string, { assigned: number; available: number }>()
    for (const load of model.loads) {
      const total = loads.get(load.resourceId) ?? { assigned: 0, available: 0 }
      total.assigned += load.assignedMinutes
      total.available += load.availableMinutes
      loads.set(load.resourceId, total)
    }
    const lanes = [...groups].filter(
      ([, lane]) => options.laneOrder !== 'onlyScheduled' || lane.items.length > 0,
    )
    if ((options.laneOrder ?? 'busiest') === 'busiest')
      lanes.sort((a, b) => b[1].items.length - a[1].items.length)
    if (options.laneOrder === 'name')
      lanes.sort((a, b) => a[1].label.localeCompare(b[1].label, options.locale))
    for (const [id, { label, items }] of lanes) {
      const resourceIds = new Set(
        items.map(({ task }) => task.resourceId).filter(Boolean) as string[],
      )
      if (group === 'workCenter')
        for (const member of resourcesByCenter.get(id) ?? []) resourceIds.add(member)
      for (const member of blockedResources.get(id) ?? []) resourceIds.add(member)
      if (directResource || (group === 'workCenter' && resources.has(id) && !resourceIds.size))
        resourceIds.add(id)
      const centers = new Set(
        items.flatMap(({ task }) => (task.workCenterId ? [task.workCenterId] : [])),
      )
      if (group === 'workCenter') centers.add(id)
      for (const member of resourceIds) {
        const center = centerByResource.get(member)
        if (center) centers.add(center)
      }
      for (const center of blockedCenters.get(id) ?? []) centers.add(center)
      const keys = [
        `group:${id}`,
        ...[...resourceIds].map((resource) => `resource:${resource}`),
        ...[...centers].map((center) => `center:${center}`),
      ]
      const members = resourceIds.size ? [...resourceIds] : [id]
      let assigned = 0
      let available = 0
      for (const member of members) {
        assigned += loads.get(member)?.assigned ?? 0
        available += loads.get(member)?.available ?? 0
      }
      const dropMembers =
        group === 'workCenter' ? (resourcesByCenter.get(id) ?? resourceIds) : undefined
      let dropResourceId: string | undefined
      if (directResource && id) dropResourceId = id
      else if (dropMembers?.size === 1) dropResourceId = [...dropMembers][0]
      else if (dropMembers?.size === 0 && resources.has(id)) dropResourceId = id
      const resource = resources.get(id)
      const utilization =
        resource?.utilization ?? (available > 0 ? assigned / available : undefined)
      const baseline = model.baselineProductionMinutes
      let draftLoad: Row['draftLoad']
      if (baseline && (directResource || group === 'workCenter')) {
        const current = items.reduce((sum, item) => sum + productionMinutes(item.task), 0)
        const previous = [...resourceIds].reduce(
          (sum, key) => sum + (Object.hasOwn(baseline, key) ? baseline[key] : 0),
          0,
        )
        draftLoad = { current, delta: current - previous }
      }
      const metrics = [
        resource?.oee != null && `OEE ${Math.round(resource.oee * 100)}%`,
        resource?.changeoverCount != null && `换型 ${resource.changeoverCount} 次`,
        resource?.materialRisk != null && `待料 ${resource.materialRisk} 项`,
      ].filter((value): value is string => typeof value === 'string')

      add(
        {
          id,
          label,
          group,
          count: items.length,
          utilization,
          draftLoad,
          load: available > 0 ? { assigned, available } : undefined,
          metrics,
          lane: true,
          dropResourceId,
          freeze:
            (group === 'workCenter' || directResource) && centers.size === 1
              ? freezeWindow(model.freezeContext, [...centers][0])
              : undefined,
        },
        items,
        keys,
        [...resourceIds],
        [...centers],
      )
    }
  }

  const links = model.links.flatMap((link) => {
    const source = positions.get(link.source)
    const target = positions.get(link.target)
    if (
      !source ||
      !target ||
      (options.view === 'resource' && source.item.task.orderId === target.item.task.orderId)
    )
      return []
    const fromY = source.row.y + source.item.track * ROW + ROW / 2
    const toY = target.row.y + target.item.track * ROW + ROW / 2
    return [
      {
        link,
        fromY,
        toY,
        from: source.item.end,
        to: target.item.start,
        start: Math.min(fromY, toY) - ROW,
        end: Math.max(fromY, toY),
      },
    ]
  })
  return { rows, height, positions, links: new TimeIndex(links) }
}
