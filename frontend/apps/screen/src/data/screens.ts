import type { ScreenKey } from '@/data/contracts/scope'

export interface ScreenDef {
  key: ScreenKey
  route: string
  title: string
  icon: string // @lucide/vue 图标名
}

export const SCREENS: ScreenDef[] = [
  {
    key: 'factory',
    route: '/factory',
    title: '工厂总览',
    icon: 'LayoutDashboard',
  },
  {
    key: 'equipment',
    route: '/equipment',
    title: '设备监控',
    icon: 'Cpu',
  },
  { key: 'line', route: '/line', title: '产线监控', icon: 'Factory' },
  {
    key: 'workshop',
    route: '/workshop',
    title: '车间总览',
    icon: 'Building2',
  },
  {
    key: 'warehouse',
    route: '/warehouse',
    title: '仓储物流',
    icon: 'Warehouse',
  },
  {
    key: 'quality',
    route: '/quality',
    title: '质量看板',
    icon: 'ShieldCheck',
  },
]

/** 路径归属哪块大屏（含子路由如 /line/[id]）；非大屏路由返回 undefined。 */
export function screenForPath(path: string): ScreenKey | undefined {
  const hit = SCREENS.find((s) => path === s.route || path.startsWith(`${s.route}/`))
  return hit?.key
}

const entryPermissions: Partial<Record<ScreenKey | 'andon', string[]>> = {
  andon: ['business.mes.operations.read'],
  equipment: [
    'business.iiot.telemetry.read',
    'business.iiot.alarms.read',
    'business.maintenance.work-orders.read',
  ],
  warehouse: [
    'business.wms.receipts.read',
    'business.wms.shipments.read',
    'business.wms.counts.read',
    'business.wms.automation.manage',
  ],
  quality: ['business.quality.inspection-records.read', 'business.quality.ncr.read'],
}

export function canReadRealScreen(key: ScreenKey | 'andon', codes: string[] | undefined) {
  return entryPermissions[key]?.some((permission) => codes?.includes(permission) === true)
}
