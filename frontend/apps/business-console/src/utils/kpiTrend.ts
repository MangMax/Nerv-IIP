import type { NvMetricDelta } from '@nerv-iip/ui'

type KpiTrendKind = 'count' | 'amount' | 'rate'

function formatAbsolute(value: number, kind: KpiTrendKind): string {
  if (kind === 'count') return String(Math.round(value))
  if (kind === 'rate') return `${value.toFixed(1)}pt`
  return value.toFixed(2)
}

/**
 * 指标的好坏方向——决定 delta 配色，不影响箭头（箭头永远跟着数值走向）。
 *
 * - `higher-better`（默认）：产量、合格率、可用量涨了是好事。
 * - `lower-better`：逾期单、不良品、欠料涨了是坏事——箭头仍朝上，配色转 danger，
 *   免得"超期 +3"被涂成绿色。
 * - `neutral`：本身无好坏的余额类（应收未结、应付未结）。涨跌都只报方向不下judgment，
 *   给财务留判断空间。
 */
export type KpiPolarity = 'higher-better' | 'lower-better' | 'neutral'

export interface DeltaOptions {
  kind?: KpiTrendKind
  polarity?: KpiPolarity
}

/**
 * 由已经画出来的 series 首尾算变化幅度。
 *
 * **这是卡片上百分比的唯一来源**：任何调用方都不许自己算一个 delta 传进去，
 * 否则线与数字会各说各话。
 *
 * - `rate` 类用**百分点**（良率 95.1% → 96.4% 是 `+1.3pt`，不是 `+1.37%`）。
 * - 起点为 0 时相对变化无意义，退化成绝对增量。
 */
export function deltaFrom(
  series: readonly number[],
  options: DeltaOptions = {},
): NvMetricDelta | undefined {
  if (series.length < 2) return undefined
  const first = series[0]
  const last = series[series.length - 1]
  if (!Number.isFinite(first) || !Number.isFinite(last)) return undefined

  const kind = options.kind ?? 'count'
  let magnitude: number
  let text: string

  if (kind === 'rate') {
    magnitude = last - first
    text = `${magnitude > 0 ? '+' : ''}${magnitude.toFixed(1)}pt`
  } else if (first === 0) {
    magnitude = last - first
    if (magnitude === 0) return { value: '持平', direction: 'flat' }
    text = `${magnitude > 0 ? '+' : '-'}${formatAbsolute(Math.abs(magnitude), kind)}`
  } else {
    magnitude = ((last - first) / Math.abs(first)) * 100
    text = `${magnitude > 0 ? '+' : ''}${magnitude.toFixed(1)}%`
  }

  // 阈值取显示精度的一半：显示成 "+0.0%" 的变化读作持平，别配上箭头。
  const threshold = 0.05
  const direction = magnitude > threshold ? 'up' : magnitude < -threshold ? 'down' : 'flat'
  if (direction === 'flat') return { value: '持平', direction: 'flat' }

  const polarity = options.polarity ?? 'higher-better'
  const tone =
    polarity === 'neutral'
      ? ('neutral' as const)
      : polarity === 'lower-better'
        ? direction === 'up'
          ? ('danger' as const)
          : ('success' as const)
        : undefined

  return { value: text, direction, tone }
}
