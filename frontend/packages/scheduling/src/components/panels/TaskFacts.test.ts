import { flushPromises, mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { toModel } from '../../model/aps-mapper'
import { samplePlan } from '../../model/fixtures'
import { taskFactRows, withWorkOrderFacts } from '../../model/task-facts'
import ResourceSchedulerBoard from '../ResourceSchedulerBoard.vue'
import TaskDetailPanel from './TaskDetailPanel.vue'
import TaskFacts from './TaskFacts.vue'

it('同一工序四处显示相同权威数值，并在页内展开真实商业关联', async () => {
  const model = withWorkOrderFacts(
    toModel({
      ...samplePlan,
      assignments: [
        {
          ...samplePlan.assignments![0],
          currentExecution: {
            workOrderProgress: { completedQuantity: 25, plannedQuantity: 100 },
            isMaterialReady: false,
            materialReadyUtc: null,
            equipmentState: 'Running',
            isEquipmentSourceFresh: false,
          },
        },
      ],
    }),
    [
      {
        workOrderId: 'WO-001',
        commercialSourceFacts: {
          status: 'available',
          salesOrders: [{ salesOrderNo: 'SO-261001-018', customerCode: 'CUST-018' }],
        },
      },
    ],
  )
  const task = model.tasks.find((item) => item.id === 'a1')!
  const table = mount(TaskFacts, { props: { task } })
  const detail = mount(TaskDetailPanel, { props: { task, readOnly: true } })
  const chart = mount(ResourceSchedulerBoard, { props: { model, readOnly: true } })
  await flushPromises()
  const card = chart.get('[data-task-id="a1"]')
  for (const [label, value] of taskFactRows(task)) {
    expect(table.text()).toContain(value)
    expect(detail.text()).toContain(value)
    expect(card.get('button').attributes('aria-description')).toContain(`${label} ${value}`)
    expect(card.attributes('title')).toContain(value)
  }
  await table.get('summary').trigger('click')
  expect(table.find('a').exists()).toBe(false)
  expect(table.get('details').text()).toContain('SO-261001-018')
  expect(detail.text()).not.toContain('进度25%')
  chart.unmount()
})

it('图面把商业关联渲染为文本', async () => {
  const model = toModel(samplePlan)
  model.tasks = model.tasks.map((task) =>
    task.id === 'a1'
      ? {
          ...task,
          commercialSourceFacts: {
            status: 'available' as const,
            salesOrders: [{ salesOrderNo: '<img src=x>', customerCode: 'A&B' }],
          },
        }
      : task,
  )
  const chart = mount(ResourceSchedulerBoard, { props: { model } })
  await flushPromises()
  const card = chart.get('[data-task-id="a1"]')
  expect(card.get('button').attributes('aria-description')).toContain('<img src=x>')
  expect(card.attributes('title')).toContain('A&B')
  expect(card.find('img').exists()).toBe(false)
  chart.unmount()
})
