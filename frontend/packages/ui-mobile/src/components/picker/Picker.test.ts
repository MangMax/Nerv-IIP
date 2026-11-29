import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import Picker from './Picker.vue'

const options = [
  { label: '全部库位', value: '' },
  { label: '装配区 A1', value: 'A1' },
]

describe('Picker', () => {
  it.each(['确定', '取消'])('点击可见候选并%s时按选择提交或保留原值', async (action) => {
    const picker = mount(Picker, {
      props: { options, modelValue: '', open: false },
      global: {
        stubs: {
          BottomSheet: { props: ['open'], template: '<section v-if="open"><slot /></section>' },
          DialogTitle: { template: '<h2><slot /></h2>' },
        },
      },
    })
    await picker.setProps({ open: true })
    await nextTick()
    const candidate = picker.findAll('button').find((button) => button.text() === '装配区 A1')!
    await candidate.trigger('click')
    expect(candidate.attributes('aria-pressed')).toBe('true')
    expect(picker.emitted('update:modelValue')).toBeUndefined()

    await picker
      .findAll('button')
      .find((button) => button.text() === action)!
      .trigger('click')
    expect(picker.emitted('update:modelValue')).toEqual(action === '确定' ? [['A1']] : undefined)
    expect(picker.emitted('update:open')).toEqual([[false]])
    picker.unmount()
  })
})
