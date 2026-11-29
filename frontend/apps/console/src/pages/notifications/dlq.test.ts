import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'

import DeadLetterPage from './dlq.vue'

const deadLetterState = vi.hoisted(() => ({
  allError: { value: undefined as Error | undefined },
  consumerNameFilter: { __v_isRef: true, value: '' },
  detailPending: { __v_isRef: true, value: false },
  eventTypeFilter: { __v_isRef: true, value: '' },
  ignore: vi.fn(),
  ignorePending: { __v_isRef: true, value: false },
  listError: { __v_isRef: true, value: undefined as Error | undefined },
  listPending: { __v_isRef: true, value: false },
  metricsPending: { __v_isRef: true, value: false },
  refreshDeadLetters: vi.fn(),
  replay: vi.fn(),
  replayBatchPending: { __v_isRef: true, value: false },
  replayFiltered: vi.fn(),
  replayPending: { __v_isRef: true, value: false },
  selectedDeadLetterId: { __v_isRef: true, value: undefined as string | undefined },
  statusFilter: { __v_isRef: true, value: 'Pending' },
}))

const toastState = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}))

vi.mock('@nerv-iip/ui', async () => {
  const actual = await vi.importActual<typeof import('@nerv-iip/ui')>('@nerv-iip/ui')

  return {
    ...actual,
    toast: {
      ...toastState,
    },
  }
})

vi.mock('@/composables/usePermissions', () => ({ useHasPermission: () => computed(() => true) }))

const rows = [
  {
    id: '018f8b65-32d1-7111-9cde-0242ac120002',
    consumerName: 'notification.operation-task-failed',
    eventId: 'event-001',
    eventType: 'ops.OperationTaskFailed',
    eventVersion: 1,
    sourceService: 'ops',
    idempotencyKey: 'operation-task-failed:task-001',
    failureCode: 'handler-retry-exhausted',
    failureMessage: 'Handler failed.',
    status: 'Pending',
    deadLetteredAtUtc: '2026-05-21T00:00:00Z',
    replayedAtUtc: null,
  },
]

vi.mock('@/composables/useNotificationDeadLetters', () => ({
  useNotificationDeadLetters: () => ({
    consoleContext: computed(() => ({ organizationId: 'org-test', environmentId: 'env-test' })),
    allError: deadLetterState.allError,
    consumerNameFilter: deadLetterState.consumerNameFilter,
    deadLetters: computed(() => (deadLetterState.listError.value ? [] : rows)),
    listError: deadLetterState.listError,
    detailPending: deadLetterState.detailPending,
    eventTypeFilter: deadLetterState.eventTypeFilter,
    failedCount: computed(() => 0),
    ignore: deadLetterState.ignore,
    ignorePending: deadLetterState.ignorePending,
    listPending: deadLetterState.listPending,
    metricsPending: deadLetterState.metricsPending,
    pendingCount: computed(() => 1),
    refreshDeadLetters: deadLetterState.refreshDeadLetters,
    replay: deadLetterState.replay,
    replayBatchPending: deadLetterState.replayBatchPending,
    replayFiltered: deadLetterState.replayFiltered,
    replayPending: deadLetterState.replayPending,
    selectedDeadLetter: computed(() => ({
      ...rows[0],
      eventClrType: 'Nerv.IIP.Contracts.Ops.OperationTaskFailedIntegrationEvent',
      eventJson: '{"eventId":"event-001"}',
    })),
    selectedDeadLetterId: deadLetterState.selectedDeadLetterId,
    statusFilter: deadLetterState.statusFilter,
  }),
}))

