import type { SchedulingWorkingDraftState } from '@nerv-iip/api-client'
import { expect, test, type Locator, type Page } from '@playwright/test'
// #4043 DomainInvariant：真实原生甘特鼠标操作 + HTTP 冻结方案 fixture；不证明真实后端。
const utc = (hour: number) => new Date(Date.UTC(2026, 8, 30, hour)).toISOString()
const principal = {
  principalId: 'planner-1',
  principalType: 'User',
  loginName: 'planner',
  organizationId: 'org-001',
  environmentId: 'env-dev',
  permissionVersion: 1,
  permissionCodes: [
    'business.scheduling.plans.read',
    'business.scheduling.plans.manage',
    'business.mes.work-orders.read',
  ],
}
const session = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  sessionId: 'session-1',
  expiresAtUtc: '2099-01-01T00:00:00Z',
  principal,
}
const plan = {
  planId: 'APS-260930-001',
  status: 'generated',
  algorithmVersion: 'aps-lite-v1',
  assignments: [
    {
      assignmentId: 'A-10',
      orderId: 'WO-260930-001',
      operationId: '粗车',
      operationSequence: 10,
      resourceId: 'CNC-01',
      workCenterId: 'WC-TURN',
      startUtc: utc(8),
      endUtc: utc(10),
      isLocked: false,
    },
    {
      assignmentId: 'A-20',
      orderId: 'WO-260930-001',
      operationId: '精车',
      operationSequence: 20,
      resourceId: 'CNC-01',
      workCenterId: 'WC-TURN',
      startUtc: utc(10),
      endUtc: utc(12),
      isLocked: false,
    },
    {
      assignmentId: 'A-30',
      orderId: 'WO-260930-002',
      operationId: '粗车',
      operationSequence: 10,
      resourceId: 'CNC-01',
      workCenterId: 'WC-TURN',
      startUtc: utc(14),
      endUtc: utc(16),
      isLocked: false,
    },
  ],
  calendars: [
    {
      calendarId: 'DAY',
      resourceIds: ['CNC-01'],
      workCenterIds: ['WC-TURN'],
      shiftWindows: [
        { startUtc: utc(8), endUtc: utc(12), shiftCode: 'EARLY' },
        { startUtc: utc(12), endUtc: utc(18), shiftCode: 'MIDDLE' },
      ],
    },
  ],
  unscheduledOperations: [
    {
      orderId: 'WO-260930-001',
      operationId: '终检',
      reasonCode: 'outsideHorizon',
      message: '上次求解超出范围',
    },
  ],
  validationContext: {
    horizonStartUtc: utc(0),
    horizonEndUtc: utc(24),
    resources: [
      {
        resourceId: 'CNC-01',
        workCenterId: 'WC-TURN',
        calendarId: 'DAY',
        capacityUnits: 1,
        utilizationRate: 1,
      },
    ],
    operations: [
      {
        orderId: 'WO-260930-001',
        operationId: '终检',
        operationSequence: 30,
        eligibleResourceIds: ['CNC-01'],
        predecessorOperationIds: ['精车'],
        durationMinutes: 30,
        dueUtc: utc(21),
        isFixed: false,
      },
      {
        orderId: 'WO-260930-001',
        operationId: '粗车',
        splitPolicy: 'interruptible',
        predecessorOperationIds: [],
        dueUtc: utc(12),
        durationMinutes: 120,
        setupMinutes: 0,
        isFixed: false,
      },
      {
        orderId: 'WO-260930-001',
        operationId: '精车',
        predecessorOperationIds: ['粗车'],
        dueUtc: utc(12),
        durationMinutes: 120,
        setupMinutes: 0,
        isFixed: false,
      },
      {
        orderId: 'WO-260930-002',
        operationId: '粗车',
        splitPolicy: 'interruptible',
        predecessorOperationIds: [],
        dueUtc: utc(16),
        durationMinutes: 120,
        setupMinutes: 0,
        isFixed: false,
      },
    ],
    fixedReservations: [],
  },
}
async function drag(page: Page, bar: Locator, shiftInBarWidths: number, resize = false) {
  // Select 关闭动画期间 body 暂停命中，真实鼠标操作需等待输入边沿。
  await expect(page.locator('body')).toHaveCSS('pointer-events', 'auto')
  await bar.hover()
  const box = (await bar.boundingBox())!
  await bar.hover({ position: { x: box.width / 3, y: box.height * 0.8 } })
  const handle = resize ? await bar.locator('[data-drag="end"]').boundingBox() : null
  const x = resize ? handle!.x + 1 : box.x + box.width / 3
  const y = resize ? handle!.y + handle!.height - 2 : box.y + box.height * 0.8
  if (resize)
    expect(
      await page.evaluate(
        ({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('[data-drag="end"]')),
        { x, y },
      ),
    ).toBe(true)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + box.width * shiftInBarWidths, y, { steps: 12 })
  await page.mouse.up()
}

