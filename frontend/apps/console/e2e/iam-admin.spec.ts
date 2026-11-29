import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

const principal = {
  principalId: 'user-admin',
  principalType: 'User',
  loginName: 'admin',
  email: 'admin@nerv-iip.local',
  organizationId: 'org-1',
  environmentId: 'env-1',
  permissionVersion: 1,
  permissionCodes: [
    'iam.users.read',
    'iam.users.manage',
    'iam.roles.read',
    'iam.roles.manage',
    'iam.sessions.read',
    'iam.sessions.revoke',
  ],
}

const session = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  sessionId: 'session-current',
  expiresAtUtc: '2099-01-01T00:00:00.000Z',
  principal,
}

interface ConsoleIamUser {
  email: string
  enabled: boolean
  loginName: string
  userId: string
}

interface ConsoleIamRole {
  permissionCodes: string[]
  roleId: string
  roleName: string
}

interface ConsoleIamSession {
  expiresAtUtc: string
  issuedAtUtc: string
  permissionVersion: number
  status: string
  revokedAtUtc: string | null
  sessionId: string
  userId: string
}

interface ConsoleIamFixture {
  requests: {
    createdRoles: unknown[]
    createdUsers: unknown[]
    disabledUsers: string[]
    resetPasswords: unknown[]
    revokedSessions: string[]
    updatedRolePermissions: unknown[]
    updatedUsers: unknown[]
    deniedIamRequests: number
  }
  route: (route: Route) => Promise<void>
}

const isVitest = Boolean(process.env.VITEST)

