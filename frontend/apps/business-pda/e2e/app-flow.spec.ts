import { expect, test } from '@playwright/test'
import {
  envelope,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  principal,
  routeBusinessConsoleApi,
  routeConsoleApi,
  seedStoredSession,
  session,
  workerProfile,
} from './fixtures'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/console/v1/**', routeConsoleApi)
  await page.route('**/api/business-console/v1/**', routeBusinessConsoleApi)
  await page.route('**/api/business-console/v1/me/work-context?**', async (route) => {
    const permissionCode = new URL(route.request().url()).searchParams.get('permissionCode')
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        message: null,
        data: {
          organizationId: principal.organizationId,
          environmentId: principal.environmentId,
          applicablePermissionCode: permissionCode,
          resolvedAtUtc: '2026-07-31T12:00:00.000Z',
          principal: {
            id: principal.principalId,
            principalType: principal.principalType,
            loginName: principal.loginName,
            roles: [{ id: 'role-pda-operator', displayName: 'PDA 操作员' }],
          },
          resolutionStatus: 'resolved',
          worker: {
            id: 'worker-012',
            userId: principal.principalId,
            employeeNo: workerProfile.employeeNo,
            name: workerProfile.displayName,
            departmentName: '生产部',
            jobTitle: workerProfile.jobTitle,
            employmentStatus: 'active',
          },
          teams: [{ id: 'team-a', name: workerProfile.teams[0]?.teamName ?? '', isLeader: false }],
          authorizedScopes: [
            {
              kind: 'self',
              id: principal.principalId,
              displayName: workerProfile.displayName,
              relationship: 'self',
              authorizationPaths: [],
            },
          ],
          availableScopeKinds: ['self'],
          issues: [],
        },
      }),
    })
  })
})

test('logs in and lands on the workbench home', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('账号').fill('operator01')
  await page.getByLabel('密码').fill('Operator123!')
  await page.getByRole('button', { name: '登录' }).click()

  await expect(page).toHaveURL('/')
  // 首页头部呈现登录人身份（员工目录档案：姓名 + 岗位/班组）。
  await expect(page.getByTestId('home-name')).toHaveText('李秀英')
})

test('failed login shows an error and stays on the login route', async ({ page }) => {
  // Override just the login endpoint with a 401; later-registered routes win in Playwright.
  await page.route('**/api/console/v1/auth/login', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, message: null, data: null }),
    }),
  )

  await page.goto('/login')
  await page.getByLabel('账号').fill('operator01')
  await page.getByLabel('密码').fill('wrong-password')
  await page.getByRole('button', { name: '登录' }).click()

  // Error surfaces, the router did NOT navigate away, and the login form is still shown.
  await expect(page.getByText('账号密码错误或会话已过期。')).toBeVisible()
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('button', { name: '登录' })).toBeVisible()
})

test('home shows an honest permission-gated workbench without fake personal dispatch rows', async ({
  page,
}) => {
  await seedStoredSession(page)
  await page.goto('/')

  await expect(page.getByTestId('home-name')).toHaveText('李秀英')
  await expect(page.locator('input[placeholder^="扫描"]')).toHaveCount(0)
  await expect(page.getByTestId('home-my-tasks')).toHaveCount(0)
  await expect(page.getByText('我的任务', { exact: true })).toHaveCount(0)
  await expect(page.getByText('暂无派给我的任务')).toHaveCount(0)
  // 仓储摘要块随 WMS 读权限出现（计数来自各 open 列表 total）。
  await expect(page.getByTestId('home-warehouse')).toContainText('待上架')
  // 主体带全量 PDA 权限 → 应用墙入口全部可见可点。
  await expect(page.getByRole('button', { name: '收货入库' })).toBeEnabled()
  await expect(page.getByRole('button', { name: '报工' })).toBeEnabled()
  await expect(page.getByRole('button', { name: '报修' })).toBeEnabled()

  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
})

test('task and scan navigation cells are native links with browser keyboard semantics', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await seedStoredSession(page)
  await page.goto('/tasks')

  const production = page.getByRole('link', { name: /生产作业/ })
  await expect(production).toHaveAttribute('href', '/mes/operation')
  await production.focus()
  await expect(production).toBeFocused()
  await expect(production).toHaveCSS('outline-style', 'solid')
  await production.press('Space')
  await expect(page).toHaveURL('/tasks')
  await production.press('Enter')
  await expect(page).toHaveURL('/mes/operation')

  await page.goto('/scan')
  const report = page.getByRole('link', { name: '生产报工' })
  await expect(report).toHaveAttribute('href', '/mes/report')
  await report.press('Enter')
  await expect(page).toHaveURL('/mes/report')
})

test('clicking an app-wall entry navigates to its work page', async ({ page }) => {
  await seedStoredSession(page)
  await page.goto('/')
  // 入口已点亮 → 点击直达对应作业页（以 WMS 收货入库为代表）。
  await page.getByRole('button', { name: '收货入库' }).click()
  await expect(page).toHaveURL('/wms/inbound')
})

