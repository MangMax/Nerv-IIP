import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import Cell from './Cell.vue'

describe('NvCell keyboard activation', () => {
  it.each(['Enter', ' '])('emits one click for the %s key when interactive', async (key) => {
    const wrapper = mount(Cell, { props: { title: '生产作业', arrow: true } })

    await wrapper.get('[role="button"]').trigger('keydown', { key })

    expect(wrapper.emitted('click')).toHaveLength(1)
  })

  it.each(['Enter', ' '])('preserves the native %s key on a nested input', (key) => {
    const wrapper = mount(Cell, {
      props: { title: '加急插单' },
      slots: { value: '<button type="button" role="switch">加急插单</button>' },
    })
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    wrapper.get('button').element.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('does not make an informational cell keyboard interactive', async () => {
    const wrapper = mount(Cell, { props: { title: '工号', value: 'EMP-049' } })

    await wrapper.get('[data-slot="cell"]').trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('click')).toBeUndefined()
  })
})
