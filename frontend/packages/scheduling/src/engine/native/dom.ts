import { BLOCK_LABELS, BLOCK_TOKENS } from '../../model/blocks'
import { materialReadyLabel } from '../../model/material-risk'
import type { ScheduleTask } from '../../model/types'
import { HOUR, type Axis } from './axis'
import { ROW, type Row, type Span, type TaskSpan, type project } from './layout'

export const LABEL = 240
export const HEADER = 54
export const svgNS = 'http://www.w3.org/2000/svg'

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, name: string, text?: string) {
  const element = document.createElement(tag)
  element.className = `nv-native-${name}`
  if (text) element.textContent = text
  return element
}

export function button(name: string, text?: string) {
  const element = node('button', name, text)
  element.type = 'button'
  return element
}

export function box(element: HTMLElement, x: number, y: number, width: number, height: number) {
  element.style.left = `${x}px`
  element.style.top = `${y}px`
  element.style.width = `${width}px`
  element.style.height = `${height}px`
  return element
}

export function band(
  parent: HTMLElement | DocumentFragment,
  name: string,
  axis: Axis,
  clip: Span,
  span: Span,
  y: number,
  height: number,
  tag: 'div' | 'button' = 'div',
) {
  const start = Math.max(clip.start, span.start)
  const end = Math.min(clip.end, span.end)
  if (end <= start) return undefined
  const element = box(
    node(tag, name),
    LABEL + axis.x(start),
    y,
    axis.x(end) - axis.x(start),
    height,
  )
  parent.append(element)
  return element
}

export function renderBands(
  parent: HTMLElement,
  axis: Axis,
  clip: Span,
  row: Row,
  y: number,
  height: number,
) {
  if (row.shifts) {
    let cursor = clip.start
    for (const window of row.shifts.within(clip.start, clip.end)) {
      band(parent, 'nonworking', axis, clip, { start: cursor, end: window.start }, y, height)
      cursor = Math.max(cursor, window.end)
      if (window.start >= clip.start) {
        parent.append(box(node('div', 'shift'), LABEL + axis.x(window.start), y, 1, height))
      }
    }
    band(parent, 'nonworking', axis, clip, { start: cursor, end: clip.end }, y, height)
  }
  for (const item of row.blocks.within(clip.start, clip.end)) {
    const block = band(parent, 'block', axis, clip, item, y, height, 'button')
    block?.style.setProperty('--block', `var(${BLOCK_TOKENS[item.task.blockKind!]})`)
    if (block) {
      block.dataset.blockKind = item.task.blockKind
      block.setAttribute('type', 'button')
      block.dataset.taskId = item.task.id
      const kindLabel = BLOCK_LABELS[item.task.blockKind!]
      const description = item.task.text === kindLabel ? '' : item.task.text
      block.title = [kindLabel, description, row.label].filter(Boolean).join(' · ')
      block.setAttribute('aria-label', block.title)
    }
  }
  if (row.freeze) {
    const freeze = band(parent, 'freeze', axis, clip, row.freeze, y, height)
    if (freeze) {
      freeze.dataset.freezeWindow = ''
      freeze.dataset.startUtc = row.freeze.startUtc
      freeze.dataset.endUtc = row.freeze.endUtc
    }
  }
}

