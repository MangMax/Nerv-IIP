import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SwipeCell from './SwipeCell.vue'

describe('SwipeCell action focus', () => {
  it.each(['Escape', 'select'])('returns focus to the row after %s', async (action) => {
    const wrapper = mount(SwipeCell, {
      attachTo: document.body,
      props: { actions: [{ label: '暂停', value: 'pause' }] },
      slots: { default: '工单 42' },
    })
    try {
      const button = wrapper.get('button')
      button.element.focus()
      if (action === 'Escape') {
        await button.trigger('keydown', { key: 'Escape' })
        expect(wrapper.emitted('select')).toBeUndefined()
      } else {
        await button.trigger('click')
        expect(wrapper.emitted('select')).toEqual([['pause']])
      }
      expect(document.activeElement).toBe(wrapper.get('[role="group"]').element)
    } finally {
      wrapper.unmount()
    }
  })
})
