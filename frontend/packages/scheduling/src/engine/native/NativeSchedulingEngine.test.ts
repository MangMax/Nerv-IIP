import { describe, expect, it, vi } from 'vitest'
import { toModel } from '../../model/aps-mapper'
import { samplePlan, samplePlanWithCalendar } from '../../model/fixtures'
import { makeLargePlan } from '../../model/perf-fixtures'
import { runEngineConformance } from '../conformance'
import type { SchedulingEngineOptions } from '../engine'
import { NativeSchedulingEngine } from './NativeSchedulingEngine'

describe('NativeSchedulingEngine contract', () => {
  runEngineConformance(() => new NativeSchedulingEngine())
})

function mount(options: Partial<SchedulingEngineOptions> = {}) {
  const host = document.createElement('div')
  const engine = new NativeSchedulingEngine()
  engine.mount(host, {
    view: 'order',
    readOnly: false,
    scale: 'hour',
    theme: { isDark: false, tokens: {} },
    locale: 'zh',
    ...options,
  })
  const scroll = host.querySelector<HTMLElement>('[data-testid="native-schedule-timeline"]')!
  Object.defineProperties(scroll, {
    clientWidth: { value: 496 },
    clientHeight: { value: 270 },
  })
  scroll.getBoundingClientRect = () => new DOMRect(0, 0, 496, 270)
  scroll.setPointerCapture = vi.fn()
  scroll.hasPointerCapture = () => false
  const task = (id: string) => host.querySelector<HTMLElement>(`[data-task-id="${id}"]`)
  return { host, scroll, engine, task }
}

function pointer(target: Element, type: string, x: number, y: number) {
  target.dispatchEvent(
    new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, bubbles: true }),
  )
}

function drag(target: Element, root: Element, dx: number, dy = 0) {
  pointer(target, 'pointerdown', 300, 70)
  pointer(root, 'pointermove', 300 + dx, 70 + dy)
  pointer(root, 'pointerup', 300 + dx, 70 + dy)
}

it('virtualizes 300 lanes and 3,000 operations and reveals a task outside both viewport axes', async () => {
  const { host, scroll, engine, task } = mount({ view: 'resource', laneOrder: 'directory' })
  const model = toModel(makeLargePlan(300, 10, 300))
  engine.setData(model)
  expect(host.querySelectorAll('[data-resource-lane]').length).toBeLessThan(20)
  expect(host.querySelectorAll('[data-task-id]').length).toBeLessThan(100)
  expect(host.querySelectorAll('.nv-native-tick').length).toBeLessThan(25)
  expect(task('a2999')).toBeNull()
  engine.applyCommand({ kind: 'revealTask', taskId: 'a2999' })
  expect(task('a2999')).toBeTruthy()
  expect(scroll.scrollLeft).toBeGreaterThan(20_000)
  expect(scroll.scrollTop).toBeGreaterThan(5_000)

  scroll.scrollLeft = 0
  scroll.scrollTop = 0
  scroll.dispatchEvent(new Event('scroll'))
  await new Promise(requestAnimationFrame)
  expect(task('a2999')).toBeNull()
  expect(task('a0')).toBeTruthy()
  engine.destroy()
})

it('opens at the first operation after a long empty interval and preserves the planner’s scroll on refresh', () => {
  const { engine, scroll, task } = mount()
  const model = toModel(samplePlan)
  model.horizon.startUtc = '2026-05-01T00:00:00.000Z'
  engine.setData(model)
  expect(scroll.scrollLeft).toBeGreaterThan(scroll.clientWidth)
  expect(task('a1')).not.toBeNull()
  scroll.scrollLeft = 40
  engine.setData(model)
  expect(scroll.scrollLeft).toBe(40)
  scroll.scrollLeft = 9000
  const next = toModel({ ...samplePlan, planId: 'another-plan' })
  engine.setData(next)
  expect(scroll.scrollLeft).toBeLessThan(9000)
  expect(task('a1')).not.toBeNull()
  engine.destroy()
})

