import { resolveTimeScale } from '../../model/scale'
import { taskFactRows } from '../../model/task-facts'
import type { ScheduleModel, ScheduleTask } from '../../model/types'
import {
  SCALE_ORDER,
  type EngineCommand,
  type EngineEventName,
  type EngineEvents,
  type EngineSnapshot,
  type SchedulingEngine,
  type SchedulingEngineOptions,
  type TaskDragPayload,
  type ThemeBinding,
} from '../engine'
import { Axis, DAY, SNAP, STEPS, indexShifts } from './axis'
import { box, HEADER, node, renderLinks, renderRow } from './dom'
import { lowerBound, project, ROW, type TaskPosition } from './layout'
import './native.css'

interface Drag {
  pointer: number
  mode: 'move' | 'start' | 'end'
  x: number
  y: number
  scrollX: number
  bounds: DOMRect
  item: TaskPosition
  preview: HTMLElement
  active: boolean
}

export class NativeSchedulingEngine implements SchedulingEngine {
  private root!: HTMLElement
  private content!: HTMLElement
  private header!: HTMLElement
  private ruler!: HTMLElement
  private body!: HTMLElement
  private nowLine?: HTMLElement
  private clockTimer?: number
  private observer?: ResizeObserver
  private lifetime?: AbortController
  private options!: SchedulingEngineOptions
  private model?: ScheduleModel
  private layout?: ReturnType<typeof project>
  private axis?: Axis
  private listeners = new EventTarget()
  private collapsed = new Set<string>()
  private search = new Set<string>()
  private selected?: string
  private fit = false
  private frame?: number
  private drag?: Drag
  private suppressClick = false
  private viewport?: { startUtc: string; endUtc: string }
  private facts = new WeakMap<ScheduleTask, [string, string][]>()
  private themeKeys: string[] = []
  private rendered?: { left: number; right: number; top: number; bottom: number }
  private range?: { start: number; end: number }
  private shiftStarts?: ReturnType<typeof indexShifts>
  private viewportWidth = 0
  private formatters = new Map<string, Intl.DateTimeFormat>()

