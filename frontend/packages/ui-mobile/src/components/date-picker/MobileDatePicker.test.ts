import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MobileDatePicker from './MobileDatePicker.vue'

describe('MobileDatePicker', () => {
  it.each([
    ['2027-01-31', '2027-02-28'],
    ['2028-01-31', '2028-02-29'],
  ])('keeps the last available day when moving from %s into February', async (from, expected) => {
    const picker = mount(MobileDatePicker, {
      props: { modelValue: from, open: false, minYear: 2027, maxYear: 2028 },
      global: {
        stubs: {
          BottomSheet: { props: ['open'], template: '<section v-if="open"><slot /></section>' },
          DialogTitle: { template: '<h2><slot /></h2>' },
        },
      },
    })
    await picker.setProps({ open: true })
    await picker.get('[role="spinbutton"][aria-label="月"]').trigger('keydown', { key: 'ArrowUp' })
    expect(picker.get('[aria-label="日"]').attributes('aria-valuenow')).toBe(
      String(Number(expected.slice(-2))),
    )
    expect(picker.emitted('update:modelValue')).toBeUndefined()
    const confirm = picker.findAll('button').find((button) => button.text() === '确定')!
    await confirm.trigger('click')
    expect(picker.emitted('update:modelValue')).toEqual([[expected]])
    picker.unmount()
  })
})
