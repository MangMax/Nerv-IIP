/**
 * 业务前端通用格式化工具。
 * 统一时间显示：后端返回的是 ISO/DateTimeOffset（如 2026-06-08T05:01:33.4122550Z），
 * 直接展示又长又含时区后缀；本工具统一成本地「YYYY-MM-DD HH:mm」。
 */

import { format } from 'date-fns'

/** 按设备语言显示日期与时间。缺值文案由页面决定，非日期业务文本原样保留。 */
export function localeDateTimeFormatter<Empty extends string | undefined>(emptyText: Empty) {
  return (value?: string | null): string | Empty => {
    if (!value) return emptyText
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
  }
}

/** 格式化为本地「YYYY-MM-DD HH:mm」；空值返回「无」，非日期串原样返回（如「本次录入」）。 */
export function formatDateTime(value?: string | null): string {
  if (!value) return '无'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return format(date, 'u-MM-dd HH:mm')
}

/** 仅日期「YYYY-MM-DD」。 */
export function formatDate(value?: string | null): string {
  if (!value) return '无'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return format(date, 'u-MM-dd')
}

/** 本地今天「YYYY-MM-DD」，用作表单生效日 / 有效期起的默认值。 */
export function today(): string {
  const date = new Date()
  return format(date, 'u-MM-dd')
}

export function formatProductionQuantity(value?: number | null): string {
  return (value ?? 0).toLocaleString(undefined, { maximumFractionDigits: 3 })
}

const warehouseQuantity = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 })

export function formatWarehouseQuantity(value?: number | null): string {
  return warehouseQuantity.format(value ?? 0)
}
