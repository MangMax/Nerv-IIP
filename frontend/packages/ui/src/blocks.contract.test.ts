import { describe, expect, it } from 'vitest'

import { resolveStatus } from './index'

describe('resolveStatus', () => {
  it('resolves a known status to a localized label + tone', () => {
    expect(resolveStatus('running')).toEqual({ label: '执行中', tone: 'info' })
    expect(resolveStatus('ready')).toEqual({ label: '可开工', tone: 'success' })
    expect(resolveStatus('blocked')).toEqual({ label: '阻塞', tone: 'danger' })
    expect(resolveStatus('ScheduleInvalidated')).toEqual({
      label: '排程已失效',
      tone: 'warning',
    })
    expect(resolveStatus('').tone).toBe('neutral')
    // ERP 采购订单的 PascalCase 状态码（#3875 走查时屏上直接印出了 PendingApproval）。
    expect(resolveStatus('PendingApproval').label).toBe('待审批')
  })
})
