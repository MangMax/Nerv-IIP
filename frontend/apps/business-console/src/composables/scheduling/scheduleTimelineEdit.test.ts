import type { BusinessConsoleSchedulePlan } from '@nerv-iip/api-client'
import { describe, expect, it } from 'vitest'
import { previewTimelineEdit } from './scheduleTimelineEdit'
import { useWorkingScheduleDraft } from './useWorkingScheduleDraft'

const utc = (hourMinute: string) => '2026-08-05T' + hourMinute + ':00.000Z'
function fixture(): BusinessConsoleSchedulePlan {
  const assignments = [
    {
      assignmentId: 'one',
      orderId: 'A',
      operationId: 'cut',
      operationSequence: 1,
      startUtc: utc('08:00'),
      endUtc: utc('09:00'),
      resourceId: 'press',
    },
    {
      assignmentId: 'two',
      orderId: 'A',
      operationId: 'pack',
      operationSequence: 2,
      startUtc: utc('09:10'),
      endUtc: utc('10:00'),
      resourceId: 'box',
    },
    {
      assignmentId: 'three',
      orderId: 'B',
      operationId: 'cut',
      operationSequence: 1,
      startUtc: utc('09:20'),
      endUtc: utc('09:50'),
      resourceId: 'press',
    },
  ]
  return {
    planId: 'plan',
    assignments,
    validationContext: {
      horizonStartUtc: utc('06:00'),
      horizonEndUtc: utc('18:00'),
      resources: [
        { resourceId: 'press', capacityUnits: 1 },
        { resourceId: 'box', capacityUnits: 1 },
      ],
      operations: assignments.map((task) => ({
        orderId: task.orderId,
        operationId: task.operationId,
        predecessorOperationIds: task.assignmentId === 'two' ? ['cut'] : [],
        splitPolicy: task.assignmentId === 'two' ? 'nonSplittable' : 'interruptible',
      })),
    },
  }
}
describe('planner timeline commands', () => {
  it('keeps production minutes, saves and reopens segments, and passes the split to repreview', () => {
    const plan = fixture()
    const draft = useWorkingScheduleDraft()
    draft.loadPlan(plan)
    draft.applyTimelineEdit({
      kind: 'split',
      taskId: 'one',
      segment: 0,
      afterMinutes: 20,
      pauseMinutes: 30,
    })
    const expected = [
      { startUtc: utc('08:00'), endUtc: utc('08:20') },
      { startUtc: utc('08:50'), endUtc: utc('09:30') },
    ]
    expect(draft.exportState().tasks?.find((task) => task.taskId === 'one')?.segments).toEqual(
      expected,
    )
    const reopened = useWorkingScheduleDraft()
    reopened.restoreSaved(plan, draft.exportState())
    reopened.lockModifiedTasks()
    expect(reopened.lockedAssignments.value[0]).toMatchObject({
      assignmentId: 'one',
      segments: expected,
    })
    reopened.undo()
    reopened.applyTimelineEdit({ kind: 'merge', taskId: 'one', segment: 0 })
    expect(reopened.exportState().tasks?.find((task) => task.taskId === 'one')).toMatchObject({
      startUtc: utc('08:00'),
      endUtc: utc('09:00'),
      segments: [{ startUtc: utc('08:00'), endUtc: utc('09:00') }],
    })
    reopened.undo()
    expect(reopened.exportState().tasks?.find((task) => task.taskId === 'one')?.segments).toEqual(
      expected,
    )
  })
  it('uses dependency and resource slack independently, and undoes the entire push as one change', () => {
    const draft = useWorkingScheduleDraft()
    draft.loadPlan(fixture())
    const times = () => draft.exportState().tasks?.map((task) => task.startUtc)
    draft.applyTimelineEdit({ kind: 'shift', taskIds: ['one'], minutes: 30, ripple: true })
    expect(times()).toEqual([utc('08:30'), utc('09:30'), utc('09:30')])
    draft.undo()
    expect(times()).toEqual([utc('08:00'), utc('09:10'), utc('09:20')])
    draft.applyTimelineEdit({
      kind: 'shift',
      taskIds: ['two', 'three'],
      minutes: -30,
      ripple: true,
    })
    expect(times()).toEqual([utc('07:40'), utc('08:40'), utc('08:50')])
    draft.undo()
    draft.applyTimelineEdit({
      kind: 'shift',
      taskIds: ['two', 'three'],
      minutes: 30,
      ripple: false,
    })
    expect(times()).toEqual([utc('08:00'), utc('09:40'), utc('09:50')])
  })
  it('preserves every interval when moving a segmented task and uses the real gap on its resource', () => {
    const draft = useWorkingScheduleDraft()
    draft.loadPlan(fixture())
    draft.applyTimelineEdit({
      kind: 'split',
      taskId: 'one',
      segment: 0,
      afterMinutes: 20,
      pauseMinutes: 120,
    })
    draft.applyTimelineEdit({ kind: 'shift', taskIds: ['one'], minutes: 10, ripple: true })
    const entries = draft.exportState().tasks!
    expect(entries.find((task) => task.taskId === 'one')?.segments).toEqual([
      { startUtc: utc('08:10'), endUtc: utc('08:30') },
      { startUtc: utc('10:30'), endUtc: utc('11:10') },
    ])
    expect(entries.find((task) => task.taskId === 'three')?.startUtc).toBe(utc('09:20'))
  })
  it('consumes only genuine free capacity after utilization reserve and before setup', () => {
    const plan = fixture()
    const press = plan.validationContext!.resources![0]
    press.utilizationRate = 0.5
    const third = plan.assignments![2]
    third.startUtc = utc('10:20')
    third.endUtc = utc('10:50')
    plan.validationContext!.operations![2].setupMinutes = 10
    const draft = useWorkingScheduleDraft()
    draft.loadPlan(plan)
    draft.applyTimelineEdit({ kind: 'shift', taskIds: ['one'], minutes: 30, ripple: true })
    // First operation reserves its machine until 10:00. The third needs setup at 10:10.
    expect(draft.exportState().tasks?.find((task) => task.taskId === 'three')?.startUtc).toBe(
      utc('10:40'),
    )
    draft.undo()
    draft.applyTimelineEdit({ kind: 'shift', taskIds: ['three'], minutes: -30, ripple: true })
    expect(draft.exportState().tasks?.find((task) => task.taskId === 'one')?.startUtc).toBe(
      utc('07:40'),
    )
  })
  it('moves a segmented assignment as a single drag without changing its gaps', () => {
    const draft = useWorkingScheduleDraft()
    draft.loadPlan(fixture())
    draft.applyTimelineEdit({
      kind: 'split',
      taskId: 'one',
      segment: 0,
      afterMinutes: 20,
      pauseMinutes: 10,
    })
    draft.moveTask({
      kind: 'move',
      operationId: 'cut',
      taskId: 'one',
      startUtc: utc('08:30'),
      endUtc: utc('09:40'),
    })
    expect(draft.exportState().tasks?.find((task) => task.taskId === 'one')?.segments).toEqual([
      { startUtc: utc('08:30'), endUtc: utc('08:50') },
      { startUtc: utc('09:00'), endUtc: utc('09:40') },
    ])
  })
  it('rejects locked neighbors, unknown split eligibility, noninterruptible work and out-of-horizon shifts without partial edits', () => {
    const draft = useWorkingScheduleDraft()
    draft.loadPlan(fixture())
    draft.setLocked('two', true)
    const baseline = draft.exportState()
    const push = { kind: 'shift' as const, taskIds: ['one'], minutes: 30, ripple: true }
    expect(previewTimelineEdit(draft.model.value!, push).error).toContain('锁定')
    draft.applyTimelineEdit(push)
    expect(draft.exportState()).toEqual(baseline)
    expect(previewTimelineEdit(draft.model.value!, { ...push, minutes: -240 }).error).toContain(
      '窗口',
    )
    draft.setLocked('two', false)
    const split = {
      kind: 'split' as const,
      taskId: 'two',
      segment: 0,
      afterMinutes: 15,
      pauseMinutes: 5,
    }
    expect(previewTimelineEdit(draft.model.value!, split).error).toContain('连续生产')
    draft.loadPlan({ ...fixture(), validationContext: undefined })
    expect(previewTimelineEdit(draft.model.value!, split).error).toContain('历史方案')
  })
})