it('collapses a work order, expands it on reveal, and keeps search context visible', () => {
  const { host, engine, task } = mount()
  engine.setData(toModel(samplePlan))
  const toggle = () => host.querySelector<HTMLButtonElement>('[data-collapse]')!
  expect(toggle().getAttribute('aria-label')).toBe('WO-001')
  expect(toggle().getAttribute('aria-expanded')).toBe('true')
  toggle().click()
  expect(toggle().getAttribute('aria-label')).toBe('WO-001')
  expect(toggle().getAttribute('aria-expanded')).toBe('false')
  expect(task('a1')).toBeNull()
  engine.applyCommand({ kind: 'revealTask', taskId: 'a1' })
  engine.applyCommand({ kind: 'setSearchHighlight', taskIds: ['a1'] })
  expect(task('a1')?.dataset.search).toBe('match')
  expect(task('a2')?.dataset.search).toBe('dim')
  engine.applyCommand({ kind: 'setSearchHighlight', taskIds: [] })
  expect(task('a2')?.dataset.search).toBeUndefined()
  engine.destroy()
})

it('emits snapped move and resize changes, blocks locked and read-only drags, and opens conflicts', () => {
  const { engine, scroll, task } = mount()
  const model = toModel(samplePlan)
  engine.setData(model)
  const move = vi.fn()
  const locked = vi.fn()
  const conflict = vi.fn()
  engine.on('taskDragEnd', move)
  engine.on('lockedDragAttempt', locked)
  engine.on('conflictClicked', conflict)

  drag(task('a1')!.querySelector('[data-drag="move"]')!, scroll, 16)
  expect(move).toHaveBeenLastCalledWith({
    taskId: 'a1',
    operationId: 'op-10',
    resourceId: 'WC-001',
    startUtc: '2026-06-10T08:15:00.000Z',
    endUtc: '2026-06-10T10:15:00.000Z',
    kind: 'move',
  })
  drag(task('a1')!.querySelector('[data-drag="end"]')!, scroll, 32)
  expect(move).toHaveBeenLastCalledWith(
    expect.objectContaining({
      startUtc: '2026-06-10T08:00:00.000Z',
      endUtc: '2026-06-10T10:30:00.000Z',
      kind: 'resize',
    }),
  )
  drag(task('a2')!.querySelector('[data-drag="move"]')!, scroll, 16)
  expect(locked).toHaveBeenCalledWith({ taskId: 'a2' })
  engine.applyCommand({ kind: 'setReadOnly', readOnly: true })
  expect(task('a1')?.querySelector('[data-drag]')).toBeNull()
  drag(task('a1')!.querySelector('button')!, scroll, 32)
  expect(move).toHaveBeenCalledTimes(2)
  task('a2')!.querySelector<HTMLButtonElement>('[data-conflict-task]')!.click()
  expect(conflict).toHaveBeenCalledWith({ taskId: 'a2' })
  expect(model.tasks.find(({ id }) => id === 'a1')?.startUtc).toBe(
    samplePlan.assignments![0].startUtc,
  )
  engine.destroy()
})

it('layers overlapping operations, reassigns to another lane, and hides unsourced KPIs', () => {
  const { host, engine, scroll, task } = mount({ view: 'resource', laneOrder: 'directory' })
  const model = toModel(samplePlan)
  const first = model.tasks.find(({ id }) => id === 'a1')!
  model.tasks.push({ ...first, id: 'overlap' })
  model.groupValues = {
    workCenter: [
      { id: 'WC-001', label: '车削' },
      { id: 'WC-002', label: '装配' },
    ],
  }
  engine.setData(model)
  expect(task('overlap')!.style.top).not.toBe(task('a1')!.style.top)
  expect(host.querySelector('[data-resource-lane="WC-002"]')?.textContent).not.toMatch(/0%|OEE/)
  const move = vi.fn()
  engine.on('taskDragEnd', move)
  drag(task('a1')!.querySelector('[data-drag="move"]')!, scroll, 0, 90)
  expect(move).toHaveBeenCalledWith(
    expect.objectContaining({
      taskId: 'a1',
      kind: 'reassign',
      resourceId: 'WC-002',
    }),
  )
  engine.destroy()
})

it('zooms from hours to real calendar shifts and distinguishes overdue tasks without a conflict', () => {
  const { host, engine, task } = mount({ view: 'resource' })
  const model = toModel(samplePlanWithCalendar)
  const operation = model.tasks.find((item) => item.id === 'a1')!
  operation.dueUtc = operation.startUtc
  operation.hasConflict = false
  engine.setData(model)
  engine.applyCommand({ kind: 'zoomOut' })
  expect(engine.getState().scale).toBe('shift')
  expect(host.querySelector('.nv-native-ruler')?.textContent).toContain('early-shift')
  expect(task('a1')?.hasAttribute('data-overdue')).toBe(true)
  expect(task('a1')?.querySelector('button')?.getAttribute('aria-label')).toContain('预计延期')
  operation.dueUtc = operation.endUtc
  engine.setData(model)
  expect(task('a1')?.hasAttribute('data-overdue')).toBe(false)
  engine.destroy()
})