if (isVitest) {
  const { describe, it } = await import('vitest')

  describe.skip('iam admin e2e', () => {
    it('runs with Playwright', () => {})
  })
} else {
  test('admin manages users roles and sessions after login', async ({ page }) => {
    const fixture = createConsoleIamFixture()
    await page.route('**/api/console/v1/**', fixture.route)
    await page.setViewportSize({ width: 1366, height: 1200 })

    await page.goto('/login')
    await login(page)

    await page
      .locator('a[href="/iam/users"]')
      .filter({ hasText: /^用户$/ })
      .click()
    await expect(page).toHaveURL('/iam/users')
    await expect(
      page.getByRole('navigation', { name: 'breadcrumb' }).getByText('用户'),
    ).toBeVisible()
    await expect(page.getByRole('cell', { name: 'admin@nerv-iip.local' })).toBeVisible()

    await page.getByRole('button', { name: '新建用户' }).click()
    const createUserDialog = page.getByRole('dialog', { name: '新建用户' })
    await expect(createUserDialog).toBeVisible()
    await createUserDialog.getByLabel('登录名').fill('operator')
    await createUserDialog.getByLabel('邮箱').fill('operator@nerv-iip.local')
    await createUserDialog.getByLabel('密码').fill('Operator123!')
    await createUserDialog.getByText('Platform Administrator', { exact: true }).click()
    await createUserDialog.getByRole('button', { name: '新建用户' }).click()
    await expect(page.getByRole('cell', { name: 'operator@nerv-iip.local' })).toBeVisible()
    expect(fixture.requests.createdUsers).toContainEqual({
      email: 'operator@nerv-iip.local',
      loginName: 'operator',
      password: 'Operator123!',
    })

    await openUserAction(page, 'operator', '编辑用户')
    const editUserDialog = page.getByRole('dialog', { name: '编辑用户' })
    await expect(editUserDialog).toBeVisible()
    await editUserDialog.getByLabel('登录名').fill('operator-edited')
    await editUserDialog.getByLabel('邮箱').fill('operator-edited@nerv-iip.local')
    await editUserDialog.getByRole('button', { name: '保存修改' }).click()
    await expect(page.getByRole('cell', { name: 'operator-edited@nerv-iip.local' })).toBeVisible()
    expect(fixture.requests.updatedUsers).toContainEqual({
      body: {
        email: 'operator-edited@nerv-iip.local',
        enabled: true,
        loginName: 'operator-edited',
      },
      userId: 'user-operator',
    })

    await openUserAction(page, 'operator-edited', '重置密码')
    const resetPasswordDialog = page.getByRole('dialog', { name: '重置密码' })
    await expect(resetPasswordDialog).toBeVisible()
    await resetPasswordDialog.getByLabel('新密码').fill('Operator456!')
    await resetPasswordDialog.getByRole('button', { name: '重置密码' }).click()
    expect(fixture.requests.resetPasswords).toContainEqual({
      body: { newPassword: 'Operator456!' },
      userId: 'user-operator',
    })

    await openUserAction(page, 'operator-edited', '停用用户')
    await page.getByRole('alertdialog').getByRole('button', { name: '停用' }).click()
    await expect(page.getByRole('row', { name: /operator-edited/ }).getByText('禁用')).toBeVisible()
    expect(fixture.requests.disabledUsers).toContain('user-operator')

    await page
      .locator('a[href="/iam/roles"]')
      .filter({ hasText: /^角色$/ })
      .click()
    await expect(page).toHaveURL('/iam/roles')
    await expect(
      page.getByRole('navigation', { name: 'breadcrumb' }).getByText('角色'),
    ).toBeVisible()
    await expect(
      page.getByRole('cell', { name: 'Platform Administrator', exact: true }),
    ).toBeVisible()
    await expect(page.getByText('iam.users.read')).toBeVisible()

    await page.getByRole('button', { name: '新建角色' }).click()
    const createRoleDialog = page.getByRole('dialog', { name: '新建角色' })
    await expect(createRoleDialog).toBeVisible()
    await createRoleDialog.getByLabel('角色名称').fill('Operations Auditor')
    await createRoleDialog.getByRole('checkbox', { name: /iam\.users\.read/ }).setChecked(true)
    await createRoleDialog.getByRole('button', { name: '新建角色' }).click()
    await expect(page.getByRole('cell', { name: 'Operations Auditor', exact: true })).toBeVisible()
    expect(fixture.requests.createdRoles).toContainEqual({
      permissionCodes: ['iam.users.read'],
      roleName: 'Operations Auditor',
    })

    await page.getByRole('button', { name: '编辑权限 Operations Auditor' }).click()
    const editRoleDialog = page.getByRole('dialog', { name: '编辑角色权限' })
    await expect(editRoleDialog).toBeVisible()
    await editRoleDialog.getByRole('checkbox', { name: /iam\.roles\.read/ }).setChecked(true)
    await editRoleDialog.getByRole('button', { name: '保存权限' }).click()
    await expect(
      page.getByRole('row', { name: /Operations Auditor/ }).getByText('iam.roles.read'),
    ).toBeVisible()
    expect(fixture.requests.updatedRolePermissions).toContainEqual({
      body: { permissionCodes: ['iam.roles.read', 'iam.users.read'] },
      roleId: 'role-operations-auditor',
    })

    await page
      .locator('a[href="/iam/sessions"]')
      .filter({ hasText: /^会话$/ })
      .click()
    await expect(page).toHaveURL('/iam/sessions')
    await expect(
      page.getByRole('navigation', { name: 'breadcrumb' }).getByText('会话'),
    ).toBeVisible()
    await page.getByText('user-admin', { exact: true }).click()
    await expect(page.getByText('session-current')).toBeVisible()

    await page.getByRole('button', { name: '吊销会话 user-operator' }).click()
    const revokeDialog = page.getByRole('alertdialog', { name: '吊销会话' })
    await expect(revokeDialog).toBeVisible()
    await revokeDialog.getByRole('button', { name: '吊销会话' }).click()
    await expect(page.getByRole('row', { name: /user-operator/ }).getByText('已吊销')).toBeVisible()
    expect(fixture.requests.revokedSessions).toContain('session-operator')
  })

  test('permission denied keeps IAM admin pages in a safe state', async ({ page }) => {
    const fixture = createConsoleIamFixture({ denyIam: true })
    await page.route('**/api/console/v1/**', fixture.route)

    await page.goto('/login')
    await login(page)

    await page
      .locator('a[href="/iam/users"]')
      .filter({ hasText: /^用户$/ })
      .click()

    await expect(page).toHaveURL('/iam/users')
    await expect(
      page.getByRole('navigation', { name: 'breadcrumb' }).getByText('用户'),
    ).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('操作未完成，请稍后重试。')
    await expect(page.getByRole('cell', { name: 'admin@nerv-iip.local' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '新建用户' })).toBeVisible()
    expect(fixture.requests.deniedIamRequests).toBeGreaterThan(0)
  })

  test('IAM admin pages pass responsive layout and semantic color smoke checks', async ({
    page,
  }) => {
    const fixture = createConsoleIamFixture()
    await page.route('**/api/console/v1/**', fixture.route)

    await page.setViewportSize({ width: 1366, height: 900 })
    await page.goto('/login')
    await login(page)

    for (const path of ['/iam/users', '/iam/roles', '/iam/sessions']) {
      await page.goto(path)
      await expect(page.locator('main').last()).toBeVisible()
      await expectNoHorizontalOverflow(page)
      await expectNoVisibleTextOverlap(page.locator('main').last())
      await expectSelectedNavigationIsHighlighted(page)
    }

    await page.goto('/iam/users')
    await expectNonPrimaryBadge(page.getByText('启用'))
    await page.goto('/iam/sessions')
    await expectNonPrimaryBadge(page.getByText('有效').first())

    await page.goto('/iam/users')
    await expectPrimaryActionColors(page.getByRole('button', { name: '新建用户' }))
    await expectVisibleFocusBorder(page.getByRole('searchbox', { name: '搜索用户' }))
    await page.getByRole('button', { name: '新建用户' }).click()
    await expect(page.getByRole('dialog', { name: '新建用户' })).toBeVisible()

    await page.goto('/iam/roles')
    await expectPrimaryActionColors(page.getByRole('button', { name: '新建角色' }))
    await page.getByRole('button', { name: '新建角色' }).click()
    await expect(page.getByRole('dialog', { name: '新建角色' })).toBeVisible()

    await page.goto('/iam/sessions')
    await page.getByRole('button', { name: '吊销会话 user-operator' }).click()
    await expect(page.getByRole('alertdialog', { name: '吊销会话' })).toBeVisible()

    await page.setViewportSize({ width: 390, height: 844 })
    for (const path of ['/iam/users', '/iam/roles', '/iam/sessions']) {
      await page.goto(path)
      await expect(page.locator('main').last()).toBeVisible()
      await expectNoHorizontalOverflow(page)
      await expectNoVisibleTextOverlap(page.locator('main').last())
    }
  })
}

