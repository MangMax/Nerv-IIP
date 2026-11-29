import type { ScheduleAssignmentContract } from '@nerv-iip/api-client'
import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { toModel } from '../model/aps-mapper'
import { samplePlan } from '../model/fixtures'
import type { ScheduleModel } from '../model/types'
import { useSchedulingEdits } from './useSchedulingEdits'

describe('useSchedulingEdits', () => {
  it('moves a task on drag without changing its lock state, marks dirty, supports undo/redo', () => {
    const model = ref<ScheduleModel>(toModel(samplePlan))
    const edits = useSchedulingEdits(model, {
      preview: async () => model.value,
      release: async () => {},
    })
    expect(edits.dirty.value).toBe(false)
    const before = model.value.tasks.find((t) => t.id === 'a1')!.locked

    edits.onTaskDragEnd({
      taskId: 'a1',
      operationId: 'op-10',
      startUtc: '2026-06-10T09:00:00.000Z',
      endUtc: '2026-06-10T11:00:00.000Z',
      kind: 'move',
      resourceId: 'WC-001',
    })
    // 拖拽不改锁定状态(否则拖一次即锁死、无法再拖)。
    expect(model.value.tasks.find((t) => t.id === 'a1')!.locked).toBe(before)
    expect(model.value.tasks.find((t) => t.id === 'a1')!.startUtc).toBe('2026-06-10T09:00:00.000Z')
    expect(edits.dirty.value).toBe(true)
    expect(edits.canUndo.value).toBe(true)

    edits.undo()
    expect(model.value.tasks.find((t) => t.id === 'a1')!.startUtc).toBe('2026-06-10T08:00:00.000Z')
    expect(edits.dirty.value).toBe(false)

    edits.redo()
    expect(model.value.tasks.find((t) => t.id === 'a1')!.startUtc).toBe('2026-06-10T09:00:00.000Z')
  })

  it('keeps the moved single segment consistent through undo/redo and locked repreview (#4054 review)', async () => {
    const assignment = samplePlan.assignments![0]!
    const model = ref<ScheduleModel>(
      toModel({
        ...samplePlan,
        assignments: [
          {
            ...assignment,
            segments: [{ startUtc: assignment.startUtc, endUtc: assignment.endUtc }],
          },
        ],
      }),
    )
    let received: ScheduleAssignmentContract[] = []
    const edits = useSchedulingEdits(model, {
      preview: async (locked) => {
        received = locked
        return model.value
      },
      release: async () => {},
    })
    edits.onTaskDragEnd({
      taskId: 'a1',
      operationId: 'op-10',
      kind: 'move',
      startUtc: '2026-06-10T09:00:00.000Z',
      endUtc: '2026-06-10T11:00:00.000Z',
    })
    edits.undo()
    expect(model.value.tasks.find((task) => task.id === 'a1')?.segments).toEqual([
      { startUtc: assignment.startUtc, endUtc: assignment.endUtc },
    ])
    edits.redo()
    edits.setLocked('a1', true)
    await edits.repreview()
    expect(received[0]).toMatchObject({
      startUtc: '2026-06-10T09:00:00.000Z',
      endUtc: '2026-06-10T11:00:00.000Z',
      segments: [{ startUtc: '2026-06-10T09:00:00.000Z', endUtc: '2026-06-10T11:00:00.000Z' }],
    })
  })

  it('repreview replaces model with backend result and resets baseline', async () => {
    const model = ref<ScheduleModel>(toModel(samplePlan))
    const replaced: ScheduleModel = {
      ...toModel(samplePlan),
      meta: { planId: 'plan-2', status: 'preview', algorithmVersion: 'heuristic-1' },
    }
    let receivedLocked = 0
    const edits = useSchedulingEdits(model, {
      preview: async (locked) => {
        receivedLocked = locked.length
        return replaced
      },
      release: async () => {},
    })
    edits.onTaskDragEnd({
      taskId: 'a1',
      operationId: 'op-10',
      startUtc: '2026-06-10T09:00:00.000Z',
      endUtc: '2026-06-10T11:00:00.000Z',
      kind: 'move',
    })
    edits.setLocked('a1', true) // 用户显式锁定该落点,再重预览
    await edits.repreview()
    expect(receivedLocked).toBeGreaterThanOrEqual(2) // a1(显式锁定) + a2(本就锁定)
    expect(model.value.meta.planId).toBe('plan-2')
    expect(edits.dirty.value).toBe(false)
  })
})