export function renderTask(
  axis: Axis,
  item: TaskSpan,
  y: number,
  readOnly: boolean,
  selected: boolean,
  search: Set<string>,
  facts: (task: ScheduleTask) => [string, string][],
) {
  const { task, start, end } = item
  const x = LABEL + axis.x(start)
  const width = Math.max(task.isMilestone ? 14 : 3, axis.x(end) - axis.x(start))
  const bar = box(
    node('div', 'bar'),
    x,
    y + (task.isMilestone ? 11 : 5),
    width,
    task.isMilestone ? 14 : ROW - 10,
  )
  bar.dataset.taskId = task.id
  if (
    task.colorKey &&
    ['cut', 'bend', 'weld', 'mach', 'paint', 'pack', 'assy', 'insp'].includes(task.colorKey)
  )
    bar.style.setProperty('--category', `var(--nv-scheduling-category-${task.colorKey})`)
  const overdue = task.dueUtc && end > Date.parse(task.dueUtc)
  if (overdue) bar.dataset.overdue = ''
  if (task.hasConflict) bar.dataset.conflict = 'true'
  if (task.downtimeRisk) bar.dataset.downtimeRisk = ''
  if (task.locked) bar.dataset.locked = 'true'
  if (task.type === 'order') bar.dataset.summary = ''
  if (task.isMilestone) bar.dataset.milestone = ''
  if (selected) bar.dataset.selected = ''
  if (search.size) bar.dataset.search = search.has(task.id) ? 'match' : 'dim'

  const rows = facts(task)
  const risk = task.materialRisk ? (materialReadyLabel(task.materialRisk) ?? '缺料待备') : ''
  const meta = [
    overdue && '预计延期',
    task.locked && '锁定',
    task.downtimeRisk && '停机风险',
    risk,
    task.equipmentRisk && '设备状态未知',
    task.milestoneLabel,
  ].filter(Boolean)
  bar.title = [
    task.text,
    task.factoryTimeLabel,
    ...rows.map(([label, value]) => `${label} ${value}`),
    ...meta,
  ]
    .filter(Boolean)
    .join('\n')
  const body = button('task', task.text)
  if (task.milestoneLabel && !task.isMilestone) {
    const milestone = node('span', 'milestone')
    milestone.title = task.milestoneLabel
    milestone.setAttribute('aria-hidden', 'true')
    bar.append(milestone)
  }
  body.setAttribute(
    'aria-label',
    [task.text, ...meta, task.hasConflict && '冲突'].filter(Boolean).join('，'),
  )
  body.setAttribute('aria-pressed', String(selected))
  const canDrag =
    !readOnly &&
    task.type === 'operation' &&
    !task.isMilestone &&
    task.timezone !== '' &&
    (task.segments?.length ?? 0) < 2
  if (canDrag) body.dataset.drag = 'move'
  const inline = [...rows.map(([label, value]) => `${label}${value}`), ...meta].join(' · ')
  if (inline) body.append(node('span', 'fact', inline))
  bar.append(body)
  if (task.progress != null) {
    const progress = node('span', 'progress')
    progress.style.width = `${Math.max(0, Math.min(1, task.progress)) * 100}%`
    bar.prepend(progress)
  }
  if (task.segments?.length) {
    bar.dataset.segmented = ''
    for (const segment of task.segments) {
      const left = axis.x(Date.parse(segment.startUtc)) - axis.x(start)
      const width = axis.x(Date.parse(segment.endUtc)) - axis.x(Date.parse(segment.startUtc))
      bar.prepend(box(node('span', 'segment'), left, 0, width, ROW - 10))
    }
  }
  if (canDrag && !task.locked) {
    for (const edge of ['start', 'end']) {
      const handle = node('span', 'handle')
      handle.dataset.drag = edge
      bar.append(handle)
    }
  }
  if (task.hasConflict) {
    const conflict = button('conflict', '!')
    conflict.title = `查看冲突 · ${task.orderId} · ${task.text}`
    conflict.setAttribute('aria-label', conflict.title)
    conflict.dataset.conflictTask = task.id
    bar.append(conflict)
  }
  return bar
}

