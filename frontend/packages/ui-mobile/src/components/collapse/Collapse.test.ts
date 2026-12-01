import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import Collapse from './Collapse.vue'

it('returns focus to the heading when a controlled panel closes and preserves its draft', async () => {
  const wrapper = mount(Collapse, {
    attachTo: document.body,
    props: { open: true, title: '未完工单' },
    slots: { default: '<input aria-label="工单号">' },
  })
  try {
    const field = wrapper.get('input')
    await field.setValue('WO-01')
    field.element.focus()
    await wrapper.setProps({ open: false })

    expect(document.activeElement).toBe(wrapper.get('button').element)
    expect(field.element.closest('[inert]')).not.toBeNull()

    await wrapper.setProps({ open: true })
    expect(field.element.closest('[inert]')).toBeNull()
    expect(wrapper.get('input').element.value).toBe('WO-01')
  } finally {
    wrapper.unmount()
  }
})