it('keeps a reassignment in its destination lane through undo, redo, and locked repreview', async () => {
  const model = ref(toModel(samplePlan))
  let locked: ScheduleAssignmentContract[] = []
  const edits = useSchedulingEdits(model, {
    preview: async (assignments) => {
      locked = assignments
      return model.value
    },
    release: async () => {},
  })
  const target = () => model.value.tasks.find((task) => task.id === 'a1')!
  edits.onTaskDragEnd({
    taskId: 'a1',
    operationId: 'op-10',
    kind: 'reassign',
    resourceId: 'device-2',
    destinationLane: { key: 'workCenter', id: 'WC-002', label: '二号中心' },
    startUtc: target().startUtc,
    endUtc: target().endUtc,
  })
  expect(target().dimensions?.workCenter).toEqual({ id: 'WC-002', label: '二号中心' })
  edits.undo()
  expect(target().workCenterId).toBe('WC-001')
  edits.redo()
  edits.setLocked('a1', true)
  await edits.repreview()
  expect(locked.find((task) => task.assignmentId === 'a1')).toMatchObject({
    resourceId: 'device-2',
    workCenterId: 'WC-002',
  })
})

it('ignores the old plan preview after replacing the plan', async () => {
  const model = ref(toModel(samplePlan))
  let resolvePreview!: (next: ScheduleModel) => void
  const edits = useSchedulingEdits(model, {
    preview: () => new Promise((resolve) => (resolvePreview = resolve)),
    release: async () => {},
  })
  const previous = edits.repreview()
  edits.replaceModel(toModel({ ...samplePlan, planId: 'plan-b' }))
  edits.setLocked('a1', true)
  resolvePreview(toModel(samplePlan))
  await previous
  expect(model.value.meta.planId).toBe('plan-b')
  expect(edits.canUndo.value).toBe(true)
})

it('keeps the active release busy and history intact after an old release rejects', async () => {
  const model = ref(toModel(samplePlan))
  const pending = new Map<string, { resolve: () => void; reject: (error: Error) => void }>()
  const edits = useSchedulingEdits(model, {
    release: (planId) =>
      new Promise<void>((resolve, reject) => pending.set(planId, { resolve, reject })),
    preview: async () => model.value,
  })
  const oldId = model.value.meta.planId
  const oldRelease = edits.release()
  edits.replaceModel(toModel({ ...samplePlan, planId: 'plan-b' }))
  edits.setLocked('a1', true)
  const newRelease = edits.release()
  pending.get(oldId)!.reject(new Error('stale release'))
  expect(await oldRelease).toBe(false)
  expect(edits.error.value).toBeUndefined()
  expect(edits.busy.value).toBe(true)
  expect(edits.canUndo.value).toBe(true)
  pending.get('plan-b')!.resolve()
  expect(await newRelease).toBe(true)
  expect(edits.busy.value).toBe(false)
})

it('shifts both production segments across a break with undo, redo and locked repreview', async () => {
  const segments = [
    { startUtc: '2026-06-10T08:00:00.000Z', endUtc: '2026-06-10T09:00:00.000Z' },
    { startUtc: '2026-06-10T09:30:00.000Z', endUtc: '2026-06-10T10:00:00.000Z' },
  ]
  const model = ref(
    toModel({ ...samplePlan, assignments: [{ ...samplePlan.assignments![0], segments }] }),
  )
  let issued: ScheduleAssignmentContract[] = []
  const edits = useSchedulingEdits(model, {
    preview: async (locked) => {
      issued = locked
      return model.value
    },
    release: async () => {},
  })
  edits.onTaskDragEnd({
    taskId: 'a1',
    operationId: 'op-10',
    startUtc: '2026-06-10T09:00:00.000Z',
    endUtc: '2026-06-10T11:00:00.000Z',
    kind: 'move',
  })
  edits.undo()
  expect(model.value.tasks.find((t) => t.id === 'a1')?.segments).toEqual(segments)
  edits.redo()
  edits.setLocked('a1', true)
  await edits.repreview()
  expect(issued[0].segments).toEqual([
    { startUtc: '2026-06-10T09:00:00.000Z', endUtc: '2026-06-10T10:00:00.000Z' },
    { startUtc: '2026-06-10T10:30:00.000Z', endUtc: '2026-06-10T11:00:00.000Z' },
  ])
})
