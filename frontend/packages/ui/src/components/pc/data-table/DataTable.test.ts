import { DOMWrapper, mount } from '@vue/test-utils'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref } from 'vue'
import NvDataTable from './NvDataTable.vue'
import type { NvDataTableColumn } from './types'

// 这两条锁住「服务端分页 / 受控排序」的公共契约。审核(#516)指出过两类回归：
// 未知 prop 会作为 DOM 属性透传，vue-tsc / 打桩单测都抓不到，只有挂真实组件才暴露。

interface Row {
  id: string
  name: string
}
// 列按 `object` 行类型标注：mount() 对泛型 SFC 默认 T=object，标 <Row> 会因 accessor 逆变而 TS2322。
const columns: NvDataTableColumn<object>[] = [
  { key: 'id', header: 'ID', sortable: true },
  { key: 'name', header: '名称' },
]
const base = { columns, rowKey: 'id', searchable: false, columnSettings: false }

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('NvDataTable 服务端分页 + 受控排序（公共契约回归）', () => {
  it('headerTitle 通过可聚焦帮助按钮向键盘和触屏用户提供列头提示', async () => {
    const wrapper = mount(NvDataTable, {
      props: {
        ...base,
        columns: [{ key: 'name', header: '效期', headerTitle: 'FEFO 说明' }],
        rows: [],
        pagination: false,
      },
    })

    const trigger = wrapper.get('thead button[aria-label="效期：FEFO 说明"]')
    expect(trigger.attributes('type')).toBe('button')

    await trigger.trigger('pointerdown', { pointerType: 'touch' })
    await trigger.trigger('pointerup', { pointerType: 'touch' })
    await trigger.trigger('click')
    expect(document.body.textContent).toContain('FEFO 说明')
    wrapper.unmount()
  })

  // P1#1：调用点统一传 `:total-items`，故公共 prop 必须叫 `totalItems`。manual 下页脚用外部总数，
  // 不得回退到当前页行数——否则服务端多页时总数/页数全错、第 2 页会被夹回第 1 页。
  it('manual：页脚总数取外部 `totalItems`，而非当前页行数', async () => {
    const rows: Row[] = Array.from({ length: 10 }, (_, i) => ({
      id: `R${i + 1}`,
      name: `行 ${i + 1}`,
    }))
    const wrapper = mount(NvDataTable, {
      props: { ...base, rows, manual: true, totalItems: 95, pageSize: 10 },
    })
    await nextTick()
    expect(wrapper.text()).toContain('95') // “显示 1–10 / 95 条”
    expect(wrapper.text()).not.toContain('/ 10 条') // 若 totalItems 未绑定 → 回退 rows.length=10
  })

  it('受控服务端排序保留数据库返回的顺序，即使显示值与排序字段不同', () => {
    const wrapper = mount(NvDataTable, {
      props: {
        ...base,
        rows: [
          { id: 'B', name: 'b' },
          { id: 'A', name: 'a' },
        ],
        manual: true,
        totalItems: 95,
        sorts: [{ key: 'id', direction: 'asc' }],
      },
    })
    expect(wrapper.get('tbody tr td').text()).toBe('B')
  })

  it('完整的服务端结果允许本地排序，出现跨页记录后恢复服务端顺序', async () => {
    const rows = [
      { id: 'B', name: '乙' },
      { id: 'A', name: '甲' },
    ]
    const wrapper = mount(NvDataTable, {
      props: { ...base, rows, manual: true, sortCompleteResult: true, totalItems: 2 },
    })
    const firstId = () => wrapper.get('tbody tr td').text()
    await wrapper.get('th button.nv-dt-sort').trigger('click')
    expect(firstId()).toBe('A')
    await wrapper.setProps({ totalItems: 30 })
    expect(wrapper.find('th button.nv-dt-sort').exists()).toBe(false)
    expect(firstId()).toBe('B')
    await wrapper.setProps({ totalItems: 2 })
    expect(firstId()).toBe('B')
  })

  it('组合排序保持首列优先级，同值按第二列降序，移除第二列后恢复原同值顺序', async () => {
    const rows = [
      { id: 'B', name: '乙' },
      { id: 'A', name: '乙' },
      { id: 'C', name: '甲' },
    ]
    const wrapper = mount(NvDataTable, {
      props: {
        ...base,
        columns: columns.map((col) => ({ ...col, sortable: true })),
        rows,
      },
    })
    const [id, name] = wrapper.findAll('thead button.nv-dt-sort')
    await name.trigger('click')
    await id.trigger('click', { shiftKey: true })
    const ids = () => wrapper.findAll('tbody tr').map((row) => row.get('td').text())
    expect(ids()).toEqual(['C', 'A', 'B'])
    await id.trigger('click', { shiftKey: true })
    expect(ids()).toEqual(['C', 'B', 'A'])
    expect(wrapper.emitted('update:sorts')?.at(-1)?.[0]).toEqual([
      { key: 'name', direction: 'asc' },
      { key: 'id', direction: 'desc' },
    ])
    await id.trigger('click', { shiftKey: true })
    expect(ids()).toEqual(['C', 'B', 'A'])
    expect(wrapper.emitted('update:sorts')?.at(-1)?.[0]).toEqual([
      { key: 'name', direction: 'asc' },
    ])
  })

  // P1#2：页面用 `:client-sort="false"` + `v-model:sort`。关掉客户端排序时，点表头只发 update:sort
  // 交给父级受控，NvDataTable 不得擅自重排父级已分页好的整页。
  it('clientSort=false：点表头发 update:sort 且不内部重排', async () => {
    const rows: Row[] = [
      { id: 'B', name: 'b' },
      { id: 'A', name: 'a' },
      { id: 'C', name: 'c' },
    ]
    const wrapper = mount(NvDataTable, {
      props: { ...base, rows, pagination: false, clientSort: false, sort: null },
    })
    await nextTick()
    const firstCell = () => wrapper.findAll('tbody td')[0]?.text()
    const before = firstCell() // 原始顺序首行 = 'B'

    await wrapper.find('button.nv-dt-sort').trigger('click')
    await nextTick()

    expect(wrapper.emitted('update:sort')?.[0]?.[0]).toMatchObject({ key: 'id', direction: 'asc' })
    expect(firstCell()).toBe(before) // 受控：未内部按 id 升序重排（否则首行会变 'A'）
  })
})

