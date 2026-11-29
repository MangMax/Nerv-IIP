import { flushPromises, mount } from '@vue/test-utils'
import { SchedulingToolbar, type ScheduleModel } from '@nerv-iip/scheduling'
import { beforeEach, expect, it } from 'vitest'
import SchedulingDraftBoard from './SchedulingDraftBoard.vue'
import { createPinia, setActivePinia } from 'pinia'

beforeEach(() => setActivePinia(createPinia()))

it('restores visible lookup highlighting and selection after switching charts', async () => {
  const model: ScheduleModel = {
    tasks: [
      {
        id: 'A-001',
        orderId: 'WO-260930-001',
        operationId: 'OP-10',
        operationSequence: 10,
        type: 'operation',
        text: '车削',
        startUtc: '2026-09-30T02:00:00Z',
        endUtc: '2026-09-30T05:00:00Z',
        locked: false,
        hasConflict: true,
        conflictReason: 'capacity',
      },
    ],
    resources: [],
    links: [],
    loads: [],
    conflicts: [
      {
        id: 'c1',
        taskId: 'A-001',
        reason: 'capacity',
        severity: 'error',
        message: '工作中心与另一工序占用重叠',
      },
    ],
    unscheduled: [],
    changes: [],
    horizon: { startUtc: '2026-09-30T00:00:00Z', endUtc: '2026-10-01T00:00:00Z' },
    meta: { planId: 'PLAN-260930-001', status: 'generated', algorithmVersion: 'aps-lite-v1' },
  }
  const wrapper = mount(SchedulingDraftBoard, { props: { model } })
  await flushPromises()
  wrapper.findComponent(SchedulingToolbar).vm.$emit('update:search', '车削')
  await flushPromises()
  expect(wrapper.get('[data-view="order"] [data-task-id="A-001"]').attributes('data-search')).toBe(
    'match',
  )
  const resourceTab = wrapper.findAll('[role="tab"]').find((tab) => tab.text() === '资源排产板')!
  await resourceTab.trigger('focus')
  await resourceTab.trigger('mousedown')
  await flushPromises()
  const task = wrapper.get('[data-view="resource"] [data-task-id="A-001"]')
  expect(task.attributes('data-search')).toBe('match')
  expect(task.get('button').attributes('aria-pressed')).toBe('true')
  for (const view of ['资源排产板', '工单甘特']) {
    const tab = wrapper.findAll('[role="tab"]').find((tab) => tab.text() === view)!
    await tab.trigger('focus')
    await tab.trigger('mousedown')
    await flushPromises()
    await wrapper.get('[aria-label="关闭工序详情"]').trigger('click')
    await wrapper.get('[data-conflict-task="A-001"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="scheduling-draft-task-detail"]').text()).toContain(
      '工作中心与另一工序占用重叠',
    )
  }
  wrapper.unmount()
})
