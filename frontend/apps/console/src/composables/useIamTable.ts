import type { NvDataTableSort } from '@nerv-iip/ui'
import { shallowRef, watch, type Ref } from 'vue'
import type { IamListFilters } from './useIamAdmin'

export function useIamTableSort(filters: IamListFilters) {
  const sorts = shallowRef<NvDataTableSort[]>([])
  watch(
    sorts,
    (value) => {
      filters.sortBy = value.map((rule) => rule.key).join(',') || undefined
      filters.sortOrder = value.map((rule) => rule.direction).join(',') || undefined
      filters.pageIndex = 1
    },
    { flush: 'sync' },
  )
  return sorts
}

export function iamTableFilter(
  key: string,
  header: string,
  model: Ref<string>,
  labels?: Record<string, string>,
) {
  const value = model.value === 'all' ? '' : model.value
  return {
    key,
    header,
    value,
    text: labels?.[value] ?? value,
    set(next: string) {
      model.value = next
    },
  }
}
