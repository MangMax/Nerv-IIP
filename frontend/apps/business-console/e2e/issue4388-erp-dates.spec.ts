import { expect, test } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { requireBrowserEvidenceOutputDir } from '../playwright.config'

// #3905 r1：真实页面及日期控件，HTTP fixture；不声明真实后端验收。
test('ERP 单据日期选择器保留布局、本地化显示及清除入口', async ({ page }) => {
  const out = requireBrowserEvidenceOutputDir()
  await mkdir(out, { recursive: true })
  const principal = {
    principalId: 'finance-01',
    principalType: 'User',
    loginName: 'finance.accountant',
    organizationId: 'org-001',
    environmentId: 'env-dev',
    permissionVersion: 1,
    permissionCodes: [
      'business.erp.procurement.read',
      'business.erp.procurement.manage',
      'business.erp.finance.read',
      'business.erp.finance.manage',
      'business.erp.sales.read',
      'business.erp.sales.manage',
    ],
  }
  const session = {
    principal,
    accessToken: 'ui-contract-access',
    refreshToken: 'ui-contract-refresh',
    sessionId: 'ui-contract-session',
    expiresAtUtc: '2099-01-01T00:00:00Z',
  }
  await page.addInitScript(
    (stored) => localStorage.setItem('nerv-iip.business-console.auth', JSON.stringify(stored)),
    session,
  )
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const url = new URL(route.request().url())
      let data: unknown = { items: [], total: 0 }
      if (url.pathname.endsWith('/auth/me')) data = principal
      else if (url.pathname.endsWith('/auth/refresh')) data = session
      else if (url.pathname.endsWith('/rfqs'))
        data = {
          items: [
            {
              rfqNo: 'RFQ-2026-0618',
              supplierCodes: ['SUP-001'],
              lines: [
                {
                  lineNo: '10',
                  skuCode: 'SKU-RM-001',
                  uomCode: 'EA',
                  quantity: 10,
                  requiredDate: '2026-06-18',
                },
              ],
            },
          ],
          total: 1,
        }
      await route.fulfill({ json: { success: true, data, code: 0, message: '' } })
    },
  )
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.clock.setFixedTime(new Date(2026, 5, 15, 12))
  const cases = [
    ['procurement/rfqs', '新建 RFQ', 'erp-rfq-date'],
    ['procurement/supplier-quotations?rfqNo=RFQ-2026-0618', '', 'erp-sq-date'],
    ['procurement/purchase-orders', '新建采购单', 'erp-po-date'],
    ['sales/quotations', '新建报价', 'erp-quo-expires'],
    ['finance/work-center-cost-rates?workCenterId=WC-CNC-01', '新增修订', 'erp-wcr-from'],
    ['finance/vouchers', '过账凭证', 'erp-jv-date'],
  ]
  for (const [route, action, id] of cases) {
    await page.goto(`/erp/${route}`)
    if (action) await page.getByRole('button', { name: action, exact: true }).click()
    const dialog = page.getByRole('dialog')
    const trigger = dialog.locator(`[id="${id}"], [id^="${id}-"]`).first()
    await trigger.click()
    const calendar = page.locator('[data-slot="popover-content"]')
    const month = calendar.locator('.tabular-nums').first()
    await expect(month).toHaveText('2026 年 6 月')
    await page.locator('[data-slot="popover-content"]').evaluate(async (element) => {
      await Promise.all(
        element.getAnimations({ subtree: true }).map((animation) => animation.finished),
      )
    })
    await page.screenshot({ path: path.join(out, `${id}-calendar.png`), fullPage: true })
    await calendar.getByRole('button', { name: '2026-06-19', exact: true }).click()
    await expect(trigger).toHaveText('2026/6/19')
    await expect(page.locator('[data-slot="popover-content"]')).toBeHidden()
    await page.screenshot({ path: path.join(out, `${id}-selected.png`), fullPage: true })
    const clear = trigger.locator('..').getByRole('button', { name: '清除所选日期', exact: true })
    const [triggerRect, clearRect] = await Promise.all([trigger.boundingBox(), clear.boundingBox()])
    if (!triggerRect || !clearRect) throw new Error('未找到可见日期控件与清除按钮')
    const centerOffset =
      clearRect.y + clearRect.height / 2 - (triggerRect.y + triggerRect.height / 2)
    expect(Math.abs(centerOffset)).toBeLessThanOrEqual(1)
    await clear.click()
    await expect(trigger).toHaveText('选择日期')
  }
  expect(errors).toEqual([])
})