it('updates the current line on an idle chart without replacing tasks or stealing keyboard focus', () => {
  vi.useFakeTimers()
  const { host, engine, task } = mount()
  try {
    vi.setSystemTime(new Date('2026-06-10T09:00:00Z'))
    engine.setData(toModel(samplePlan))
    const line = host.querySelector<HTMLElement>('.nv-native-now')!
    const before = line.style.left
    const operation = task('a1')
    vi.advanceTimersByTime(60_000)
    expect(line.style.left).not.toBe(before)
    expect(host.querySelector('.nv-native-now')).toBe(line)
    expect(task('a1')).toBe(operation)
    vi.setSystemTime(new Date('2026-06-11T12:00:00Z'))
    vi.advanceTimersByTime(60_000)
    expect(host.querySelector('.nv-native-now')).toBeNull()
  } finally {
    engine.destroy()
    vi.useRealTimers()
  }
})

it('shows calendar and maintenance windows under task bars and binds live theme tokens', () => {
  const { host, engine, scroll } = mount({ view: 'resource' })
  const model = toModel(samplePlanWithCalendar)
  model.tasks.find((task) => task.blockKind === 'changeover')!.text = '模具更换'
  model.horizon.endUtc = '2026-06-11T08:00:00Z'
  engine.setData(model)
  engine.applyCommand({ kind: 'fitToScreen' })
  expect(host.querySelector('.nv-native-nonworking')).toBeTruthy()
  expect(host.querySelector('.nv-native-shift')).toBeTruthy()
  const maintenance = host.querySelector<HTMLButtonElement>(
    'button[data-block-kind="maintenance"]',
  )!
  expect(maintenance.getAttribute('aria-label')).toBe('设备维护 · WC-002')
  expect(host.querySelector('[data-block-kind="changeover"]')?.getAttribute('aria-label')).toBe(
    '换型 · 模具更换 · WC-001',
  )
  const selected = vi.fn()
  engine.on('taskSelected', selected)
  expect(maintenance.getAttribute('aria-pressed')).toBe('false')
  maintenance.click()
  expect(
    host
      .querySelector('[data-block-kind="maintenance"][data-selected]')
      ?.getAttribute('aria-pressed'),
  ).toBe('true')
  expect(selected).toHaveBeenCalledWith({
    taskId: model.tasks.find((task) => task.blockKind === 'maintenance')!.id,
  })
  engine.applyCommand({
    kind: 'setTheme',
    theme: { isDark: true, tokens: { '--nv-brand': 'red' } },
  })
  expect(scroll.style.getPropertyValue('--nv-brand')).toBe('red')
  expect(scroll.style.colorScheme).toBe('dark')
  engine.destroy()
})

it.each(['order', 'resource'] as const)(
  'cancels drops outside the editable timeline in %s view',
  (view) => {
    const { engine, scroll, task } = mount({ view })
    engine.setData(toModel(samplePlan))
    const change = vi.fn()
    engine.on('taskDragEnd', change)
    const bar = task('a1')!.querySelector('[data-drag="move"]')!
    for (const [x, y] of [
      [200, 80],
      [500, 80],
      [330, 40],
      [330, 300],
    ]) {
      pointer(bar, 'pointerdown', 300, 70)
      pointer(scroll, 'pointermove', x, y)
      pointer(scroll, 'pointerup', x, y)
    }
    expect(change).not.toHaveBeenCalled()
    drag(bar, scroll, 16)
    expect(change).toHaveBeenCalledOnce()
    engine.destroy()
  },
)

it('can start a new drag after the previous pointer was released outside the chart', () => {
  const { engine, scroll, task } = mount()
  engine.setData(toModel(samplePlan))
  const change = vi.fn()
  engine.on('taskDragEnd', change)
  const bar = task('a1')!.querySelector('[data-drag="move"]')!
  pointer(bar, 'pointerdown', 300, 70)
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }))
  pointer(bar, 'pointerdown', 350, 70)
  pointer(scroll, 'pointermove', 366, 70)
  pointer(scroll, 'pointerup', 366, 70)
  expect(change).toHaveBeenCalledWith(
    expect.objectContaining({ startUtc: '2026-06-10T08:15:00.000Z' }),
  )
  engine.destroy()
})