test('长收货单号在窄屏完整显示，终态单只通过去上架进入源单筛选', async ({ page }) => {
  const sourceOrderNo = 'INBOUND-' + '0123456789'.repeat(9) + '-TAIL'
  await page.route('**/api/business-console/v1/wms/inbound-orders?**', (route) =>
    route.fulfill({
      json: envelope({
        items: [
          {
            inboundOrderId: '019f0000-0000-7000-8000-000000000302',
            inboundOrderNo: sourceOrderNo,
            status: 'Completed',
            qualityGateStatus: 'passed',
            isReleasedForPutaway: true,
          },
        ],
        total: 1,
      }),
    }),
  )
  await seedStoredSession(page)
  await page.goto('/wms/inbound')

  const order = page.getByText(sourceOrderNo, { exact: true })
  await expect(order).toBeVisible()
  expect(await order.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await expectNoHorizontalOverflow(page)
  await order.click()
  await expect(page.getByText('完成收货入库', { exact: true })).toHaveCount(0)

  const putawayRequest = page.waitForRequest((request) => {
    const url = new URL(request.url())
    return (
      url.pathname.endsWith('/wms/putaway-tasks') &&
      url.searchParams.get('keyword') === sourceOrderNo
    )
  })
  await page.getByRole('button', { name: '去上架' }).click()
  await expect(page).toHaveURL('/wms/putaway?sourceOrderNo=' + sourceOrderNo)
  await putawayRequest
})

for (const job of ['出库', '收货'] as const) {
  test(`复核发货应用墙入口按${job}专岗读权限裁剪`, async ({ page }) => {
    const jobPrincipal = {
      ...principal,
      permissionCodes: [
        job === '出库' ? 'business.wms.shipments.read' : 'business.wms.receipts.read',
      ],
    }
    await page.route('**/api/console/v1/auth/login', (route) =>
      route.fulfill({ json: envelope({ ...session, principal: jobPrincipal }) }),
    )
    await page.route('**/api/console/v1/auth/me', (route) =>
      route.fulfill({ json: envelope(jobPrincipal) }),
    )
    await page.goto('/login')
    await page.getByLabel('账号').fill('operator01')
    await page.getByLabel('密码').fill('Operator123!')
    await page.getByRole('button', { name: '登录' }).click()

    await expect(page).toHaveURL('/')
    const review = page.getByRole('button', { name: '复核发货', exact: true })
    if (job === '收货') {
      const inbound = page.getByRole('button', { name: /^收货入库/ })
      await expect(inbound).toBeEnabled()
      await expect(inbound.getByTestId('home-warehouse-inbound-value')).toHaveText('2')
      await expect(review).toHaveCount(0)
      return
    }

    await review.click()
    await expect(page).toHaveURL('/wms/review')
    await expect(page.getByRole('heading', { name: '复核发货' })).toBeVisible()
    await expect(page.getByText('OUT-1', { exact: true })).toBeVisible()
  })
}

test('fixed four-entrance navigation adapts the workbench, tasks, scan and profile at 375x812', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await seedStoredSession(page)
  await page.goto('/')

  const tabBar = page.locator('[data-slot="tab-bar"]')
  await expect(tabBar.getByRole('button')).toHaveText(['工作台', '任务', '扫码', '我的'])

  await tabBar.getByRole('button', { name: '任务' }).click()
  await expect(page).toHaveURL('/tasks')

  const tasksTab = tabBar.getByRole('button', { name: '任务' })
  const workbenchTab = tabBar.getByRole('button', { name: '工作台' })
  await tasksTab.press('Shift+Tab')
  await expect(workbenchTab).toBeFocused()
  await expect(workbenchTab).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('Tab')
  await expect(tabBar.getByRole('button', { name: '任务' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(tabBar.getByRole('button', { name: '扫码' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(tabBar.getByRole('button', { name: '我的' })).toBeFocused()

  await expect(tabBar.getByRole('button', { name: '任务' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('link', { name: /生产作业/ })).toBeVisible()
  await expect(page.getByText('我的质检任务')).toBeVisible()

  await tabBar.getByRole('button', { name: '扫码' }).click()
  await expect(page).toHaveURL('/scan')
  const scanInput = page.locator('input[placeholder^="扫描"]')
  await scanInput.fill('WO-2026-00001')
  await scanInput.press('Enter')
  await expect(page.getByTestId('barcode-status')).toContainText('无法确认')

  await tabBar.getByRole('button', { name: '我的' }).click()
  await expect(page).toHaveURL('/me')
  await expect(page.getByText('PDA 操作员')).toBeVisible()
  await expect(page.getByText('本人 · 李秀英')).toBeVisible()

  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
})

test('profile logout clears the PDA session and returns to login', async ({ page }) => {
  await seedStoredSession(page)
  await page.goto('/me')

  await page.getByRole('button', { name: '退出登录' }).click()

  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('button', { name: '登录' })).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('nerv-iip.business-pda.auth')))
    .toBeNull()
})