export function renderRow(
  fragment: DocumentFragment,
  axis: Axis,
  clip: Span,
  row: Row,
  y: number,
  height: number,
  readOnly: boolean,
  selected: string | undefined,
  search: Set<string>,
  collapsed: Set<string>,
  facts: (task: ScheduleTask) => [string, string][],
) {
  const rowElement = node('div', 'row')
  if (row.lane) rowElement.dataset.resourceLane = row.id
  fragment.append(rowElement)
  const labelWrap = node('div', 'label-wrap')
  labelWrap.style.top = `${y}px`
  labelWrap.style.height = `${height}px`

  const label = node('div', 'label')
  if (row.child) label.dataset.child = ''
  const title = row.parent
    ? button('name', row.label)
    : node(
        'span',
        'name',
        row.child && row.task?.operationSequence
          ? `工序 ${row.task.operationSequence} · ${row.label}`
          : row.label,
      )
  if (row.lane) title.dataset.laneLabel = ''
  title.title = row.label
  if (row.parent) {
    title.dataset.collapse = row.id
    title.setAttribute('aria-label', row.label)
    title.setAttribute('aria-expanded', String(!collapsed.has(row.id)))
  }
  label.append(title)
  for (const kpi of row.kpis ?? []) label.append(node('span', 'badge', kpi))
  if (row.task) {
    const planned =
      (Date.parse(row.task.plannedEndUtc ?? row.task.endUtc) -
        Date.parse(row.task.plannedStartUtc ?? row.task.startUtc)) /
      HOUR
    label.append(
      node(
        'span',
        'kpi',
        [`${Number(planned.toFixed(1))} h`, row.task.status?.label].filter(Boolean).join(' · '),
      ),
    )
  }
  labelWrap.append(label)
  rowElement.append(labelWrap)
  if (row.lane || row.task?.type === 'operation')
    renderBands(rowElement, axis, clip, row, y, height)
  rowElement.append(
    box(
      node('div', 'row-line'),
      LABEL + axis.x(clip.start),
      row.y + row.height - 1,
      axis.x(clip.end) - axis.x(clip.start),
      1,
    ),
  )
  const firstTrack = Math.floor((y - row.y) / ROW)
  const lastTrack = Math.min(row.tracks.length, Math.ceil((y + height - row.y) / ROW))
  for (let track = firstTrack; track < lastTrack; track++) {
    const trackY = row.y + track * ROW
    for (const item of row.tracks[track].within(clip.start, clip.end)) {
      if (item.task.plannedStartUtc && item.task.plannedEndUtc)
        band(
          rowElement,
          'baseline',
          axis,
          clip,
          {
            start: Date.parse(item.task.plannedStartUtc),
            end: Date.parse(item.task.plannedEndUtc),
          },
          trackY + ROW - 5,
          3,
        )
      rowElement.append(
        renderTask(axis, item, trackY, readOnly, selected === item.task.id, search, facts),
      )
    }
  }
}

export function renderLinks(
  parent: DocumentFragment,
  links: ReturnType<typeof project>['links'],
  axis: Axis,
  start: number,
  end: number,
  top: number,
  bottom: number,
) {
  const x = axis.x(start)
  const width = axis.x(end) - x
  const svg = document.createElementNS(svgNS, 'svg')
  svg.classList.add('nv-native-links')
  svg.style.left = `${LABEL + x}px`
  svg.style.top = `${top}px`
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(bottom - top))
  svg.setAttribute('viewBox', `${x} ${top} ${width} ${bottom - top}`)
  svg.setAttribute('aria-hidden', 'true')
  for (const { link, from, to, fromY, toY } of links.within(top, bottom)) {
    if (Math.max(from, to) < start || Math.min(from, to) > end) continue
    const a = axis.x(from)
    const b = axis.x(to)
    const g = document.createElementNS(svgNS, 'g')
    g.dataset.dependencyId = link.id
    g.dataset.source = link.source
    g.dataset.target = link.target
    const path = document.createElementNS(svgNS, 'path')
    const elbow = (a + b) / 2
    path.setAttribute(
      'd',
      fromY === toY || b - a < 14
        ? `M ${a} ${fromY} H ${a + 8} V ${toY - 16} H ${b - 8} V ${toY} H ${b}`
        : `M ${a} ${fromY} H ${elbow} V ${toY} H ${b}`,
    )
    const arrow = document.createElementNS(svgNS, 'polygon')
    arrow.setAttribute('points', `${b - 5},${toY - 3} ${b},${toY} ${b - 5},${toY + 3}`)
    g.append(path, arrow)
    svg.append(g)
  }
  if (svg.childElementCount) parent.append(svg)
}