it('places pending work on an empty equipment lane at the snapped time and rejects an aggregate or header drop', () => {
  const { host, engine } = mount({ view: 'resource', groupBy: 'resource' })
  const model = toModel({
    ...samplePlan,
    assignments: [],
    resourceLoads: [],
    validationContext: {
      horizonStartUtc: '2026-06-10T08:00:00Z',
      horizonEndUtc: '2026-06-10T12:00:00Z',
      resources: [
        { resourceId: 'CNC-01', workCenterId: 'WC' },
        { resourceId: 'CNC-02', workCenterId: 'WC' },
      ],
    },
  })
  engine.setData(model)
  expect(host.querySelector('[data-resource-lane="CNC-02"]')?.textContent).toContain('0 道工序')
  expect(engine.dropTargetAt(258, 103)).toEqual({
    resourceId: 'CNC-02',
    startUtc: '2026-06-10T08:15:00.000Z',
    clientX: 256,
    clientY: 108,
  })
  expect(engine.dropTargetAt(258, 20)).toBeUndefined()
  expect(engine.dropTargetAt(220, 104)).toBeUndefined()
  engine.applyCommand({ kind: 'setGroupBy', groupBy: 'workCenter' })
  expect(engine.dropTargetAt(258, 75)).toBeUndefined()
  engine.applyCommand({ kind: 'setGroupBy', groupBy: 'resource' })
  engine.applyCommand({ kind: 'setReadOnly', readOnly: true })
  expect(engine.dropTargetAt(258, 103)).toBeUndefined()
  engine.destroy()
})

it('limits device maintenance to its own equipment while showing center downtime and aggregate utilization', () => {
  const { host, engine, task } = mount({ view: 'resource', groupBy: 'resource' })
  const model = toModel({
    ...samplePlan,
    assignments: samplePlan.assignments?.map((op, i) => ({
      ...op,
      workCenterId: 'WC',
      resourceId: i === 0 ? 'WC' : 'CNC-1',
    })),
    resourceLoads: [
      { resourceId: 'WC', assignedMinutes: 120, availableMinutes: 100 },
      { resourceId: 'CNC-1', assignedMinutes: 30, availableMinutes: 200 },
    ],
    blockWindows: [
      {
        kind: 'maintenance',
        resourceId: 'WC',
        workCenterId: 'WC',
        startUtc: '2026-06-10T08:00:00Z',
        endUtc: '2026-06-10T09:00:00Z',
      },
      {
        kind: 'downtime',
        workCenterId: 'WC',
        startUtc: '2026-06-10T09:00:00Z',
        endUtc: '2026-06-10T10:00:00Z',
      },
    ],
  })
  engine.setData(model)
  const first = host.querySelector('[data-resource-lane="WC"]')!
  const second = host.querySelector('[data-resource-lane="CNC-1"]')!
  expect(first.textContent).toContain('设备维护')
  expect(first.textContent).toContain('120%')
  expect(second.textContent).not.toContain('设备维护')
  expect(second.textContent).toContain('计划停机')
  expect(task('a2')?.querySelector('[data-mark="locked"]')).toBeTruthy()
  engine.applyCommand({ kind: 'setGroupBy', groupBy: 'workCenter' })
  expect(host.querySelector('[data-resource-lane="WC"]')?.textContent).toContain('50%')
  engine.destroy()
})

it('keeps the server load ratio and shows actual draft production minutes after adding and returning split work', () => {
  const { host, engine } = mount({ view: 'resource', groupBy: 'resource' })
  const model = toModel({
    ...samplePlan,
    resourceLoads: [{ resourceId: 'WC-001', availableMinutes: 420, assignedMinutes: 120 }],
  })
  const base = model.tasks.find((task) => task.id === 'a1')!
  const extra = {
    ...base,
    id: 'drill',
    startUtc: '2026-06-10T10:00:00Z',
    endUtc: '2026-06-10T12:00:00Z',
    segments: [
      { startUtc: '2026-06-10T10:00:00Z', endUtc: '2026-06-10T10:30:00Z' },
      { startUtc: '2026-06-10T11:30:00Z', endUtc: '2026-06-10T12:00:00Z' },
    ],
  }
  engine.setData({ ...model, tasks: [...model.tasks, extra] })
  const lane = () => host.querySelector('[data-resource-lane="WC-001"]')!
  expect(host.querySelector('.nv-native-heading')?.textContent).toContain('方案利用率')
  expect(
    lane().querySelector('[aria-label="方案利用率 29% · 已排 120 / 可用 420 分钟"]'),
  ).toBeTruthy()
  expect(lane().textContent).toContain('草案生产 180 分（+60）')
  engine.setData(model)
  expect(lane().textContent).not.toContain('草案生产')
  engine.destroy()
})
