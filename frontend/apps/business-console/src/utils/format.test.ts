import { describe, expect, it } from 'vitest'

import {
  formatDate,
  formatDateTime,
  formatProductionQuantity,
  formatWarehouseQuantity,
  localeDateTimeFormatter,
} from './format'

describe('formatDateTime', () => {
  it('空值返回「无」', () => {
    expect(formatDateTime(undefined)).toBe('无')
    expect(formatDateTime(null)).toBe('无')
    expect(formatDateTime('')).toBe('无')
  })

  it('非日期串原样返回（如本地乐观行的「本次录入」）', () => {
    expect(formatDateTime('本次录入')).toBe('本次录入')
    expect(formatDateTime('not-a-date')).toBe('not-a-date')
  })

  it('把过长的 ISO 时间格式化成本地「YYYY-MM-DD HH:mm」', () => {
    // 用本地时间字符串（无 Z），解析与格式化都在本地时区，结果与时区无关。
    expect(formatDateTime('2026-06-08T13:01:33.4122550')).toBe('2026-06-08 13:01')
    expect(formatDateTime('2026-01-05T09:07:00')).toBe('2026-01-05 09:07')
  })

  it('月/日/时/分补零', () => {
    expect(formatDateTime('2026-03-02T04:05:00')).toBe('2026-03-02 04:05')
  })
})

describe('formatDate', () => {
  it('只返回「YYYY-MM-DD」', () => {
    expect(formatDate('2026-06-08T13:01:33')).toBe('2026-06-08')
  })
  it('空值与非日期', () => {
    expect(formatDate(null)).toBe('无')
    expect(formatDate('本次录入')).toBe('本次录入')
  })
})

it('保留仓储数量六位精度，微小盘点差异仍可见', () => {
  expect(formatWarehouseQuantity(0.2525)).toBe('0.2525')
  expect(formatWarehouseQuantity(0.000001)).toBe('0.000001')
  expect(formatWarehouseQuantity(0)).toBe('0')
})

it('本地化时间保留业务缺值文案和非日期文本，有效时刻按设备语言显示', () => {
  const format = localeDateTimeFormatter('尚未收到')
  const instant = '2026-11-01T01:15:30-05:00'
  expect(format(null)).toBe('尚未收到')
  expect(localeDateTimeFormatter(undefined)(null)).toBeUndefined()
  expect(format('本次录入')).toBe('本次录入')
  expect(format(instant)).toBe(new Date(instant).toLocaleString())
})

it('生产数量保留三位小数，仓储数量保留六位，两者缺值均按零显示', () => {
  expect(formatProductionQuantity(1.234567)).toBe('1.235')
  expect(formatWarehouseQuantity(1.234567)).toBe('1.234567')
  expect(formatProductionQuantity(null)).toBe('0')
})