// 走查发现的架构级缺陷：组件此前只有 loading + emptyMessage，请求失败必然落进空态，
// 一个 500 和「真的 0 条」渲染出同一句安慰话。以下用例锁死三态不可再被合并。
describe('NvDataTable 空 / 失败 / 未查询三态（架构契约）', () => {
  const EMPTY = '当前工厂没有批次记录。'

  it('错误态：不出现 emptyMessage 文案，给出失败提示与重试入口', async () => {
    const wrapper = mount(NvDataTable, {
      props: {
        ...base,
        rows: [],
        pagination: false,
        emptyMessage: EMPTY,
        error: new Error('网关 502'),
      },
    })
    await nextTick()

    const text = wrapper.text()
    expect(text).not.toContain(EMPTY)
    // 失败态禁止任何安慰性措辞
    expect(text).not.toContain('暂无')
    expect(text).not.toContain('没有匹配的结果')
    expect(text).toContain('数据加载失败')
    expect(text).toContain('请检查网络连接后重试')
    expect(text).not.toContain('网关 502')

    await wrapper.setProps({ error: '数据库内部错误', errorMessage: ' ' })
    expect(wrapper.text()).toContain('请检查网络连接后重试')
    expect(wrapper.text()).not.toContain('数据库内部错误')

    const retry = wrapper.findAll('button').find((b) => b.text().includes('重新加载'))
    expect(retry).toBeDefined()
    await retry!.trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    // retry 与 refresh 语义不重叠，不得互相触发
    expect(wrapper.emitted('refresh')).toBeUndefined()
    wrapper.unmount()
  })

  it('错误态把失败原因放进活动区域，读屏可播报（列表已渲染时分页失败是唯一变化）', async () => {
    const wrapper = mount(NvDataTable, {
      props: {
        ...base,
        rows: [{ id: '1', name: '甲' }],
        pagination: false,
        emptyMessage: EMPTY,
        error: new Error('网关 502'),
        errorMessage: '暂时无法查询，请稍后重试。',
      },
    })
    await nextTick()

    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toContain('数据加载失败')
    expect(alert.text()).toContain('暂时无法查询，请稍后重试。')
    expect(alert.text()).not.toContain('网关 502')
    wrapper.unmount()

    // 只有错误态播报：空态若也落进活动区域，正常查询无结果会被读屏当成告警。
    const empty = mount(NvDataTable, {
      props: { ...base, rows: [], pagination: false, emptyMessage: EMPTY },
    })
    await nextTick()
    expect(empty.find('[role="alert"]').exists()).toBe(false)
    empty.unmount()
  })

  it('错误态优先级高于空态与加载态（rows 为空 + error → 走错误态）', async () => {
    const wrapper = mount(NvDataTable, {
      props: {
        ...base,
        rows: [],
        pagination: false,
        emptyMessage: EMPTY,
        loading: true,
        error: true,
        errorMessage: '库存批次加载失败',
      },
    })
    await nextTick()

    expect(wrapper.text()).toContain('库存批次加载失败')
    expect(wrapper.text()).not.toContain(EMPTY)
    // 重试中：仍停在错误态，只把按钮置为进行中
    expect(wrapper.text()).toContain('重试中')
    wrapper.unmount()
  })

  it('错误态可被 #error 插槽整体覆盖', async () => {
    const wrapper = mount(NvDataTable, {
      props: { ...base, rows: [], pagination: false, emptyMessage: EMPTY, error: 'boom' },
      slots: { error: '<p>自定义失败呈现</p>' },
    })
    await nextTick()
    // 播报由组件承担，调用点换掉呈现也不必自己加 role="alert"
    expect(wrapper.get('[role="alert"]').text()).toContain('自定义失败呈现')
    expect(wrapper.text()).not.toContain(EMPTY)
    wrapper.unmount()
  })

  it('未查询态与空态渲染不同：说清还要选什么，且不说「暂无数据」', async () => {
    const awaiting = mount(NvDataTable, {
      props: {
        ...base,
        rows: [],
        pagination: false,
        emptyMessage: EMPTY,
        awaitingScope: true,
        awaitingScopeMessage: '请先选择物料后查询批次。',
      },
    })
    await nextTick()
    const empty = mount(NvDataTable, {
      props: { ...base, rows: [], pagination: false, emptyMessage: EMPTY },
    })
    await nextTick()

    expect(awaiting.text()).toContain('尚未发起查询')
    expect(awaiting.text()).toContain('请先选择物料后查询批次。')
    expect(awaiting.text()).not.toContain(EMPTY)
    expect(empty.text()).toContain(EMPTY)
    expect(empty.text()).not.toContain('尚未发起查询')
    expect(awaiting.text()).not.toBe(empty.text())
    awaiting.unmount()
    empty.unmount()
  })

  it('回归：不传新 prop 时行为与改动前一致（空态 / 加载骨架 / 有数据）', async () => {
    const empty = mount(NvDataTable, {
      props: { ...base, rows: [], pagination: false, emptyMessage: EMPTY },
    })
    await nextTick()
    expect(empty.text()).toContain(EMPTY)
    expect(empty.find('.nv-dt-state-icon').exists()).toBe(false)
    empty.unmount()

    const loading = mount(NvDataTable, {
      props: { ...base, rows: [], pagination: false, loading: true, skeletonRows: 3 },
    })
    await nextTick()
    expect(loading.findAll('tbody tr')).toHaveLength(3)
    expect(loading.text()).not.toContain('数据加载失败')
    loading.unmount()

    const rows: Row[] = [{ id: 'A', name: 'a' }]
    const ready = mount(NvDataTable, { props: { ...base, rows, pagination: false } })
    await nextTick()
    expect(ready.findAll('tbody tr')).toHaveLength(1)
    expect(ready.text()).toContain('a')
    ready.unmount()
  })
})