async function openPlanner(page: Page) {
  let revisions = 0
  let state: SchedulingWorkingDraftState | undefined
  await page.addInitScript(
    (stored) => localStorage.setItem('nerv-iip.business-console.auth', JSON.stringify(stored)),
    session,
  )
  await page.route('**/api/console/v1/**', (route) =>
    route.fulfill({
      json: {
        success: true,
        data: new URL(route.request().url()).pathname.endsWith('/me') ? principal : session,
      },
    }),
  )
  await page.route('**/api/business-console/v1/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname
    let data: unknown = { items: [], total: 0 }
    if (pathname.endsWith('/me/work-context'))
      data = {
        authorizedScopes: [{ kind: 'work-center', id: 'WC-TURN', displayName: '车削中心' }],
        selectedScope: new URL(route.request().url()).searchParams.has('scopeId')
          ? { kind: 'work-center', id: 'WC-TURN' }
          : null,
      }
    else if (pathname.endsWith('/mes/work-orders'))
      data = {
        items: [
          {
            workOrderId: 'WO-260930-001',
            productionVersionId: 'PV-1',
            status: 'released',
            productName: '主轴',
            priority: 100,
            dueUtc: utc(12),
          },
        ],
        total: 1,
      }
    else if (pathname.endsWith('/scheduling/working-drafts')) {
      data = state ? [{ planId: plan.planId, state, savedAtUtc: utc(18) }] : []
    } else if (pathname.endsWith('/working-draft') && route.request().method() === 'PUT') {
      state = route.request().postDataJSON().state
      data = { planId: plan.planId, state, savedAtUtc: utc(18) }
    } else if (pathname.endsWith('/scheduling/workbench/first-plan-jobs'))
      data = {
        jobId: 'job-001',
        status: 'completed',
        planId: plan.planId,
        input: route.request().postDataJSON(),
      }
    else if (pathname.endsWith('/time-context'))
      data = [{ workCenterCode: 'WC-TURN', plantCode: 'PLANT-01', timezone: 'UTC' }]
    else if (pathname.includes('/scheduling/plans/APS-260930-001')) data = plan
    if (pathname.endsWith('/revisions')) revisions++
    await route.fulfill({ json: { success: true, data } })
  })
  await page.goto('/scheduling')
  await expect(page.getByRole('button', { name: '全部加入', exact: true })).toBeEnabled({
    timeout: 15_000,
  })
  await page.getByRole('button', { name: '全部加入', exact: true }).click()
  await page.getByRole('button', { name: '生成首版', exact: true }).click()
  const board = page.getByTestId('scheduling-draft-board')
  await expect(board.locator('[data-engine="native"]')).toBeVisible()
  return { board, savedState: () => state, revisionCount: () => revisions }
}

test('move、资源 resize、表格编辑即时反馈并随撤销重做清除', async ({ page, isMobile }) => {
  test.skip(isMobile, '本例验证桌面计划员鼠标操作')
  const { board, revisionCount } = await openPlanner(page)
  await board.getByRole('combobox', { name: '时间刻度' }).click()
  await page.getByRole('option', { name: '小时', exact: true }).click()
  const bar = board.locator('[data-task-id="A-20"]')
  await expect(bar).toBeVisible()
  await drag(page, bar, -1)
  const detail = board.getByTestId('scheduling-draft-task-detail')
  await expect(detail).toContainText('前序倒置')
  await expect(detail).toContainText('占用冲突')
  await expect(detail).toContainText('提前')
  await page.screenshot({ path: test.info().outputPath('gantt-move.png'), fullPage: true })
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(detail).not.toContainText('前序倒置')
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(detail).toContainText('前序倒置')
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await board.getByRole('tab', { name: '资源排产板', exact: true }).click()
  await expect(bar).toBeVisible()
  await detail.getByRole('button', { name: '关闭工序详情' }).click()
  await expect(detail).toBeHidden()
  await drag(page, bar, 2, true)
  await expect(detail).toContainText('占用冲突')
  await expect(detail).toContainText('延期')
  await page.screenshot({ path: test.info().outputPath('resource-resize.png'), fullPage: true })
  await board.getByRole('tab', { name: '表格编辑', exact: true }).click()
  const row = board.getByRole('row', { name: /WO-260930-001 · 精车/ })
  async function setEndHour(hour: string) {
    await row.getByRole('button', { name: 'WO-260930-001 · 精车 的结束时间' }).click()
    await page
      .getByRole('group', { name: '小时' })
      .getByRole('button', { name: hour, exact: true })
      .click()
    await page.getByRole('button', { name: '确定', exact: true }).click()
  }
  await setEndHour('19')
  await expect(row).toContainText('日历外')
  await expect(row).toContainText('延期 420 分钟')
  await setEndHour('12')
  await expect(row).toContainText('按期')
  await expect(row).not.toContainText('日历外')
  await page.screenshot({ path: test.info().outputPath('table-restored.png'), fullPage: true })
  expect(revisionCount()).toBe(0)
})

