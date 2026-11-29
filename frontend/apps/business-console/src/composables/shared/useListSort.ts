import type { NvDataTableSort } from '@nerv-iip/ui'
import { computed, shallowRef } from 'vue'

export function useListSort() {
  const sorts = shallowRef<NvDataTableSort[]>([])
  const sortQuery = computed(() =>
    sorts.value.length
      ? {
          sortBy: sorts.value.map(({ key }) => key).join(','),
          sortOrder: sorts.value.map(({ direction }) => direction).join(','),
        }
      : {},
  )
  return { sorts, sortQuery }
}