// #3734：列宽声明此前落在 <th> 上，而 <table> 是默认的 `table-layout: auto`，
// 于是 width 只是建议值、内容多的列把它挤掉（完工入库页〈入库状态〉声明 w-48
// 实测 64px，徽标被截成一个字）。修法是组件把表格切成 `table-layout: fixed`。
// jsdom 不实现表格布局、也不加载本仓库的样式表，因此这里断言的是**声明的宽度
// 真的落到了承载该宽度的元素上**（`w-*` 走 class、CSS 尺寸走 inline style），
// 也就是 fixed 布局要按它算列宽的那份输入；「声明宽度 == 渲染宽度」本身由
// `table-layout: fixed` 保证，见 NvDataTable.vue 样式块里的理由。
//
// 注意：本 describe 对样式块**零鉴别力**——把 `:deep(.nv-dt-table)` 回退成裸
// `.nv-dt-table`（即第 1 轮那版死 CSS）这里仍全绿。真正的防线是
// `apps/business-console/e2e/issue3734-column-width.spec.ts`，只有它能在真实浏览器
// 里量到渲染宽度。别把本组测试当成 `:deep` / `fixed` 的覆盖。
describe('NvDataTable 列宽声明落地到表头（#3734 回归）', () => {
  const rows: Row[] = [{ id: 'A', name: 'a' }]

  it('保留显式宽度，并让未声明宽度的列自由吸收剩余空间', async () => {
    const wrapper = mount(NvDataTable, {
      props: {
        ...base,
        columns: [
          { key: 'id', header: '入库单号', width: 'w-48' },
          { key: 'name', header: '名称' },
        ],
        rows,
        pagination: false,
      },
    })
    await nextTick()

    const heads = wrapper.findAll('thead th')
    const declared = heads[0]
    // 均分列不吃调用点声明的类；声明的类原样出现在表头上。
    expect(declared.classes()).toContain('w-48')
    expect(declared.attributes('style')).toBeUndefined()
    expect(heads[1].classes().some((c) => c.startsWith('w-'))).toBe(false)
    expect(heads[1].attributes('style')).toBeUndefined()
    expect(wrapper.get('tbody td:nth-child(2) [title="a"]').text()).toBe('a')
    wrapper.unmount()
  })

  it('CSS 尺寸宽度落到表头 inline style，且不与宽度类混用', async () => {
    const wrapper = mount(NvDataTable, {
      props: {
        ...base,
        columns: [{ key: 'id', header: '工单号', width: '160px' }],
        rows,
        pagination: false,
      },
    })
    await nextTick()

    const head = wrapper.get('thead th')
    expect(head.attributes('style')).toContain('width: 160px')
    // 两种写法互斥：CSS 尺寸是 inline style，不再同时挂一个宽度类。
    expect(head.classes().some((c) => c.startsWith('w-'))).toBe(false)
    wrapper.unmount()
  })

  // 审核第 1、2 轮：table-layout: fixed 只认 width，min-w-* 挂在 <th> 上不参与列宽
  // 计算，wms/inbound 的〈质检门禁〉因此被算成 0px。这里刻意不解析 min-w-*（等于在
  // 本仓库重写一份 Tailwind 主题表，认不出的写法会静默变成 0px 的列），调用方改用
  // 任意值宽度类 `w-[22rem]`。本格钉的是「任意值宽度类原样作为 class 落到 <th>」。
  it('任意值宽度类 w-[22rem] 原样作为 class 落到表头', async () => {
    const wrapper = mount(NvDataTable, {
      props: {
        ...base,
        columns: [{ key: 'id', header: '质检门禁', width: 'w-[22rem]' }],
        rows,
        pagination: false,
      },
    })
    await nextTick()

    const head = wrapper.get('thead th')
    expect(head.classes()).toContain('w-[22rem]')
    expect(head.attributes('style')).toBeUndefined()
    // 声明了宽度就不该再进均分池（否则 `width: 100%` 会盖掉声明值）。
    wrapper.unmount()
  })
})