describe('Notification DLQ page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    deadLetterState.allError.value = undefined
    deadLetterState.consumerNameFilter.value = ''
    deadLetterState.eventTypeFilter.value = ''
    deadLetterState.ignorePending.value = false
    deadLetterState.listError.value = undefined
    deadLetterState.listPending.value = false
    deadLetterState.metricsPending.value = false
    deadLetterState.replayBatchPending.value = false
    deadLetterState.replayPending.value = false
    deadLetterState.selectedDeadLetterId.value = rows[0].id
    deadLetterState.statusFilter.value = 'Pending'
    deadLetterState.ignore.mockResolvedValue(undefined)
    deadLetterState.refreshDeadLetters.mockResolvedValue(undefined)
    deadLetterState.replay.mockResolvedValue({ succeeded: true, status: 'Replayed' })
    deadLetterState.replayFiltered.mockResolvedValue({ items: [{ succeeded: true }] })
  })

  function mountPage() {
    return mount(DeadLetterPage, {
      attachTo: document.body,
      global: {
        stubs: {
          DefaultLayout: {
            template: '<main><slot /></main>',
          },
        },
      },
    })
  }

  it('distinguishes a failed list from a successful empty result', () => {
    deadLetterState.listError.value = new Error('network unavailable')
    const wrapper = mountPage()
    expect(wrapper.text()).toContain('未能读取队列')
    expect(wrapper.text()).not.toContain('暂无匹配死信消息')
    expect(wrapper.text()).not.toContain('0 条')
    wrapper.unmount()
  })

  it('renders filters, dead-letter rows and selected payload', async () => {
    const wrapper = mountPage()

    expect(wrapper.text()).toContain('死信队列')
    await flushPromises()
    const status = wrapper.get('#dlq-status')
    expect(status.text()).toBe('待重放')
    await status.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    const options = Array.from(document.querySelectorAll('[role="option"]'))
    expect(options.map((option) => option.textContent?.trim())).toContain('重放失败')
    const all = options.find((option) => option.textContent?.trim() === '全部')!
    all.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushPromises()
    expect(deadLetterState.statusFilter.value).toBe('')
    expect(wrapper.text()).not.toContain('Pending')
    expect(wrapper.text()).toContain('ops.OperationTaskFailed')
    expect(wrapper.text()).toContain('notification.operation-task-failed')
    expect(wrapper.text()).toContain('"eventId": "event-001"')
  })

  it('renders a placeholder for an invalid dead-letter timestamp', () => {
    const previous = rows[0].deadLetteredAtUtc
    rows[0].deadLetteredAtUtc = 'invalid-date'
    try {
      const wrapper = mountPage()
      expect(wrapper.get('tbody tr').text()).toContain('-')
      expect(wrapper.text()).not.toContain('invalid-date')
    } finally {
      rows[0].deadLetteredAtUtc = previous
    }
  })

  it('runs single and filtered replay actions', async () => {
    const wrapper = mountPage()

    await wrapper.find('button[aria-label="重放死信：event-001"]').trigger('click')
    await flushPromises()

    expect(deadLetterState.replay).toHaveBeenCalledWith(rows[0].id)

    await wrapper.get('button[aria-label="重放当前筛选死信"]').trigger('click')
    await flushPromises()
    const dialog = document.querySelector<HTMLElement>('[role="alertdialog"]')!
    expect(dialog.textContent).toContain('100 条')
    const cancel = [...dialog.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === '取消',
    )!
    cancel.click()
    await flushPromises()
    expect(deadLetterState.replayFiltered).not.toHaveBeenCalled()

    await wrapper.get('button[aria-label="重放当前筛选死信"]').trigger('click')
    await flushPromises()
    const confirm = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button'),
    ].find((button) => button.textContent?.trim() === '确认重放')!
    deadLetterState.replayFiltered.mockRejectedValueOnce(new Error('Replay unavailable'))
    confirm.click()
    await flushPromises()
    expect(deadLetterState.replayFiltered).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[role="alertdialog"]')?.contains(confirm)).toBe(true)

    confirm.click()
    await flushPromises()
    expect(deadLetterState.replayFiltered).toHaveBeenCalledTimes(2)
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    expect(toastState.info).toHaveBeenCalledWith('成功 1 条，失败 0 条，跳过 0 条')
  })

  it('requires an ignore reason before ignoring the selected dead letter', async () => {
    const wrapper = mountPage()

    expect(wrapper.find('button[aria-label="忽略选中死信"]').attributes('disabled')).toBeDefined()

    await wrapper.find('textarea').setValue('manual replacement processed')
    await wrapper.find('button[aria-label="忽略选中死信"]').trigger('click')
    await flushPromises()

    expect(deadLetterState.ignore).toHaveBeenCalledWith(rows[0].id, 'manual replacement processed')
    expect(toastState.success).toHaveBeenCalledWith('死信消息已忽略')
  })
})
