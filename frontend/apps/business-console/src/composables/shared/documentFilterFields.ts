const fieldLabels = {
  keyword: '关键字',
  externalTaskId: '外部任务号',
  sourceDocumentId: '来源单据',
  scannedValue: '扫码原文',
  warehouseTaskId: '仓库任务',
  status: '状态',
  locationCode: '库位',
  lotNo: '批次',
  skuCode: '物料',
} as const

type Field = keyof typeof fieldLabels

export function documentFilterFields(
  filters: Partial<Record<Field, string | null>>,
  statusLabels?: Record<string, string> | readonly { value: string; label: string }[],
  extra: Field[] = [],
) {
  const keys: Field[] = ['keyword', ...extra]
  if (statusLabels) keys.push('status')
  return keys.map((key) => {
    const value = filters[key]?.trim() ?? ''
    let text = value
    if (key === 'status' && statusLabels) {
      text = Array.isArray(statusLabels)
        ? (statusLabels.find((option) => option.value === value)?.label ?? value)
        : ((statusLabels as Record<string, string>)[value] ?? value)
    }
    return {
      key,
      header: fieldLabels[key],
      value,
      text,
      set: (next: string) => {
        filters[key] = key === 'keyword' ? next : next || undefined
      },
    }
  })
}

/** A page-owned control can be restored through the same model as a user edit. */
export function queryFilterField(
  key: string,
  header: string,
  model: { value: string },
  empty = '',
  options: readonly { value: string; label: string }[] = [],
) {
  const value = model.value === empty ? '' : model.value
  return {
    key,
    header,
    value,
    text: options.find((option) => option.value === value)?.label ?? value,
    set(next: string) {
      model.value = next || empty
    },
  }
}

export function includeDisabledField(model: { value: boolean }) {
  return {
    key: 'includeDisabled',
    header: '状态范围',
    value: model.value ? 'true' : '',
    text: '含停用',
    set(value: string) {
      model.value = value === 'true'
    },
  }
}
