import type { NvDataTableColumn, NvDataTableSort } from './types'

export function sortDataTableRows<T extends object>(
  rows: readonly T[],
  columns: readonly NvDataTableColumn<T>[],
  sorts: readonly NvDataTableSort[],
): T[] {
  const rules = sorts.flatMap(({ key, direction }) => {
    const col = columns.find((c) => c.key === key)
    return col ? [{ col, sign: direction === 'desc' ? -1 : 1 }] : []
  })
  return [...rows].sort((a, b) => {
    for (const { col, sign } of rules) {
      const av = col.accessor ? col.accessor(a) : (a as Record<string, unknown>)[col.key]
      const bv = col.accessor ? col.accessor(b) : (b as Record<string, unknown>)[col.key]
      if (av == null && bv == null) continue
      if (av == null) return -sign
      if (bv == null) return sign
      const comparison =
        av instanceof Date && bv instanceof Date
          ? av.getTime() - bv.getTime()
          : typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av).localeCompare(String(bv), 'zh-Hans-CN')
      if (comparison) return comparison * sign
    }
    return 0
  })
}
