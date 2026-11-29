// 时间刻度的事实源:'auto' 解析成什么刻度、该刻度下单元格多粗,只有这一份答案。
// 引擎(画图)与图例(讲图)都从这里取——否则图例会承诺图面画不出来的东西。

import type { TimeScale } from './types'

export type ResolvedTimeScale = Exclude<TimeScale, 'auto'>

/**
 * 把 `'auto'` 解析成真实刻度:按计划期跨度决定。
 * 引擎和图例共用此函数。
 */
export function resolveTimeScale(
  scale: TimeScale | undefined,
  horizon?: { startUtc?: string; endUtc?: string },
): ResolvedTimeScale {
  if (scale && scale !== 'auto') return scale
  if (!horizon?.startUtc || !horizon?.endUtc) return 'day'
  const days = (Date.parse(horizon.endUtc) - Date.parse(horizon.startUtc)) / 86_400_000
  if (!Number.isFinite(days)) return 'day'
  if (days <= 2) return 'hour'
  if (days <= 14) return 'day'
  if (days <= 90) return 'week'
  return 'month'
}
