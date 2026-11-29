import { shallowRef } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import InspectionRecordDetailSheet from './InspectionRecordDetailSheet.vue'

const sample = vi.hoisted(() => ({ result: 'passed' }))

vi.mock('@/composables/quality/useBusinessQuality', () => ({
  useQualityInspectionRecordDetail: () => ({
    record: shallowRef({
      inspectionRecordId: 'FA-REC-001',
      result: sample.result,
      skuCode: 'SKU-FA-001',
      sourceDocumentId: 'MO-20260823-001',
      inspectedQuantity: 1,
      resultLines: [],
    }),
    recordPending: shallowRef(false),
    recordError: shallowRef(undefined),
    refreshRecord: vi.fn(),
  }),
}))
vi.mock('@/composables/master-data/useSkuNames', () => ({
  useSkuNames: () => ({ resolveSkuName: () => '精密泵体' }),
}))
vi.mock('@/utils/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ principal: { permissionCodes: ['business.quality.ncr.manage'] } }),
}))

const stubs = {
  NvSheet: { template: '<section><slot /></section>' },
  NvSheetContent: { template: '<article><slot /></article>' },
  NvSheetDescription: { template: '<p><slot /></p>' },
  NvSheetHeader: { template: '<header><slot /></header>' },
  NvSheetTitle: { template: '<h2><slot /></h2>' },
  NvButton: { template: '<button type="button"><slot /></button>' },
  NvStatusBadge: { props: ['value'], template: '<span>{{ value }}</span>' },
  NvSpinner: { template: '<span />' },
}

describe('检验记录详情', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    sample.result = 'passed'
  })

  it.each([
    ['rejected', true],
    ['conditional-release', true],
    ['passed', false],
  ])('根据整张记录的判定 %s 显示开单入口', (result, canOpen) => {
    sample.result = String(result)
    const wrapper = mount(InspectionRecordDetailSheet, {
      props: {
        open: true,
        recordId: 'FA-REC-001',
        organizationId: 'org-1',
        environmentId: 'env-1',
      },
      global: { stubs },
    })
    expect(wrapper.text().includes('开立不合格品报告')).toBe(canOpen)
  })

  it('用户点击打印后调用浏览器打印，并保留当前详情内容', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      expect(document.body.classList.contains('printing-inspection-record')).toBe(true)
    })
    const wrapper = mount(InspectionRecordDetailSheet, {
      props: {
        open: true,
        recordId: 'FA-REC-001',
        organizationId: 'org-1',
        environmentId: 'env-1',
      },
      global: { stubs },
    })

    const printButton = wrapper
      .findAll('button')
      .find((button) => button.text().includes('打印检验记录'))
    expect(printButton).toBeDefined()
    await printButton?.trigger('click')

    expect(print).toHaveBeenCalledOnce()
    expect(document.body.classList.contains('printing-inspection-record')).toBe(false)
    expect(wrapper.find('[data-printable-inspection-record]').text()).toContain('FA-REC-001')
    expect(wrapper.text()).toContain('精密泵体')
  })
})
