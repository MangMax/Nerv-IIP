import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import MesIndexPage from './index.vue'

const cockpitAuth = vi.hoisted(() => ({ permissionCodes: ['cockpit-lanes'] }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ principal: cockpitAuth }) }))
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRouter: () => ({
    resolve: () => ({
      matched: [{}],
      meta: { requiresAuth: true, requiredPermissions: ['cockpit-lanes'] },
    }),
  }),
}))

// 名录解析不是这些用例的被测对象；给稳定桩（解析不出名称→页面回退显编码），
// 避免真实实现去取业务上下文 store 而要求测试装 Pinia。
vi.mock('@/composables/master-data/useSkuNames', async () => {
  const { computed } = await import('vue')
  return {
    useSkuNames: () => ({
      resolveSkuName: () => undefined,
      resolveSkuLabel: (code?: string | null) => code ?? '未指定物料',
      skuByCode: computed(() => new Map<string, string>()),
      skusPending: computed(() => false),
    }),
  }
})
vi.mock('@/composables/master-data/useBusinessPartnerNames', async () => {
  const { computed } = await import('vue')
  return {
    useBusinessPartnerNames: () => ({
      resolvePartner: () => undefined,
      resolvePartnerLabel: (code?: string | null, fallback = '未指定') => code ?? fallback,
      partnerByCode: computed(() => new Map<string, string>()),
      partners: computed(() => []),
      partnersPending: computed(() => false),
    }),
  }
})
vi.mock('@/composables/master-data/useMasterDataDisplayNames', async () => {
  const { computed } = await import('vue')
  const emptyIndex = computed(() => new Map<string, string>())
  return {
    useMasterDataDisplayNames: () => ({
      resolveDevice: () => undefined,
      resolveLocation: () => undefined,
      resolveWorkCenter: () => undefined,
      resolveTeam: () => undefined,
      resolveUom: () => undefined,
      resolveWorkshop: () => undefined,
      resolveLine: () => undefined,
      formatUom: (code?: string | null, fallback = '') => code ?? fallback,
      locationByCode: emptyIndex,
      workCenterByCode: emptyIndex,
      teamByCode: emptyIndex,
      uomByCode: emptyIndex,
      workshopByCode: emptyIndex,
      lineByCode: emptyIndex,
    }),
  }
})

const overviewState = vi.hoisted(() => ({
  hasOverview: true,
  blockers: [] as Array<{ areaCode?: string; code?: string; count?: number; message?: string }>,
  counts: [] as Array<{ count?: number; key: string }>,
  overviewError: undefined as Error | undefined,
  overviewPending: false,
  // 读面四态：驾驶舱的所有结论都以它为准，'ready' 之外一律不许下结论。
  readState: 'ready' as 'idle' | 'loading' | 'error' | 'ready',
  pendingWork: [] as Array<{ count?: number }>,
  refreshOverview: vi.fn(),
}))

// 「我的班组」那块的数字来自工序任务读面（按登录人授权作业范围过滤后的服务端 total）。
// 这里按 status 分别给桩，用例才能验「待开工 / 进行中」各自取到了自己的数。
const myScopeState = vi.hoisted(() => ({
  scope: undefined as { kind: string; id: string; displayName?: string } | undefined,
  scopeMessage: '',
  readState: 'ready' as 'idle' | 'loading' | 'error' | 'ready',
  failedBucket: '',
  refresh: vi.fn(),
  totals: {} as Record<string, number>,
}))

vi.mock('@/composables/mes', () => {
  function readonlyRef<T>(read: () => T) {
    return {
      __v_isRef: true,
      get value() {
        return read()
      },
    }
  }

  return {
    // 阻塞原因中文化后首页要用它把 reason 码翻成「说法 + 下一步」；
    // 这里给和真实实现同构的最小桩，保持用例只关心路由跳转。
    describeMesReadinessReason: (reason: string) => ({
      code: reason,
      label: reason,
      nextStep: '查看阻塞详情并按来源业务页面处理',
    }),
    useMesOverview: () => ({
      blockers: readonlyRef(() => overviewState.blockers),
      counts: readonlyRef(() => overviewState.counts),
      overview: readonlyRef(() => (overviewState.hasOverview ? {} : undefined)),
      overviewError: readonlyRef(() => overviewState.overviewError),
      overviewPending: readonlyRef(() => overviewState.overviewPending),
      overviewState: readonlyRef(() => overviewState.readState),
      pendingWork: readonlyRef(() => overviewState.pendingWork),
      refreshOverview: overviewState.refreshOverview,
    }),
    mesWorkScopeKindLabel: (kind: string) =>
      ({ team: '班组', 'work-center': '工作中心' })[kind] ?? kind,
    useMesOperationTasks: () => {
      const filters = { status: undefined as string | undefined, take: 0 }
      return {
        filters,
        operationTasksTotal: readonlyRef(() => myScopeState.totals[filters.status ?? ''] ?? 0),
        operationTasksState: readonlyRef(() =>
          filters.status === myScopeState.failedBucket ? 'error' : myScopeState.readState,
        ),
        refreshOperationTasks: myScopeState.refresh,
        operationListScope: readonlyRef(() => myScopeState.scope),
        operationListScopeMessage: readonlyRef(() => myScopeState.scopeMessage),
      }
    },
  }
})

