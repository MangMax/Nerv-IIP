import { describe, expect, it } from 'vitest'
import { deltaFrom } from './kpiTrend'

describe('deltaFrom', () => {
  it('百分比与首尾严格对得上', () => {
    const delta = deltaFrom([100, 110, 120])
    // (120 - 100) / 100 = +20.0%
    expect(delta).toEqual({ value: '+20.0%', direction: 'up', tone: undefined })
  })

  it('下跌给 down', () => {
    expect(deltaFrom([200, 150])?.value).toBe('-25.0%')
    expect(deltaFrom([200, 150])?.direction).toBe('down')
  })

  it('rate 类用百分点而不是相对百分比', () => {
    // 95.1% → 96.4% 是 +1.3pt（相对变化是 +1.37%，那个口径在良率上是错的）
    expect(deltaFrom([95.1, 96.4], { kind: 'rate' })?.value).toBe('+1.3pt')
  })

  it('lower-better 让"涨了是坏事"的指标配 danger 色但仍是上箭头', () => {
    const delta = deltaFrom([4, 9], { polarity: 'lower-better' })
    expect(delta?.direction).toBe('up')
    expect(delta?.tone).toBe('danger')
  })

  it('起点为 0 时退化成绝对增量，不吐 Infinity', () => {
    const delta = deltaFrom([0, 12], { kind: 'count' })
    expect(delta?.value).toBe('+12')
    expect(delta?.direction).toBe('up')
  })

  it('无变化读作持平', () => {
    expect(deltaFrom([50, 50, 50])).toEqual({ value: '持平', direction: 'flat' })
  })

  it('点数不足不编 delta', () => {
    expect(deltaFrom([7])).toBeUndefined()
    expect(deltaFrom([])).toBeUndefined()
  })
})