describe('NvDataTable 台账操作', () => {
  const ledgerColumns: NvDataTableColumn<object>[] = [
    { key: 'name', header: '物料' },
    { key: 'stage', header: '状态', filter: 'enum' },
    { key: 'quantity', header: '数量' },
    { key: 'actions', header: '操作' },
  ]
  const rows = [
    { id: 'A', name: '轴 A', stage: '在途', quantity: 20 },
    { id: 'B', name: '轴 B', stage: '入库', quantity: 3 },
    { id: 'C', name: '齿轮', stage: '在途', quantity: 14 },
  ]
  async function popover() {
    const body = new DOMWrapper(document.body)
    await vi.waitFor(() => expect(body.find('[role="dialog"]').exists()).toBe(true))
    return body.get('[role="dialog"]')
  }
  function ledger(preferenceKey: string) {
    return mount(NvDataTable, {
      props: { columns: ledgerColumns, rows, rowKey: 'id', preferenceKey, searchable: false },
      attachTo: document.body,
    })
  }

  it.each([
    { scenario: '内置搜索', internal: true, external: false },
    { scenario: '页面筛选', internal: false, external: true },
    { scenario: '内置搜索与页面筛选', internal: true, external: true },
  ])('空态清除 $scenario 后恢复台账行并保留排序', async ({ internal, external }) => {
    const group = ref(external ? '无匹配分组' : '')
    const wrapper = mount({
      components: { NvDataTable },
      setup() {
        const queryFilters = computed(() => [
          {
            key: 'group',
            header: '分组',
            value: group.value,
            text: group.value,
            set: (value: string) => {
              group.value = value
            },
          },
        ])
        return { columns, queryFilters, items: computed(() => (group.value ? [] : rows)) }
      },
      template: `<NvDataTable :columns="columns" :rows="items" row-key="id" :query-filters="queryFilters"
        search-placeholder="查找记录" :pagination="false" />`,
    })
    await wrapper.get('thead th button').trigger('click')
    if (internal) await wrapper.get('input[placeholder="查找记录"]').setValue('无匹配记录')
    expect(wrapper.get('tbody').text()).toContain('没有匹配的结果')
    await wrapper.get('tbody button').trigger('click')
    expect(group.value).toBe('')
    expect(wrapper.get<HTMLInputElement>('input[placeholder="查找记录"]').element.value).toBe('')
    expect(wrapper.findAll('tbody tr')).toHaveLength(3)
    expect(wrapper.get('thead th').attributes('aria-sort')).toBe('ascending')
    wrapper.unmount()
  })

  it('按数值排序全部本地行并在排序列上宣告方向，操作列不提供排序', async () => {
    const wrapper = ledger('sort')
    const headers = wrapper.findAll('thead th')
    const sort = headers[2].get('button')
    const values = () => wrapper.findAll('tbody tr').map((row) => row.findAll('td')[2].text())
    await sort.trigger('click')
    expect(values()).toEqual(['3', '14', '20'])
    expect(headers[2].attributes('aria-sort')).toBe('ascending')
    await sort.trigger('click')
    expect(values()).toEqual(['20', '14', '3'])
    expect(headers[2].attributes('aria-sort')).toBe('descending')
    await sort.trigger('click')
    expect(values()).toEqual(['20', '3', '14'])
    expect(wrapper.find('[aria-sort]').exists()).toBe(false)
    expect(headers[3].find('button').exists()).toBe(false)
    wrapper.unmount()
  })

  it('字段筛选组合文本和枚举条件，移除一项保留另一项', async () => {
    const wrapper = ledger('filters')
    const names = () => wrapper.findAll('tbody tr').map((row) => row.get('td').text())
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '筛选')!
      .trigger('click')
    const filterPanel = await popover()
    expect(filterPanel.find('input[aria-label="按数量筛选"]').exists()).toBe(false)
    await filterPanel.get('input[aria-label="按物料筛选"]').setValue('轴')
    await filterPanel.get('[role="checkbox"][aria-label="在途"]').trigger('click')
    expect(names()).toEqual(['轴 A'])
    await filterPanel.get('[role="checkbox"][aria-label="入库"]').trigger('click')
    expect(names()).toEqual(['轴 A', '轴 B'])
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '物料轴')!
      .trigger('click')
    expect(names()).toEqual(['轴 A', '轴 B', '齿轮'])
    wrapper.unmount()
  })

  it('可命名保存组合，重新打开台账后应用组合并删除', async () => {
    const storage = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    })
    async function openFields(wrapper: ReturnType<typeof ledger>) {
      await wrapper
        .findAll('button')
        .find((button) => button.text().startsWith('筛选'))!
        .trigger('click')
      return popover()
    }
    const first = ledger('preset')
    let panel = await openFields(first)
    await panel.get('[aria-label="按物料筛选"]').setValue('轴')
    await panel.get('[role="checkbox"][aria-label="在途"]').trigger('click')
    await panel.get('[aria-label="组合名称"]').setValue('在途轴件')
    await panel
      .findAll('button')
      .find((button) => button.text() === '保存')!
      .trigger('click')
    first.unmount()
    const second = ledger('preset')
    panel = await openFields(second)
    await panel.get('[aria-label="应用筛选组合：在途轴件"]').trigger('click')
    expect(second.findAll('tbody tr').map((row) => row.get('td').text())).toEqual(['轴 A'])
    await panel.get('[aria-label="删除筛选组合：在途轴件"]').trigger('click')
    expect(panel.find('[aria-label="应用筛选组合：在途轴件"]').exists()).toBe(false)
    second.unmount()
  })

  it('列顺序、显隐和密度跨挂载恢复，切换台账恢复独立配置', async () => {
    const saved = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    })
    const wrapper = ledger('preferences')
    const headers = () => wrapper.findAll('thead th').map((header) => header.text())
    await wrapper.get('button[aria-label="切换为紧凑密度"]').trigger('click')
    await wrapper.get('button[aria-label="列设置"]').trigger('click')
    const settingsPanel = await popover()
    await settingsPanel.get('button[aria-label="前移数量"]').trigger('click')
    await settingsPanel.get('[role="checkbox"][aria-label="物料"]').trigger('click')
    expect(headers()).toEqual(['数量', '状态', '操作'])
    wrapper.unmount()
    const restored = ledger('preferences')
    await nextTick()
    expect(restored.findAll('thead th').map((header) => header.text())).toEqual([
      '数量',
      '状态',
      '操作',
    ])
    expect(restored.find('button[aria-label="切换为舒适密度"]').exists()).toBe(true)
    await restored.setProps({ preferenceKey: 'other' })
    expect(restored.findAll('thead th').map((header) => header.text())).toEqual([
      '物料',
      '状态',
      '数量',
      '操作',
    ])
    expect(restored.find('button[aria-label="切换为紧凑密度"]').exists()).toBe(true)
    restored.unmount()
  })

  it('服务端分页或受控排序仅提供显式声明的筛选和排序', async () => {
    const wrapper = ledger('server')
    await wrapper.setProps({ columns: [{ key: 'name', header: '物料' }], manual: true })
    expect(wrapper.find('thead button').exists()).toBe(false)
    expect(wrapper.findAll('button').some((button) => button.text() === '筛选')).toBe(false)
    await wrapper.setProps({ manual: false, clientSort: false })
    expect(wrapper.find('thead button').exists()).toBe(false)
    expect(wrapper.findAll('button').some((button) => button.text() === '筛选')).toBe(false)
    wrapper.unmount()
  })

  it('仅有业务工具插槽时仍显示工具栏', () => {
    const wrapper = mount(NvDataTable, {
      props: { ...base, rows },
      slots: { 'toolbar-start': '<button>查询订单</button>' },
    })
    expect(wrapper.get('button').text()).toBe('查询订单')
    wrapper.unmount()
  })
})
