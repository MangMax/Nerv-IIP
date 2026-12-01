import { BLOCK_LABELS, BLOCK_TOKENS } from '../../model/blocks'
import { materialReadyLabel } from '../../model/material-risk'
import type { ScheduleTask } from '../../model/types'
import { mark, groupMark, type Mark } from './marks'
import { productionMinutes } from '../../model/production-minutes'
import { type Axis } from './axis'
import { ROW, type Row, type Span, type TaskSpan, type project } from './layout'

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
    axis.gutter + axis.x(start),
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
  selected: string | undefined,
) {
  const rest = (span: Span) => {
    const area = band(parent, 'nonworking', axis, clip, span, y, height)
    if (area) {
      area.title = '休息 · 非工作时段'
      if (parseFloat(area.style.width) >= 34) {
        const caption = node('span', 'band-label', '休息')
        caption.prepend(mark('rest'))
        area.append(caption)
      }
    }
  }
  if (row.shifts) {
    let cursor = clip.start
    for (const window of row.shifts.within(clip.start, clip.end)) {
      rest({ start: cursor, end: window.start })
      cursor = Math.max(cursor, window.end)
      if (window.start >= clip.start) {
        parent.append(box(node('div', 'shift'), axis.gutter + axis.x(window.start), y, 1, height))
      }
    }
    rest({ start: cursor, end: clip.end })
  }
  for (const item of row.blocks.within(clip.start, clip.end)) {
    const block = band(parent, 'block', axis, clip, item, y, height, 'button')
    block?.style.setProperty('--block', `var(${BLOCK_TOKENS[item.task.blockKind!]})`)
    if (block) {
      block.dataset.blockKind = item.task.blockKind
      block.setAttribute('type', 'button')
      block.dataset.taskId = item.task.id
      const isSelected = selected === item.task.id
      block.setAttribute('aria-pressed', String(isSelected))
      if (isSelected) block.dataset.selected = ''
      const kindLabel = BLOCK_LABELS[item.task.blockKind!]
      const description = item.task.text === kindLabel ? '' : item.task.text
      block.title = [kindLabel, description, row.label].filter(Boolean).join(' · ')
      block.setAttribute('aria-label', block.title)
      const caption = node('span', 'band-label', kindLabel)
      caption.prepend(mark(item.task.blockKind!))
      block.append(caption)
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
  const x = axis.gutter + axis.x(start)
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
  const priority = task.priority && { high: '高', medium: '中', low: '低' }[task.priority]
  const production = [
    task.product,
    task.quantity != null && `数量 ${task.quantity}`,
    task.owner && `负责人 ${task.owner}`,
    priority && `${priority}优先`,
    task.isRush && '插单',
    task.kitting != null && `齐套 ${Math.round(task.kitting * 100)}%`,
    task.changeoverMin != null && `换型 ${task.changeoverMin} 分钟`,
    task.status?.label,
  ].filter(Boolean)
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
    ...production,
    ...rows.map(([label, value]) => `${label} ${value}`),
    ...meta,
  ]
    .filter(Boolean)
    .join('\n')
  const body = button('task')
  const marked = (kind: Mark, title: string) => {
    const badge = node('span', 'event')
    badge.title = title
    badge.append(mark(kind))
    body.append(badge)
  }
  if (task.locked) marked('locked', '锁定')
  if (task.isRush) marked('rush', '插单')
  if (overdue) marked('late', '预计延期')
  if (task.downtimeRisk) marked('downtime', '停机风险')
  if (task.equipmentRisk) marked('equipment', '设备状态未知')
  if (risk) marked('material', risk)
  if (priority) marked('priority', `${priority}优先`)
  const name = node('span', 'bar-name', task.text)
  body.append(name)
  if (task.type === 'operation' && task.orderId && !task.text.includes(task.orderId)) {
    const code = task.orderId.length > 16 ? `…${task.orderId.slice(-12)}` : task.orderId
    const order = node('span', 'bar-order', code)
    order.title = task.orderId
    body.append(order)
  }
  if (task.milestoneLabel && !task.isMilestone) {
    const milestone = node('span', 'milestone')
    milestone.title = task.milestoneLabel
    milestone.setAttribute('aria-hidden', 'true')
    bar.append(milestone)
  }
  body.setAttribute(
    'aria-label',
    [
      task.text,
      task.type === 'operation' && task.orderId,
      ...production,
      ...meta,
      task.hasConflict && '冲突',
    ]
      .filter(Boolean)
      .join('，'),
  )
  if (rows.length)
    body.setAttribute(
      'aria-description',
      rows.map(([label, value]) => `${label} ${value}`).join('；'),
    )
  body.setAttribute('aria-pressed', String(selected))
  const canDrag =
    !readOnly && task.type === 'operation' && !task.isMilestone && task.timezone !== ''
  if (canDrag) body.dataset.drag = 'move'
  const inline = [
    ...meta,
    task.hasConflict && '冲突',
    ...production,
    ...rows
      .filter(
        ([label]) =>
          label === '工单进度' ||
          (label === '当前到料' && task.currentExecution?.isMaterialReady === false),
      )
      .map(([label, value]) => `${label}${value}`),
  ]
    .filter(Boolean)
    .join(' · ')
  if (inline) body.append(node('span', 'fact', inline))
  bar.append(body)
  if (task.progress != null) {
    const progress = node('span', 'progress')
    progress.style.width = `${Math.max(0, Math.min(1, task.progress)) * 100}%`
    bar.prepend(progress)
  }
  if (task.segments && task.segments.length > 1) {
    bar.dataset.segmented = ''
    for (const [index, segment] of task.segments.entries()) {
      const left = axis.x(Date.parse(segment.startUtc)) - axis.x(start)
      const width = axis.x(Date.parse(segment.endUtc)) - axis.x(Date.parse(segment.startUtc))
      const portion = box(node('span', 'segment'), left, 0, width, ROW - 10)
      if (canDrag) portion.dataset.drag = 'move'
      if (index === 0) body.style.maxWidth = `${width}px`
      bar.prepend(portion)
    }
  }
  if (canDrag && !task.locked && (task.segments?.length ?? 0) < 2) {
    for (const edge of ['start', 'end']) {
      const handle = node('span', 'handle')
      handle.dataset.drag = edge
      bar.append(handle)
    }
  }
  if (task.hasConflict) {
    const conflict = button('conflict')
    conflict.append(mark('conflict'))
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
  const identity = node('div', 'identity')
  const detail = node('div', 'label-text')
  detail.append(title)
  const subtitle = row.lane
    ? [row.id !== row.label && row.id, `${row.count} 道工序`, ...(row.metrics ?? [])]
        .filter(Boolean)
        .join(' · ')
    : [
        row.task?.owner,
        row.task?.status?.label,
        row.task?.type === 'operation' &&
          (row.task.dimensions?.device?.label ??
            row.task.dimensions?.resource?.label ??
            row.task.resourceId),
      ]
        .filter(Boolean)
        .join(' · ')
  if (row.draftLoad && Math.abs(row.draftLoad.delta) >= 0.01) {
    const { current, delta } = row.draftLoad
    const change = (delta > 0 ? '+' : '−') + Number(Math.abs(delta).toFixed(1))
    const deltaLabel = `草案生产 ${Number(current.toFixed(1))} 分（${change}）`
    const changeText = node('span', 'load-change', deltaLabel)
    changeText.title = `${deltaLabel} · 相对已保存方案，按实际生产段求和，不含准备时间`
    detail.append(changeText)
    detail.title = [subtitle, changeText.title].filter(Boolean).join(' · ')
  } else if (subtitle) {
    const sub = node('span', 'sub', subtitle)
    sub.title = subtitle
    detail.append(sub)
  }
  identity.append(mark(row.lane ? groupMark(row.group) : row.task!.type), detail)
  label.append(identity)
  if (row.lane) {
    const meter = node('span', 'measure')
    if (typeof row.utilization === 'number' && Number.isFinite(row.utilization)) {
      const percent = Math.round(row.utilization * 100)
      meter.textContent = `${percent}%`
      meter.title = [
        `方案利用率 ${percent}%`,
        row.load && `已排 ${row.load.assigned} / 可用 ${row.load.available} 分钟`,
        row.utilization > 1 && '资源过载',
      ]
        .filter(Boolean)
        .join(' · ')
      meter.setAttribute('aria-label', meter.title)
      if (row.utilization > 1) meter.dataset.overload = ''
      const gauge = node('i', 'gauge')
      gauge.style.setProperty('--level', `${Math.max(0, Math.min(100, percent))}%`)
      meter.append(gauge)
    } else {
      meter.textContent = '—'
      meter.title = '暂无方案利用率数据'
    }
    label.append(meter)
  } else if (row.task?.type === 'operation') {
    const hours = productionMinutes(row.task) / 60
    const progress = row.task.currentExecution?.workOrderProgress
    const completed = progress?.completedQuantity
    const planned = progress?.plannedQuantity
    const progressLabel = completed != null && planned != null ? `${completed} / ${planned}` : '—'
    label.append(
      node('span', 'order-progress', progressLabel),
      node('span', 'measure', `${Number(hours.toFixed(2))} h`),
    )
  }
  labelWrap.append(label)
  rowElement.append(labelWrap)
  if (row.lane || row.task?.type === 'operation')
    renderBands(rowElement, axis, clip, row, y, height, selected)
  rowElement.append(
    box(
      node('div', 'row-line'),
      axis.gutter + axis.x(clip.start),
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
  svg.style.left = `${axis.gutter + x}px`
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