test('计划员在资源板拆合生产段、联动后推，刷新恢复实际草稿', async ({ page, isMobile }) => {
  test.skip(isMobile, '桌面调度工作区')
  const { board, savedState } = await openPlanner(page)
  await board.getByRole('tab', { name: '资源排产板', exact: true }).click()
  await board.locator('[data-task-id="A-10"]').click()
  await board.getByRole('button', { name: '调整工序', exact: true }).first().click()
  const editor = board.getByRole('region', { name: '工序调整' })
  async function apply(action: string) {
    if (!(await editor.getByRole('combobox', { name: '调整操作' }).isVisible())) {
      await editor.getByRole('button', { name: '调整工序', exact: true }).click()
    }
    await editor.getByRole('combobox', { name: '调整操作' }).click()
    await page.getByRole('option', { name: action, exact: true }).click()
    await editor.getByRole('button', { name: '应用调整' }).click()
  }
  const first = () => savedState()?.tasks?.find((task) => task.taskId === 'A-10')
  await apply('拆分生产段')
  await expect.poll(() => first()?.segments?.length).toBe(2)
  await expect(editor.getByRole('button', { name: '应用调整' })).toBeDisabled()
  await expect(editor.getByText('拆分位置必须在所选生产段内。')).toBeHidden()
  await apply('合并相邻段')
  await expect.poll(() => first()?.segments?.length).toBe(1)
  await apply('联动后推')
  await expect.poll(() => Date.parse(first()?.startUtc ?? '')).toBe(Date.parse(utc(8)) + 30 * 60000)
  const second = () => savedState()?.tasks?.find((task) => task.taskId === 'A-20')
  await expect
    .poll(() => Date.parse(second()?.startUtc ?? ''))
    .toBe(Date.parse(utc(10)) + 30 * 60000)
  await page.reload()
  await expect(board.locator('[data-task-id="A-10"]')).toBeVisible()
  await board.locator('[data-task-id="A-10"]').click()
  await expect(board.getByTestId('scheduling-draft-task-detail')).toContainText('08:30')
})

test('从待排区将未排工序拖入设备泳道，撤销后用键盘重新排入', async ({ page, isMobile }) => {
  test.skip(isMobile, '桌面资源泳道')
  const { board, savedState } = await openPlanner(page)
  await page.getByRole('button', { name: '打开资源排产板', exact: true }).click()
  const resourceTab = board.getByRole('tab', { name: '资源排产板', exact: true })
  await expect(resourceTab).toBeFocused()
  await expect(resourceTab).toHaveAttribute('aria-selected', 'true')
  const pending = board.getByTestId('operation-pending-pool')
  const item = pending.getByRole('listitem').filter({ hasText: '终检' })
  const bar = board.locator('[data-task-id="A-10"]')
  await expect(bar).toBeVisible()
  // 两端可处在不同滚动位置。先在可见把手上越过浏览器拖动阈值，再滚动到泳道。
  const grip = item.getByTitle('拖到可用资源泳道')
  await grip.scrollIntoViewIfNeeded()
  const origin = (await grip.boundingBox())!
  const x = origin.x + origin.width / 2,
    y = origin.y + origin.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 16, y, { steps: 8 })
  await bar.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
  const target = (await bar.boundingBox())!
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 20 })
  await page.mouse.move(target.x + target.width / 2 + 1, target.y + target.height / 2)
  await expect(board.getByTestId('pending-placement-marker')).toContainText('CNC-01')
  await page.mouse.up()
  const savedTask = () => savedState()?.tasks?.find((task) => task.operationId === '终检')
  await expect.poll(() => savedTask()?.resourceId).toBe('CNC-01')
  await expect(item).toHaveCount(0)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(item).toBeVisible()
  await expect.poll(() => savedTask()).toBeUndefined()
  const specify = item.getByRole('button', { name: '安排 WO-260930-001 · 终检' })
  await specify.focus()
  await page.keyboard.press('Enter')
  const place = pending.getByRole('button', { name: '排入草稿' })
  await expect(place).toBeEnabled()
  await place.focus()
  await page.keyboard.press('Enter')
  await expect(item).toHaveCount(0)
  await expect.poll(() => savedTask()?.resourceId).toBe('CNC-01')
  await page.reload()
  await expect(board.locator('[data-task-id="' + savedTask()?.taskId + '"]')).toBeVisible()
})
