import {
  ArrowLeftRightIcon,
  CirclePauseIcon,
  ClipboardListIcon,
  ClockAlertIcon,
  CogIcon,
  FactoryIcon,
  FlagIcon,
  GitBranchIcon,
  LayersIcon,
  LockKeyholeIcon,
  MoonIcon,
  PackageOpenIcon,
  Settings2Icon,
  TriangleAlertIcon,
  UsersIcon,
  WrenchIcon,
  ZapIcon,
} from '@lucide/vue'
import { h, render } from 'vue'

const icons = {
  workCenter: FactoryIcon,
  workshop: FactoryIcon,
  productionLine: GitBranchIcon,
  device: CogIcon,
  resource: CogIcon,
  team: UsersIcon,
  group: LayersIcon,
  order: ClipboardListIcon,
  operation: Settings2Icon,
  rest: MoonIcon,
  maintenance: WrenchIcon,
  downtime: CirclePauseIcon,
  lineChange: ArrowLeftRightIcon,
  changeover: Settings2Icon,
  locked: LockKeyholeIcon,
  late: ClockAlertIcon,
  material: PackageOpenIcon,
  equipment: CogIcon,
  conflict: TriangleAlertIcon,
  rush: ZapIcon,
  priority: FlagIcon,
}
export type Mark = keyof typeof icons
const cache = new Map<Mark, Element>()

/** Static Lucide geometry is shared; scrolling only clones visible row markers. */
export function mark(name: Mark) {
  let original = cache.get(name)
  if (!original) {
    const container = document.createElement('span')
    render(
      h(icons[name], { size: 14, 'stroke-width': 1.65, 'aria-hidden': 'true', focusable: 'false' }),
      container,
    )
    original = container.firstElementChild!.cloneNode(true) as Element
    original.setAttribute('data-mark', name)
    cache.set(name, original)
    render(null, container)
  }
  return original.cloneNode(true) as Element
}

export function groupMark(group?: string): Mark {
  switch (group) {
    case 'workCenter':
    case 'workshop':
    case 'productionLine':
    case 'resource':
    case 'device':
    case 'team':
      return group
    default:
      return 'group'
  }
}
