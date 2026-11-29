import type { InventoryAvailabilityFilters } from './useBusinessInventory'

export function inventoryFilterFields(
  filters: InventoryAvailabilityFilters,
  keys: readonly (
    | 'skuCode'
    | 'locationCode'
    | 'lotNo'
    | 'serialNo'
    | 'qualityStatus'
    | 'ownerType'
  )[],
  qualityOptions: readonly { value: string; label: string }[],
) {
  const labels = {
    skuCode: '物料',
    locationCode: '库位',
    lotNo: '批次',
    serialNo: '序列号',
    qualityStatus: '质量状态',
    ownerType: '货主类型',
  }
  const owners: Record<string, string> = {
    owned: '本公司',
    customer: '客户寄售',
    supplier: '供应商寄售',
    production: '生产领用',
    maintenance: '维修备件',
  }
  return keys.map((key) => {
    const value = filters[key] ?? ''
    let text = value
    if (key === 'qualityStatus')
      text = qualityOptions.find((option) => option.value === value)?.label ?? value
    if (key === 'ownerType') text = owners[value] ?? value
    return {
      key,
      header: labels[key],
      value,
      text,
      set(next: string) {
        if (key === 'skuCode') filters.skuCode = next
        else filters[key] = next || undefined
      },
    }
  })
}