  mount(container: HTMLElement, options: SchedulingEngineOptions) {
    this.options = { ...options }
    this.root = node('div', 'scroll')
    this.root.dataset.testid = 'native-schedule-timeline'
    this.root.tabIndex = 0
    this.root.setAttribute('aria-label', options.view === 'order' ? '工单甘特图' : '资源排产板')
    this.content = node('div', 'content')
    this.header = node('div', 'header')
    this.ruler = node('div', 'ruler')
    this.body = node('div', 'body')
    this.header.append(this.ruler, node('div', 'heading'))
    this.content.append(this.header, this.body)
    this.root.append(this.content)
    container.append(this.root)
    this.theme(options.theme)
    this.lifetime = new AbortController()
    const { signal } = this.lifetime
    this.root.addEventListener('scroll', this.scheduleRender, { passive: true, signal })
    this.root.addEventListener('click', this.click, { signal })
    this.root.addEventListener('pointerdown', this.pointerDown, { signal })
    this.root.addEventListener('pointermove', this.pointerMove, { signal })
    this.root.addEventListener('pointerup', this.pointerUp, { signal })
    // Before the drag threshold the pointer is free to leave the chart.
    window.addEventListener('pointerup', this.cancelReleasedPointer, { signal })
    window.addEventListener('blur', this.cancelDrag, { signal })
    this.clockTimer = window.setInterval(this.refreshNowLine, 60_000)
    document.addEventListener('visibilitychange', this.refreshNowLine, { signal })
    this.root.addEventListener('pointercancel', this.cancelReleasedPointer, { signal })
    this.root.addEventListener('lostpointercapture', this.cancelReleasedPointer, { signal })
    this.root.addEventListener('keydown', this.keyDown, { signal })
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => {
        if (this.width() !== this.viewportWidth) {
          this.sizeAxis()
          const selected = this.selected && this.layout?.positions.get(this.selected)
          if (selected && this.axis) {
            const left = this.root.scrollLeft
            if (
              this.axis.x(selected.item.start) >= left + this.width() ||
              this.axis.x(selected.item.end) <= left
            ) {
              this.reveal(selected.item.task.id)
              return
            }
          }
        }
        this.scheduleRender()
      })
      this.observer.observe(this.root)
    }
  }

  setData(model: ScheduleModel) {
    this.cancelDrag()
    const firstView = !this.range || this.model?.meta.planId !== model.meta.planId
    this.model = model
    this.shiftStarts = indexShifts(model.calendars ?? [])
    this.facts = new WeakMap()
    let firstOperation = Infinity
    let start = Date.parse(model.horizon.startUtc)
    let end = Date.parse(model.horizon.endUtc)
    if (!Number.isFinite(start)) start = Infinity
    if (!Number.isFinite(end)) end = -Infinity
    for (const task of model.tasks) {
      if (firstView && task.type === 'operation' && !task.blockKind) {
        const when = Date.parse(task.startUtc)
        if (Number.isFinite(when)) firstOperation = Math.min(firstOperation, when)
      }
      for (const instant of [task.startUtc, task.plannedStartUtc]) {
        if (instant && Number.isFinite(Date.parse(instant)))
          start = Math.min(start, Date.parse(instant))
      }
      for (const instant of [task.endUtc, task.plannedEndUtc]) {
        if (instant && Number.isFinite(Date.parse(instant)))
          end = Math.max(end, Date.parse(instant))
      }
    }
    this.range = Number.isFinite(start) && Number.isFinite(end) ? { start, end } : undefined
    if (!this.range) {
      this.axis = undefined
      this.layout = undefined
      this.rendered = undefined
      this.viewport = undefined
      this.ruler.replaceChildren()
      this.body.replaceChildren()
      this.body.style.removeProperty('height')
      this.content.style.removeProperty('width')
      return
    }
    this.rebuild()
    if (firstView && Number.isFinite(firstOperation) && this.axis) {
      const x = this.axis.x(firstOperation)
      if (x < this.root.scrollLeft || x >= this.root.scrollLeft + this.width()) {
        this.seek(firstOperation, true)
      }
    }
  }

  dropTargetAt(clientX: number, clientY: number) {
    if (this.options.readOnly || this.options.view !== 'resource' || !this.axis || !this.layout)
      return
    const bounds = this.root.getBoundingClientRect()
    const x = clientX - bounds.left - this.axis.gutter
    const y = clientY - bounds.top - HEADER
    if (x < 0 || y < 0 || x >= this.width() || y >= this.height()) return
    const rows = this.layout.rows
    const offset = y + this.root.scrollTop
    const row = rows[lowerBound(rows, (row) => row.y + row.height <= offset)]
    if (!row?.dropResourceId) return
    const step = SNAP[this.scale()]
    const start =
      this.axis.start +
      Math.round((this.axis.time(x + this.root.scrollLeft) - this.axis.start) / step) * step
    const horizon = this.model?.validationContext?.horizon ?? this.model?.horizon
    if (!horizon || start < Date.parse(horizon.startUtc) || start >= Date.parse(horizon.endUtc))
      return
    const visibleTop = Math.max(row.y, this.root.scrollTop)
    const visibleBottom = Math.min(row.y + row.height, this.root.scrollTop + this.height())
    return {
      resourceId: row.dropResourceId,
      startUtc: new Date(start).toISOString(),
      clientX: bounds.left + this.axis.gutter + this.axis.x(start) - this.root.scrollLeft,
      clientY: bounds.top + HEADER + (visibleTop + visibleBottom) / 2 - this.root.scrollTop,
    }
  }

  getState(): EngineSnapshot {
    return { scale: this.options.scale, selectedTaskId: this.selected }
  }

  on<E extends EngineEventName>(event: E, cb: (payload: EngineEvents[E]) => void) {
    const listener = (message: Event) => cb((message as CustomEvent<EngineEvents[E]>).detail)
    const target = this.listeners
    target.addEventListener(event, listener)
    return () => target.removeEventListener(event, listener)
  }

  private emit<E extends EngineEventName>(event: E, payload: EngineEvents[E]) {
    this.listeners.dispatchEvent(new CustomEvent(event, { detail: payload }))
  }

  destroy() {
    this.cancelDrag()
    this.lifetime?.abort()
    window.clearInterval(this.clockTimer)
    this.nowLine = undefined
    this.observer?.disconnect()
    if (this.frame != null) cancelAnimationFrame(this.frame)
    this.frame = undefined
    this.root.remove()
    this.shiftStarts = undefined
    this.model = undefined
    this.layout = undefined
    this.axis = undefined
    this.range = undefined
    this.rendered = undefined
    this.formatters.clear()
    this.selected = undefined
    this.viewport = undefined
    this.collapsed.clear()
    this.search.clear()
    this.listeners = new EventTarget()
  }

  applyCommand(command: EngineCommand) {
    switch (command.kind) {
      case 'zoomIn':
      case 'zoomOut': {
        const index = SCALE_ORDER.indexOf(this.scale())
        const next = index + (command.kind === 'zoomIn' ? -1 : 1)
        this.changeScale(SCALE_ORDER[Math.max(0, Math.min(SCALE_ORDER.length - 1, next))])
        break
      }
      case 'scaleTo':
        if (this.options.scale !== command.scale || this.fit) this.changeScale(command.scale)
        break
      case 'fitToScreen':
        this.fit = true
        this.sizeAxis()
        this.root.scrollLeft = 0
        this.render()
        break
      case 'scrollToToday':
        if (this.axis) this.seek(Date.now(), true)
        break
      case 'selectTask':
        this.selected = command.taskId
        this.render()
        this.emit('taskSelected', { taskId: command.taskId })
        break
      case 'focusConflict':
        this.reveal(command.taskId)
        this.applyCommand({ kind: 'selectTask', taskId: command.taskId })
        break
      case 'revealTask':
        this.reveal(command.taskId)
        break
      case 'setSearchHighlight':
        this.search = new Set(command.taskIds)
        this.render()
        break
      case 'setReadOnly':
        this.cancelDrag()
        this.options.readOnly = command.readOnly
        this.render()
        break
      case 'setTheme':
        this.theme(command.theme)
        break
      case 'setGroupBy':
        this.cancelDrag()
        this.options.groupBy = command.groupBy
        this.rebuild()
        break
      case 'setLaneOrder':
        this.cancelDrag()
        this.options.laneOrder = command.laneOrder
        this.rebuild()
        break
    }
  }

  private theme(theme: ThemeBinding) {
    for (const key of this.themeKeys) this.root.style.removeProperty(key)
    this.themeKeys = Object.keys(theme.tokens)
    this.root.style.colorScheme = theme.isDark ? 'dark' : 'light'
    for (const [key, value] of Object.entries(theme.tokens)) this.root.style.setProperty(key, value)
  }

  private scale() {
    return resolveTimeScale(this.options.scale, this.model?.horizon)
  }

  private gutter() {
    const width = this.root.clientWidth
    if (width > 860) return this.options.view === 'order' ? 340 : 288
    return width && width < 460 ? Math.round(width * 0.42) : 240
  }

  private width() {
    return this.root.clientWidth ? Math.max(1, this.root.clientWidth - this.gutter()) : 960
  }

  private height() {
    return this.root.clientHeight ? Math.max(1, this.root.clientHeight - HEADER) : 480
  }

  private changeScale(scale: SchedulingEngineOptions['scale']) {
    this.cancelDrag()
    const anchor = this.axis?.time(this.root.scrollLeft + this.width() / 2)
    this.options.scale = scale
    this.fit = false
    this.sizeAxis()
    if (anchor != null) this.seek(anchor, true)
    this.emit('scaleChanged', { scale })
  }

  private zone() {
    return this.model?.timezones?.length === 1 ? this.model.timezones[0] : 'UTC'
  }

  private sizeAxis() {
    if (!this.range) return
    this.rendered = undefined
    this.viewportWidth = this.width()
    const gutter = this.gutter()
    this.axis = new Axis(
      this.range,
      this.scale(),
      this.viewportWidth,
      this.fit,
      this.zone(),
      gutter,
    )
    this.root.style.setProperty('--nv-native-gutter', `${gutter}px`)
    this.root.toggleAttribute('data-wide-order', this.options.view === 'order' && gutter >= 340)
    this.content.style.width = `${gutter + this.axis.width}px`
  }

  private rebuild() {
    if (!this.model) return
    this.layout = project(this.model, this.options, this.collapsed)
    this.body.style.height = `${this.layout.height}px`
    const order = this.options.view === 'order'
    const group = this.options.groupBy ?? 'workCenter'
    const heading = order
      ? '工单 / 工序'
      : (this.model.groupDimensions?.find(({ key }) => key === group)?.label ?? '资源')
    this.header.lastElementChild!.replaceChildren(
      node('span', 'column-title', heading),
      ...(order ? [node('span', 'order-progress', '工单进度')] : []),
      node('span', 'column-measure', order ? '工时' : '方案利用率'),
    )
    this.sizeAxis()
    this.render()
  }

  private seek(time: number, center = false) {
    const x = this.axis!.x(time) - (center ? this.width() / 2 : 0)
    this.root.scrollLeft = Math.max(0, Math.min(this.axis!.width - this.width(), x))
    this.render()
  }

  private reveal(taskId: string) {
    let position = this.layout?.positions.get(taskId)
    if (!position && this.model) {
      const parent = this.model.tasks.find(({ id }) => id === taskId)?.parentId
      if (parent && this.collapsed.delete(parent)) {
        this.rebuild()
        position = this.layout?.positions.get(taskId)
      }
    }
    if (!position || !this.axis) return
    const y = position.row.y + position.item.track * ROW
    if (y < this.root.scrollTop || y + ROW > this.root.scrollTop + this.height())
      this.root.scrollTop = Math.max(0, y - this.height() / 2)
    this.seek(position.item.start, true)
  }

  private scheduleRender = () => {
    if (this.frame != null) return
    this.frame = requestAnimationFrame(() => {
      this.frame = undefined
      this.render(false)
    })
  }

  private formatter(key: string, options: Intl.DateTimeFormatOptions) {
    let formatter = this.formatters.get(key)
    if (!formatter) {
      formatter = new Intl.DateTimeFormat(this.options.locale, options)
      this.formatters.set(key, formatter)
    }
    return formatter
  }

  private displayTime(time: number, zone: string) {
    if (!zone) return '工厂时区未解析'
    return this.formatter(`timestamp:${zone}`, {
      timeZone: zone,
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(time)
  }

  private taskFacts = (task: ScheduleTask) => {
    let facts = this.facts.get(task)
    if (!facts) {
      facts = taskFactRows(task)
      if (task.type === 'operation') {
        const zone = task.timezone ?? this.zone()
        facts.unshift([
          '排程时间',
          `${this.displayTime(Date.parse(task.startUtc), zone)}–${this.displayTime(Date.parse(task.endUtc), zone)}`,
        ])
      }
      this.facts.set(task, facts)
    }
    return facts
  }

  private render(force = true) {
    const { axis, layout } = this
    if (!axis || !layout) return
    const scrollTop = Math.max(0, this.root.scrollTop)
    const scrollLeft = Math.max(0, Math.min(axis.width - this.width(), this.root.scrollLeft))
    const right = Math.min(axis.width, scrollLeft + this.width())
    const viewportBottom = Math.min(layout.height, scrollTop + this.height())
    const previous = this.rendered
    if (
      !force &&
      previous &&
      scrollLeft >= previous.left &&
      right <= previous.right &&
      scrollTop >= previous.top &&
      viewportBottom <= previous.bottom
    ) {
      this.reportViewport(axis, scrollLeft, right)
      return
    }
    const left = Math.max(0, scrollLeft - 160)
    const paddedRight = Math.min(axis.width, right + 160)
    const clip = { start: axis.time(left), end: axis.time(paddedRight) }
    const top = Math.max(0, scrollTop - 4 * ROW)
    const bottom = viewportBottom + 4 * ROW
    this.rendered = { left, right: paddedRight, top, bottom }
    const fragment = document.createDocumentFragment()
    const count = lowerBound(layout.rows, (row) => row.y + row.height <= top)
    this.renderRuler(axis, clip.start, clip.end, fragment, top, bottom - top)
    for (let i = count; i < layout.rows.length; i++) {
      const row = layout.rows[i]
      if (row.y >= bottom) break
      const y = Math.max(top, row.y)
      const height = Math.min(bottom, row.y + row.height) - y
      renderRow(
        fragment,
        axis,
        clip,
        row,
        y,
        height,
        this.options.readOnly,
        this.selected,
        this.search,
        this.collapsed,
        this.taskFacts,
      )
    }
    renderLinks(fragment, layout.links, axis, clip.start, clip.end, top, bottom)
    const focused = this.root.contains(document.activeElement)
      ? (document.activeElement as HTMLElement)
      : undefined
    const id = focused?.closest<HTMLElement>('[data-task-id]')?.dataset.taskId
    this.body.replaceChildren(fragment)
    this.refreshNowLine()
    if (id) {
      const bar = this.body.querySelector(`[data-task-id="${CSS.escape(id)}"]`)
      if (bar instanceof HTMLButtonElement) bar.focus({ preventScroll: true })
      else
        bar
          ?.querySelector<HTMLElement>(
            focused?.dataset.conflictTask ? '[data-conflict-task]' : '.nv-native-task',
          )
          ?.focus({ preventScroll: true })
    }
    this.reportViewport(axis, scrollLeft, right)
  }

  private refreshNowLine = () => {
    const { axis, model, rendered } = this
    if (document.hidden || !axis || !model || !rendered) return
    const now = Date.now()
    const x = axis.x(now)
    if (
      x < rendered.left ||
      x > rendered.right ||
      !(now >= Date.parse(model.horizon.startUtc) && now <= Date.parse(model.horizon.endUtc))
    ) {
      this.nowLine?.remove()
      return
    }
    this.nowLine ??= node('div', 'now')
    box(this.nowLine, axis.gutter + x, rendered.top, 1, rendered.bottom - rendered.top)
    if (this.nowLine.parentElement !== this.body) this.body.append(this.nowLine)
  }

  private reportViewport(axis: Axis, left: number, right: number) {
    const startUtc = new Date(axis.time(left)).toISOString()
    const endUtc = new Date(axis.time(right)).toISOString()
    if (this.viewport?.startUtc !== startUtc || this.viewport?.endUtc !== endUtc) {
      this.viewport = { startUtc, endUtc }
      this.emit('viewportChanged', this.viewport)
    }
  }

  private renderRuler(
    axis: Axis,
    start: number,
    end: number,
    body: DocumentFragment,
    top: number,
    height: number,
  ) {
    const scale = this.scale()
    const step = STEPS[scale]
    const zones = this.model?.timezones?.length ? this.model.timezones : [this.zone()]
    const locale = this.options.locale
    const ruler = document.createDocumentFragment()
    const upper =
      scale === 'month' || DAY * axis.pixelsPerMs < 2
        ? 'year'
        : (scale === 'hour' || scale === 'shift') && DAY * axis.pixelsPerMs >= 48
          ? undefined
          : 'month'
    const add = (major: boolean) => {
      const options: Intl.DateTimeFormatOptions = major
        ? upper === undefined
          ? { month: 'short', day: 'numeric' }
          : upper === 'year'
            ? { year: 'numeric' }
            : { year: 'numeric', month: 'short' }
        : scale === 'hour' || scale === 'shift'
          ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
          : { month: 'numeric', day: 'numeric' }
      const formats = zones.map((zone) =>
        this.formatter(`${locale}:${zone}:${scale}:${major}:${upper}`, {
          ...options,
          timeZone: zone,
        }),
      )
      // Fit selects a coarser label interval to keep the number of grid cells bounded.
      const interval = major ? DAY : step * Math.max(1, Math.ceil(48 / (axis.pixelsPerMs * step)))
      for (const tick of axis.ticks(start, end, interval, major ? upper : undefined)) {
        const text = formats
          .map((format, index) =>
            formats.length > 1
              ? `${zones[index]} ${format.format(tick.time)}`
              : format.format(tick.time),
          )
          .join(' / ')
        const element = box(
          node('div', 'tick', major ? undefined : text),
          axis.gutter + axis.x(tick.start),
          major ? 0 : HEADER / 2,
          axis.x(tick.end) - axis.x(tick.start),
          HEADER / 2,
        )
        element.title = text
        if (major) {
          element.classList.add('nv-native-major-tick')
          element.append(node('span', 'major-title', text))
        }
        ruler.append(element)
        if (!major)
          body.append(
            box(node('div', 'gridline'), axis.gutter + axis.x(tick.start), top, 1, height),
          )
      }
    }
    add(true)
    const shifts =
      scale === 'shift' && !this.fit ? [...(this.shiftStarts?.within(start, end) ?? [])] : []
    if (shifts.length) {
      const time = this.formatter(`shift:${locale}:${this.zone()}`, {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: this.zone(),
      })
      for (const shift of shifts) {
        const left = axis.x(Math.max(start, shift.start))
        const x = axis.gutter + left
        const width = axis.x(Math.min(end, shift.end)) - left
        const label = `${time.format(shift.start)} · ${[...shift.codes].join(' / ')}`
        const tick = box(node('div', 'tick', label), x, HEADER / 2, width, HEADER / 2)
        tick.title = label
        ruler.append(tick)
        body.append(box(node('div', 'gridline'), x, top, 1, height))
      }
    } else {
      add(false)
    }
    this.ruler.replaceChildren(ruler)
  }

  private click = (event: MouseEvent) => {
    if (this.suppressClick && event.detail > 0) {
      this.suppressClick = false
      return
    }
    const target = event.target as HTMLElement
    const collapse = target.closest<HTMLElement>('[data-collapse]')?.dataset.collapse
    if (collapse) {
      if (!this.collapsed.delete(collapse)) this.collapsed.add(collapse)
      this.rebuild()
      this.body
        .querySelector<HTMLElement>(`[data-collapse="${CSS.escape(collapse)}"]`)
        ?.focus({ preventScroll: true })
      return
    }
    const conflict = target.closest<HTMLElement>('[data-conflict-task]')?.dataset.conflictTask
    if (conflict) this.emit('conflictClicked', { taskId: conflict })
    else {
      const id = target.closest<HTMLElement>('[data-task-id]')?.dataset.taskId
      if (id) this.applyCommand({ kind: 'selectTask', taskId: id })
    }
  }

  private pointerDown = (event: PointerEvent) => {
    this.suppressClick = false
    if (this.options.readOnly || this.drag || event.button !== 0) return
    const target = event.target as HTMLElement
    const mode = target.closest<HTMLElement>('[data-drag]')?.dataset.drag as
      | Drag['mode']
      | undefined
    const id = target.closest<HTMLElement>('[data-task-id]')?.dataset.taskId
    const item = id ? this.layout?.positions.get(id) : undefined
    if (!mode || !item) return
    const preview = node('div', 'drag-preview')
    preview.hidden = true
    this.content.append(preview)
    const bounds = this.root.getBoundingClientRect()
    this.drag = {
      bounds,
      pointer: event.pointerId,
      mode,
      x: event.clientX,
      y: event.clientY,
      scrollX: this.root.scrollLeft,
      item,
      preview,
      active: false,
    }
  }

  private dragPosition(event: PointerEvent, drag: Drag) {
    const axis = this.axis!
    const { item, row } = drag.item
    const step = SNAP[this.scale()]
    const shift =
      Math.round(
        (event.clientX - drag.x + this.root.scrollLeft - drag.scrollX) / axis.pixelsPerMs / step,
      ) * step
    let start = item.start + (drag.mode === 'end' ? 0 : shift)
    let end = item.end + (drag.mode === 'start' ? 0 : shift)
    if (drag.mode === 'start') start = Math.min(start, end - Math.min(step, item.end - item.start))
    if (drag.mode === 'end') end = Math.max(end, start + Math.min(step, item.end - item.start))
    const y = event.clientY - drag.bounds.top + this.root.scrollTop - HEADER
    const rows = this.layout!.rows
    const resourceMove = this.options.view === 'resource' && drag.mode === 'move'
    const candidate = resourceMove ? rows[lowerBound(rows, (row) => row.y + row.height <= y)] : row
    const destination = candidate === row || candidate?.dropResourceId ? candidate : undefined
    return {
      start,
      end,
      destination:
        event.clientX < drag.bounds.left + axis.gutter ||
        event.clientX >= drag.bounds.right ||
        y < this.root.scrollTop ||
        event.clientY >= drag.bounds.bottom
          ? undefined
          : destination,
    }
  }

  private pointerMove = (event: PointerEvent) => {
    const drag = this.drag
    if (!drag || event.pointerId !== drag.pointer) return
    if (!drag.active && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return
    if (!drag.active) {
      this.suppressClick = true
      if (drag.item.item.task.locked) {
        this.cancelDrag()
        this.emit('lockedDragAttempt', { taskId: drag.item.item.task.id })
        return
      }
      drag.active = true
      this.root.setPointerCapture(event.pointerId)
    }
    const { start, end, destination } = this.dragPosition(event, drag)
    const axis = this.axis!
    drag.preview.hidden = !destination
    if (!destination) return
    const row = drag.item.row
    const track = destination === row ? drag.item.item.track : 0
    box(
      drag.preview,
      axis.gutter + axis.x(start),
      HEADER + destination.y + track * ROW + 5,
      Math.max(3, axis.x(end) - axis.x(start)),
      ROW - 10,
    )
    const timezone = drag.item.item.task.timezone ?? this.zone()
    drag.preview.textContent = `${this.displayTime(start, timezone)} → ${this.displayTime(end, timezone)}`
  }

  private pointerUp = (event: PointerEvent) => {
    const drag = this.drag
    if (!drag || event.pointerId !== drag.pointer) return
    const { start, end, destination } = this.dragPosition(event, drag)
    const { task } = drag.item.item
    this.cancelDrag()
    if (!drag.active || !destination || end <= start) return
    const reassigned = destination !== drag.item.row && !!destination.id
    if (!reassigned && start === drag.item.item.start && end === drag.item.item.end) return
    const kind: TaskDragPayload['kind'] =
      drag.mode !== 'move' ? 'resize' : reassigned ? 'reassign' : 'move'
    this.emit('taskDragEnd', {
      taskId: task.id,
      operationId: task.operationId,
      startUtc: new Date(start).toISOString(),
      endUtc: new Date(end).toISOString(),
      ...(reassigned
        ? {
            destinationLane: {
              key: this.options.groupBy ?? 'workCenter',
              id: destination.id,
              label: destination.label,
            },
          }
        : {}),
      resourceId: reassigned ? destination.dropResourceId : task.resourceId,
      kind,
    })
  }

  private cancelReleasedPointer = (event: PointerEvent) => {
    if (this.drag?.pointer === event.pointerId) this.cancelDrag()
  }

  private cancelDrag = () => {
    const drag = this.drag
    this.drag = undefined
    if (!drag) return
    drag.preview.remove()
    if (this.root.hasPointerCapture(drag.pointer)) this.root.releasePointerCapture(drag.pointer)
  }

  private keyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this.drag) this.cancelDrag()
  }
}