async function login(page: Page) {
  await page.getByLabel('登录名').fill('admin')
  await page.getByLabel('密码').fill('Admin123!')
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL('/iam/users')
}

async function openUserAction(page: Page, loginName: string, action: string) {
  await page.getByRole('button', { name: `操作 ${loginName}` }).click()
  await page.getByRole('menuitem', { name: action }).click()
}

function createConsoleIamFixture(options: { denyIam?: boolean } = {}): ConsoleIamFixture {
  const users: ConsoleIamUser[] = [
    {
      userId: 'user-admin',
      loginName: 'admin',
      email: 'admin@nerv-iip.local',
      enabled: true,
    },
  ]
  const roles: ConsoleIamRole[] = [
    {
      roleId: 'role-platform-admin',
      roleName: 'Platform Administrator',
      permissionCodes: ['iam.users.read', 'iam.roles.read'],
    },
  ]
  const sessions: ConsoleIamSession[] = [
    {
      sessionId: 'session-current',
      userId: 'user-admin',
      issuedAtUtc: '2026-05-20T08:00:00Z',
      expiresAtUtc: '2099-01-01T00:00:00Z',
      status: 'active',
      revokedAtUtc: null,
      permissionVersion: 1,
    },
    {
      sessionId: 'session-operator',
      userId: 'user-operator',
      issuedAtUtc: '2026-05-20T09:00:00Z',
      expiresAtUtc: '2099-01-01T00:00:00Z',
      status: 'active',
      revokedAtUtc: null,
      permissionVersion: 1,
    },
  ]
  const requests: ConsoleIamFixture['requests'] = {
    createdRoles: [],
    createdUsers: [],
    disabledUsers: [],
    resetPasswords: [],
    revokedSessions: [],
    updatedRolePermissions: [],
    updatedUsers: [],
    deniedIamRequests: 0,
  }

  return {
    requests,
    route: async (route) => {
      const url = new URL(route.request().url())
      const { pathname } = url
      const method = route.request().method()

      if (
        pathname === '/api/console/v1/auth/login' ||
        pathname === '/api/console/v1/auth/refresh'
      ) {
        return fulfillJson(route, envelope(session))
      }

      if (pathname === '/api/console/v1/auth/me') {
        return fulfillJson(route, envelope(principal))
      }

      if (pathname === '/api/console/v1/instances') {
        return fulfillJson(
          route,
          envelope({ pageIndex: 1, pageSize: 20, totalCount: 0, items: [] }),
        )
      }

      if (options.denyIam && pathname.startsWith('/api/console/v1/iam/')) {
        requests.deniedIamRequests += 1
        return fulfillJson(
          route,
          { success: false, message: 'Permission denied by IAM policy.' },
          403,
        )
      }

      if (pathname === '/api/console/v1/iam/users' && method === 'GET') {
        return fulfillJson(route, envelope(pageOf(users)))
      }

      if (pathname === '/api/console/v1/iam/users' && method === 'POST') {
        const body = route.request().postDataJSON() as {
          email: string
          loginName: string
          password: string
        }
        requests.createdUsers.push(body)
        const created = {
          userId: `user-${body.loginName}`,
          loginName: body.loginName,
          email: body.email,
          enabled: true,
        }
        users.push(created)
        return fulfillJson(route, envelope(created), 201)
      }

      if (pathname === '/api/console/v1/iam/users/user-operator/membership' && method === 'PUT') {
        expect(route.request().postDataJSON()).toEqual({ roleIds: ['role-platform-admin'] })
        return fulfillJson(route, envelope({ roleIds: ['role-platform-admin'] }))
      }

      const userId = matchPath(pathname, /^\/api\/console\/v1\/iam\/users\/([^/]+)$/)
      if (userId && method === 'PATCH') {
        const body = route.request().postDataJSON() as {
          email: string
          enabled: boolean
          loginName: string
        }
        requests.updatedUsers.push({ body, userId })
        const user = users.find((item) => item.userId === userId)
        if (!user) {
          return fulfillJson(route, { success: false, message: 'User not found.' }, 404)
        }
        Object.assign(user, body)
        return fulfillJson(route, envelope(user))
      }

      const disableUserId = matchPath(
        pathname,
        /^\/api\/console\/v1\/iam\/users\/([^/]+)\/disable$/,
      )
      if (disableUserId && method === 'POST') {
        requests.disabledUsers.push(disableUserId)
        const user = users.find((item) => item.userId === disableUserId)
        if (user) {
          user.enabled = false
        }
        return fulfillJson(route, envelope({}))
      }

      const resetUserId = matchPath(
        pathname,
        /^\/api\/console\/v1\/iam\/users\/([^/]+)\/reset-password$/,
      )
      if (resetUserId && method === 'POST') {
        const body = route.request().postDataJSON()
        requests.resetPasswords.push({ body, userId: resetUserId })
        return fulfillJson(route, envelope({}))
      }

      if (pathname === '/api/console/v1/iam/roles' && method === 'GET') {
        return fulfillJson(route, envelope(pageOf(roles)))
      }

      if (pathname === '/api/console/v1/iam/roles' && method === 'POST') {
        const body = route.request().postDataJSON() as {
          permissionCodes: string[]
          roleName: string
        }
        requests.createdRoles.push(body)
        const created = {
          roleId: `role-${body.roleName.toLowerCase().replace(/\s+/g, '-')}`,
          roleName: body.roleName,
          permissionCodes: [...body.permissionCodes].sort(),
        }
        roles.push(created)
        return fulfillJson(route, envelope(created), 201)
      }

      const roleId = matchPath(pathname, /^\/api\/console\/v1\/iam\/roles\/([^/]+)\/permissions$/)
      if (roleId && method === 'PATCH') {
        const body = route.request().postDataJSON() as { permissionCodes: string[] }
        const normalizedBody = { permissionCodes: [...body.permissionCodes].sort() }
        requests.updatedRolePermissions.push({ body: normalizedBody, roleId })
        const role = roles.find((item) => item.roleId === roleId)
        if (!role) {
          return fulfillJson(route, { success: false, message: 'Role not found.' }, 404)
        }
        role.permissionCodes = normalizedBody.permissionCodes
        return fulfillJson(route, envelope(role))
      }

      if (pathname === '/api/console/v1/iam/permissions') {
        return fulfillJson(
          route,
          envelope({
            items: [
              {
                code: 'iam.users.read',
                domain: 'iam',
                description: 'Read IAM users.',
                seeded: true,
              },
              {
                code: 'iam.roles.read',
                domain: 'iam',
                description: 'Read IAM roles.',
                seeded: true,
              },
            ],
          }),
        )
      }

      if (pathname === '/api/console/v1/iam/sessions' && method === 'GET') {
        return fulfillJson(route, envelope(pageOf(sessions)))
      }

      const sessionId = matchPath(pathname, /^\/api\/console\/v1\/iam\/sessions\/([^/]+)\/revoke$/)
      if (sessionId && method === 'POST') {
        requests.revokedSessions.push(sessionId)
        const current = sessions.find((item) => item.sessionId === sessionId)
        if (current) {
          current.status = 'revoked'
          current.revokedAtUtc = '2026-05-20T10:00:00Z'
        }
        return fulfillJson(route, envelope({}))
      }

      return route.fallback()
    },
  }
}

