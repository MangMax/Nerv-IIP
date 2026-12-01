import type { UserConfig } from 'vitepress'
import { defineConfig } from 'vitepress'
import llmstxt from 'vitepress-plugin-llms'

export default defineConfig({
  title: 'Nerv-IIP 产品文档',
  description: 'Nerv-IIP 业务平台上手指南、业务流程和当前能力边界',
  lang: 'zh-CN',
  cleanUrls: true,
  lastUpdated: true,

  // llmstxt：机读通道，产出 llms.txt 与每页 markdown，供代理把站点当文档入口消费。
  // 产出写入 .vitepress/dist，已被 vite.config.ts 的 fmt/lint 范围排除且 gitignore。
  // 站点转多语言后须加 ignoreFiles 排除非默认 locale（见 #1889 实测）。
  //
  // 类型桥接：根 package.json 把 `vite` 别名到 @voidzero-dev/vite-plus-core，插件的
  // Plugin 类型随之解析到 vite-plus，而 VitePress 的 `vite` 键对着上游 vite@5.4.21。
  // 两套 Plugin 结构等价、标称不同，直接赋值会在 apply/UserConfig 上报不兼容。断言到
  // VitePress 自己声明的那个类型，把桥接收在这一处。
  // （design-system 那份的 plugins 数组含多个来源不同的插件，类型被放宽，不需要此断言。）
  vite: {
    plugins: llmstxt() as unknown as NonNullable<NonNullable<UserConfig['vite']>['plugins']>,
  },

  themeConfig: {
    notFound: {
      title: '找不到这个页面',
      quote: '请检查地址，或返回首页重新查找。',
      linkLabel: '返回产品手册首页',
      linkText: '返回产品手册首页',
    },
    nav: [
      { text: '手册首页', link: '/' },
      { text: '安装与初始化', link: '/how-to/first-install' },
      { text: '按岗位查阅', link: '/roles/' },
      { text: '业务流程', link: '/processes/' },
      { text: '按任务查阅', link: '/how-to/' },
      { text: 'GitHub', link: 'https://github.com/MangMax/Nerv-IIP' },
    ],
    sidebar: [
      {
        text: '第1章　系统介绍',
        collapsed: false,
        items: [{ text: '开始阅读', link: '/' }],
      },
      {
        text: '第2章　安装与初始化',
        collapsed: true,
        items: [
          { text: '安装、首次登录与空白账套', link: '/how-to/first-install' },
          { text: '账号、角色与数据权限', link: '/roles/platform-admin' },
          { text: '建立工厂、物料和伙伴档案', link: '/roles/master-data' },
        ],
      },
      {
        text: '第3章　通用操作',
        collapsed: true,
        items: [
          { text: '查菜单、筛选与整理台账', link: '/how-to/ledger-controls' },
          { text: '办理审批与设置委托', link: '/roles/approval' },
          { text: '条码规则与标签打印', link: '/roles/barcode' },
          { text: '退役标签模板', link: '/how-to/retire-label-template-asset' },
        ],
      },
      {
        text: '第4章　采购、销售与财务',
        collapsed: true,
        items: [
          { text: '经营岗位分工', link: '/roles/procurement-finance' },
          { text: '采购：申请、询价与收货', link: '/roles/procurement' },
          { text: '销售：报价、转单与发货', link: '/roles/sales' },
          { text: '财务：期间、收付款与过账', link: '/roles/finance' },
          { text: '维护工作中心人工费率', link: '/how-to/maintain-work-center-cost-rates' },
          { text: '维护机器制造费用率', link: '/how-to/maintain-machine-overhead-rates' },
          { text: '核对工单成本差异', link: '/how-to/check-work-order-cost' },
          { text: '核对机器制造费用', link: '/how-to/check-machine-overhead' },
          { text: '理解预定分配与月度差异', link: '/explanation/machine-overhead' },
        ],
      },
      {
        text: '第5章　产品工程与生产执行',
        collapsed: true,
        items: [
          { text: '工程物料、BOM 与工艺路线', link: '/roles/product-engineering' },
          { text: '计划与排程', link: '/roles/planner' },
          { text: '班组派工与报工', link: '/roles/team-leader' },
          { text: '车间看板与交班', link: '/roles/screen-operator' },
          { text: '认领与关闭安灯呼叫', link: '/how-to/respond-to-andon' },
        ],
      },
      {
        text: '第6章　仓储与质量',
        collapsed: true,
        items: [
          { text: '收货、拣货与盘点', link: '/roles/warehouse' },
          { text: 'PDA 扫码与现场任务', link: '/roles/pda' },
          { text: '检验、不合格品与纠正措施', link: '/roles/quality-inspector' },
          { text: '从工序检验接续现场不良', link: '/how-to/continue-operation-inspection' },
        ],
      },
      {
        text: '第7章　设备接入与维保',
        collapsed: true,
        items: [
          { text: '连接设备、模拟与核对采样', link: '/how-to/connect-equipment' },
          { text: '采集、报警与控制', link: '/roles/equipment-engineer' },
          { text: '维保工单、停机与 OEE', link: '/roles/maintenance' },
        ],
      },
      {
        text: '第8章　跨部门业务流程',
        collapsed: true,
        items: [
          { text: '工程资料如何成为生产版本', link: '/getting-started/engineering-to-production' },
          { text: '从需求计划到完工入库', link: '/getting-started/planning-to-finished-goods' },
          { text: '从仓储收发到库存过账', link: '/getting-started/wms-inventory-cycle' },
          { text: '按流程图核对岗位交接', link: '/processes/' },
        ],
      },
      {
        text: '第9章　索引与参考',
        collapsed: true,
        items: [
          { text: '按岗位查手册', link: '/roles/' },
          { text: '按任务查操作', link: '/how-to/' },
          { text: '概念解释', link: '/explanation/' },
          { text: '字段与术语', link: '/reference/' },
        ],
      },
    ],
    search: { provider: 'local' },
    outline: { level: [2, 3], label: '本页目录' },
    docFooter: { prev: '上一页', next: '下一页' },
    returnToTopLabel: '返回顶部',
    sidebarMenuLabel: '菜单',
    lastUpdatedText: '最后更新',
  },
})
