import { mount } from '@vue/test-utils'
import { NvScanBar } from '@nerv-iip/ui-mobile'
import { describe, expect, it } from 'vitest'
import WmsOperationalCandidatePicker from './WmsOperationalCandidatePicker.vue'
import pickerSource from './WmsOperationalCandidatePicker.vue?raw'

const locationOptions = [
  { value: 'A-01', label: 'A-01', hint: 'SITE-1 · SKU-1' },
  { value: 'B-02', label: 'B-02', hint: 'SITE-1 · SKU-2' },
]
const lotOptions = [{ value: 'LOT-A', label: 'LOT-A', hint: 'SKU-1 · A-01' }]

function mountPicker(showLot = true) {
  return mount(WmsOperationalCandidatePicker, {
    props: {
      locationOptions,
      lotOptions,
      showLot,
      ready: true,
      searchKeyword: '',
      truncated: true,
    },
  })
}

describe('WMS operational candidate picker', () => {
  it.each([
    ['库位', '全部库位', 'B-02', 'update:locationCode'],
    ['批次', '全部批次', 'LOT-A', 'update:lotNo'],
  ] as const)('确认选择后才应用当前范围的%s候选', async (title, all, choice, event) => {
    const wrapper = mountPicker()
    expect(wrapper.text()).toContain('候选已截断')
    await wrapper.get('button[aria-expanded]').trigger('click')
    await wrapper
      .findAll('[role="button"]')
      .find((cell) => cell.text().startsWith(title))!
      .trigger('click')
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    const option = (label: string) =>
      [...dialog.querySelectorAll('button')].find((button) => button.textContent.trim() === label)!
    expect(option(all).getAttribute('aria-pressed')).toBe('true')
    option(choice).click()
    expect(wrapper.emitted(event)).toBeUndefined()
    option('确定').click()
    expect(wrapper.emitted(event)).toEqual([[choice]])
  })

  it('uses candidates first and keeps an unmatched scan as an explicit unverified filter', async () => {
    const wrapper = mountPicker()
    const scanner = wrapper.findComponent(NvScanBar)

    scanner.vm.$emit('scan', 'A-01')
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('update:locationCode')?.at(-1)).toEqual(['A-01'])

    scanner.vm.$emit('scan', 'UNKNOWN')
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('update:locationCode')?.at(-1)).toEqual(['UNKNOWN'])
    expect(wrapper.emitted('scanOverrideChange')).toContainEqual(['location', 'UNKNOWN'])
    await wrapper.setProps({ scanOverrides: { location: 'UNKNOWN' } })
    expect(wrapper.text()).toContain('已按扫码值筛选')
    expect(wrapper.text()).toContain('不在当前候选中')

    await wrapper
      .findAll('button')
      .find((button) => button.text() === '批次候选')!
      .trigger('click')
    expect(wrapper.text()).toContain('UNKNOWN')
    expect(wrapper.text()).toContain('清除扫码筛选')

    const clearButton = wrapper.findAll('button').find((button) => button.text() === '清除扫码筛选')
    expect(clearButton).toBeDefined()
    await clearButton!.trigger('click')
    expect(wrapper.emitted('update:locationCode')?.at(-1)).toEqual([undefined])
  })

  it('does not render lot controls for count candidates', () => {
    const wrapper = mountPicker(false)

    expect(wrapper.find('input[placeholder="扫描当前范围库位候选"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('批次候选')
  })

  it('keeps the PDA picker independent of the desktop component package', () => {
    expect(pickerSource).not.toMatch(/['"]@nerv-iip\/ui(?:\/|['"])/)
  })

  it('fails closed before scope readiness and exposes retryable candidate errors', async () => {
    const unready = mount(WmsOperationalCandidatePicker, {
      props: {
        locationOptions,
        lotOptions,
        ready: false,
      },
    })
    expect(unready.text()).toContain('请先选择可用作业范围')
    expect(unready.findComponent(NvScanBar).exists()).toBe(false)

    const failed = mount(WmsOperationalCandidatePicker, {
      props: {
        locationOptions: [],
        lotOptions: [],
        ready: true,
        error: new Error('network'),
      },
    })
    expect(failed.text()).toContain('候选加载失败')
    expect(failed.text()).not.toContain('暂无库位候选')
    await failed.get('[data-testid="candidate-retry"]').trigger('click')
    expect(failed.emitted('retry')).toHaveLength(1)
  })
})