function matchPath(pathname: string, pattern: RegExp) {
  return pattern.exec(pathname)?.[1]
}

function pageOf<T>(items: T[]) {
  return {
    pageIndex: 1,
    pageSize: 20,
    totalCount: items.length,
    items,
  }
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const documentElement = document.documentElement
    return documentElement.scrollWidth - documentElement.clientWidth
  })

  expect(overflow).toBeLessThanOrEqual(1)
}

async function expectNoVisibleTextOverlap(scope: Locator) {
  const overlap = await scope.evaluate((root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const boxes: {
      node: Node
      text: string
      left: number
      right: number
      top: number
      bottom: number
    }[] = []
    while (walker.nextNode()) {
      const node = walker.currentNode
      const text = node.textContent?.trim()
      const parent = node.parentElement
      if (!text || !parent || parent.closest('[aria-hidden="true"], .sr-only')) continue
      if (!parent.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const rect of range.getClientRects()) {
        let { left, right, top, bottom } = rect
        for (
          let ancestor: HTMLElement | null = parent;
          ancestor;
          ancestor = ancestor.parentElement
        ) {
          const style = getComputedStyle(ancestor)
          const clip = ancestor.getBoundingClientRect()
          if (style.overflowX !== 'visible') {
            left = Math.max(left, clip.left)
            right = Math.min(right, clip.right)
          }
          if (style.overflowY !== 'visible') {
            top = Math.max(top, clip.top)
            bottom = Math.min(bottom, clip.bottom)
          }
        }
        if (right - left <= 1 || bottom - top <= 1) continue
        const conflict = boxes.find(
          (other) =>
            other.node !== node &&
            Math.min(other.right, right) - Math.max(other.left, left) > 1 &&
            Math.min(other.bottom, bottom) - Math.max(other.top, top) > 1,
        )
        if (conflict) return [conflict.text, text]
        boxes.push({ node, text, left, right, top, bottom })
      }
    }
    return null
  })
  expect(overlap).toBeNull()
}