describe('MES index page', () => {
  beforeEach(() => {
    cockpitAuth.permissionCodes = ['cockpit-lanes']
    overviewState.hasOverview = true
    overviewState.blockers = []
    overviewState.counts = []
    overviewState.overviewError = undefined
    overviewState.overviewPending = false
    overviewState.readState = 'ready'
    overviewState.pendingWork = []
    overviewState.refreshOverview.mockReset()
    myScopeState.scope = { kind: 'team', id: 'TEAM-A', displayName: '注塑一班' }
    myScopeState.failedBucket = ''
    myScopeState.refresh.mockReset()
    myScopeState.scopeMessage = ''
    myScopeState.readState = 'ready'
    myScopeState.totals = { Queued: 0, InProgress: 0, Paused: 0, ScheduleInvalidated: 0 }
  })

  function mountPage() {
    return mount(MesIndexPage, {
      global: {
        stubs: {
          BusinessLayout: {
            template: '<main><slot /></main>',
          },
          RouterLink: {
            props: ['to'],
            template:
              '<a data-router-link :data-to="typeof to === \'string\' ? to : to.path"><slot /></a>',
          },
        },
      },
    })
  }

  it('routes the blocker command card to capacity when blockers exist', () => {
    overviewState.blockers = [
      {
        areaCode: 'Equipment',
        code: 'AssetUnavailable',
        count: 2,
        message: '设备不可用',
      },
    ]

    const wrapper = mountPage()
    const blockerCard = wrapper
      .findAll('[data-router-link]')
      .find((link) => link.text().includes('查看异常与产能'))

    expect(blockerCard).toBeDefined()
    expect(blockerCard!.attributes('data-to')).toBe('/mes/capacity')
    expect(blockerCard!.text()).toContain('查看异常与产能')
  })

  it('只读驾驶舱显示汇总且不发起工序刷新或提供越权入口', async () => {
    cockpitAuth.permissionCodes = []
    overviewState.pendingWork = [{ count: 2 }]
    const wrapper = mountPage()
    expect(wrapper.text()).toContain('待办工作')
    expect(wrapper.text()).not.toContain('我的工序')
    expect(wrapper.text()).not.toContain('角色工作台')
    expect(wrapper.findAll('[data-router-link]')).toHaveLength(0)
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '刷新')!
      .trigger('click')
    expect(myScopeState.refresh).not.toHaveBeenCalled()
  })

  it('以中文展示阻塞来源与原因，未知来源和原因使用通用标签', () => {
    overviewState.blockers = [
      { areaCode: 'capacity-schedule', code: 'SCHEDULE_INVALIDATED', count: 1 },
      { areaCode: 'new-area', code: 'NEW_BLOCKER', count: 1 },
    ]

    const text = mountPage().text()
    expect(text).toContain('产能与排程')
    expect(text).toContain('排程已失效')
    expect(text).toContain('其他来源')
    expect(text).toContain('其他阻塞')
    expect(text).not.toMatch(/capacity-schedule|SCHEDULE_INVALIDATED|new-area|NEW_BLOCKER/)
  })

  // 读面取不到数据时，页面绝不能替现场下「没有阻塞 / 可以继续推进」的结论。
  const SAFETY_CLAIMS = ['没有汇总阻塞', '没有阻塞', '没有生产阻塞', '暂无阻塞', '一切正常']

  it('读面失败时不断言现场无阻塞，改为明说取不到并给重试', () => {
    overviewState.readState = 'error'
    overviewState.overviewError = new Error('网关暂时不可用')

    const text = mountPage().text()

    for (const claim of SAFETY_CLAIMS) {
      expect(text).not.toContain(claim)
    }
    expect(text).toContain('数据加载失败')
    expect(text).toContain('重试')
    expect(text).toContain('无法判断现场是否存在阻塞')
  })

  it('读面失败时指标显示占位而不是 0', () => {
    overviewState.readState = 'error'
    overviewState.counts = [
      { key: 'work-orders', count: 12 },
      { key: 'operation-tasks', count: 34 },
    ]

    const text = mountPage().text()

    expect(text).toContain('—')
    expect(text).toContain('数据获取失败')
    expect(text).not.toContain('12')
    expect(text).not.toContain('34')
  })

  it('业务上下文未就绪时不渲染 0，也不下任何结论', () => {
    overviewState.readState = 'idle'

    const text = mountPage().text()

    for (const claim of SAFETY_CLAIMS) {
      expect(text).not.toContain(claim)
    }
    expect(text).toContain('尚未选择业务范围')
    expect(text).toContain('—')
  })

  it('概览尚未返回时不宣称没有待办', () => {
    overviewState.hasOverview = false

    const text = mountPage().text()
    expect(text).toContain('尚未取得待办数据')
    expect(text).not.toContain('当前没有按角色汇总的待办')
  })

  it('确实读到数据且为空时才说没有阻塞', () => {
    overviewState.readState = 'ready'

    const text = mountPage().text()

    expect(text).toContain('当前范围内没有阻塞')
    expect(text).toContain('进入工单与派工')
  })

  // 走查台账 #50：驾驶舱只有全厂总量，班组长看不到「我这一摊」。
  describe('我的班组维度', () => {
    it('按作业范围给出四个未终态计数，并写明这是谁的范围', () => {
      myScopeState.totals = { Queued: 12, InProgress: 3, Paused: 5, ScheduleInvalidated: 7 }

      const wrapper = mountPage()
      const text = wrapper.text()

      expect(text).toContain('我的工序')
      expect(text).toContain('注塑一班（班组）')
      const cells = wrapper
        .get('section[aria-labelledby="my-tasks-heading"]')
        .findAll('[data-slot="nv-metric-strip"] > *')
      expect(cells.map((cell) => cell.text())).toEqual([
        '待开工12个',
        '进行中3个',
        '已暂停5个',
        '排程已失效7个',
      ])

      const queueLink = wrapper
        .findAll('[data-router-link]')
        .find((link) => link.text().includes('工序队列'))
      expect(queueLink?.attributes('data-to')).toBe('/mes/operation-tasks')
    })

    // 全厂总量与「我负责的」并排出现，口径必须自带标注，否则两组数字会被读成同一回事。
    it('全厂那一条明确标注全厂口径，不再叫「在制」', () => {
      const text = mountPage().text()

      expect(text).toContain('全厂工单')
      expect(text).toContain('全厂工序任务')
      expect(text).not.toContain('在制工单')
    })

    it('范围数字没读到时显占位，不拿 0 当结论', () => {
      myScopeState.readState = 'error'
      myScopeState.totals = { Queued: 12, InProgress: 3, Paused: 5, ScheduleInvalidated: 7 }

      const text = mountPage().text()

      expect(text).not.toContain('12')
      expect(text).toContain('—')
    })

    it('单个状态查询失败时显示范围与失败提示，刷新可重查全部指标', async () => {
      myScopeState.failedBucket = 'InProgress'
      myScopeState.totals = { Queued: 12, InProgress: 3 }
      const wrapper = mountPage()
      const scope = wrapper.get('section[aria-labelledby="my-tasks-heading"]')
      expect(scope.text()).toContain('注塑一班（班组） · 数据获取失败')
      expect(scope.text()).toContain('进行中—')
      expect(scope.text()).toContain('待开工12个')
      const refresh = wrapper.findAll('button').find((button) => button.text() === '刷新')
      await refresh!.trigger('click')
      expect(myScopeState.refresh).toHaveBeenCalledTimes(4)
      expect(overviewState.refreshOverview).toHaveBeenCalledOnce()
    })

    it('作业范围本身还没确定时，把原因说出来而不是空着', () => {
      myScopeState.scope = undefined
      myScopeState.scopeMessage = '你的账号还没有配置作业范围，请联系管理员。'

      expect(mountPage().text()).toContain('你的账号还没有配置作业范围，请联系管理员。')
    })
  })
})
