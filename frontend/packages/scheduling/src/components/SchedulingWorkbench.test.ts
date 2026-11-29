import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { toModel } from '../model/aps-mapper'
import { samplePlan } from '../model/fixtures'
import SchedulingWorkbench from './SchedulingWorkbench.vue'

async function settle() {
  await flushPromises()
  await nextTick()
  await flushPromises()
}

describe('SchedulingWorkbench', () => {
  it('renders the order gantt view', async () => {
    const wrapper = mount(SchedulingWorkbench, {
      props: { model: toModel(samplePlan), defaultView: 'order' },
      attachTo: document.body,
    })
    await settle()
    expect(wrapper.find('[data-view="order"]').exists()).toBe(true)
    // 两个视图切换标签都在
    const tabLabels = wrapper.findAll('[role="tab"]').map((t) => t.text())
    expect(tabLabels.some((t) => t.includes('工单甘特'))).toBe(true)
    expect(tabLabels.some((t) => t.includes('资源排产板'))).toBe(true)
    wrapper.unmount()
  })

  it('renders the resource board view', async () => {
    const wrapper = mount(SchedulingWorkbench, {
      props: { model: toModel(samplePlan), defaultView: 'resource' },
      attachTo: document.body,
    })
    await settle()
    expect(wrapper.find('[data-view="resource"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('surfaces conflicts in business language in the side panel', async () => {
    const wrapper = mount(SchedulingWorkbench, {
      props: { model: toModel(samplePlan) },
      attachTo: document.body,
    })
    await settle()
    expect(wrapper.text()).toContain('产能不足')
    wrapper.unmount()
  })
})

it('keeps the selected detail current through undo and suppresses locking in read-only mode', async () => {
  const wrapper = mount(SchedulingWorkbench, {
    props: { model: toModel(samplePlan) },
    attachTo: document.body,
  })
  await settle()
  await wrapper.get('[data-task-id="a1"] button').trigger('click')
  const lockButton = () =>
    wrapper.findAll('button').find((button) => button.text().includes('锁定此工序'))
  await lockButton()!.trigger('click')
  expect(wrapper.text()).toContain('解锁(允许拖拽)')
  await wrapper.get('[aria-label="撤销"]').trigger('click')
  expect(lockButton()).toBeDefined()
  await wrapper.get('[aria-label="锁定为只读"]').trigger('click')
  expect(lockButton()).toBeUndefined()
  wrapper.unmount()
})

it('undo and release stay on the newly loaded plan', async () => {
  const release = vi.fn(async (_planId: string) => {})
  const wrapper = mount(SchedulingWorkbench, {
    props: { model: toModel(samplePlan), release },
    attachTo: document.body,
  })
  const second = toModel({ ...samplePlan, planId: 'plan-b' })
  await wrapper.setProps({ model: second })
  await settle()
  await wrapper.get('[data-task-id="a1"] button').trigger('click')
  await wrapper
    .findAll('button')
    .find((b) => b.text().includes('锁定此工序'))!
    .trigger('click')
  await wrapper.get('[aria-label="撤销"]').trigger('click')
  await wrapper
    .findAll('button')
    .find((b) => b.text().includes('发布'))!
    .trigger('click')
  await settle()
  expect(release).toHaveBeenCalledWith('plan-b')
  wrapper.unmount()
})