async function expectSelectedNavigationIsHighlighted(page: Page) {
  const active = page.locator('a[data-sidebar="menu-button"][aria-current="page"]')
  await expect(active).toHaveAttribute('data-active', 'true')
  const background = await active.evaluate((link) => getComputedStyle(link).backgroundColor)
  expect(background).not.toBe('rgba(0, 0, 0, 0)')
}

async function expectNonPrimaryBadge(badge: Locator) {
  const colorData = await badge.evaluate((element) => {
    const style = window.getComputedStyle(element)
    return {
      background: style.backgroundColor,
      color: style.color,
      variant: element.getAttribute('data-variant'),
    }
  })

  expect(colorData.variant).not.toBe('default')
  expect(colorData.background).not.toBe('rgb(0, 72, 184)')
}

async function expectPrimaryActionColors(button: Locator) {
  const colors = await button.evaluate((element) => {
    const sample = document.createElement('span')
    sample.style.color = 'var(--primary-foreground)'
    sample.style.backgroundColor = 'var(--primary)'
    element.appendChild(sample)
    const expected = getComputedStyle(sample)
    const actual = getComputedStyle(element)
    const result = {
      actual: [actual.color, actual.backgroundColor],
      expected: [expected.color, expected.backgroundColor],
    }
    sample.remove()
    return result
  })
  expect(colors.actual).toEqual(colors.expected)
  expect(colors.actual[0]).not.toEqual(colors.actual[1])
}

async function expectVisibleFocusBorder(control: Locator) {
  await control.press('Tab')
  const border = () =>
    control.locator('xpath=..').evaluate((element) => getComputedStyle(element).borderColor)
  const blurred = await border()
  await control.focus()
  await expect(control).toBeFocused()
  await expect.poll(border).not.toBe(blurred)
}

function envelope<T>(data: T) {
  return {
    success: true,
    data,
  }
}

async function fulfillJson(route: Route, body: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })
}
