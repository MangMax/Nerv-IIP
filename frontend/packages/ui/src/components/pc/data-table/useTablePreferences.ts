import { computed, onMounted, ref, watch } from 'vue'
import type { NvDataTableColumn, NvDataTableDensity, NvDataTableFilters } from './types'

interface FilterPreset {
  name: string
  filters: NvDataTableFilters
  query?: Record<string, string>
}

interface Preferences {
  presets?: FilterPreset[]
  order?: string[]
  visibility?: Record<string, boolean>
  density?: NvDataTableDensity
}

function readPreferences(key: string | undefined): Preferences {
  if (!key) return {}
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) ?? 'null')
    if (!saved || typeof saved !== 'object') return {}
    return {
      presets: Array.isArray(saved.presets)
        ? saved.presets.filter(
            (preset: FilterPreset) =>
              preset &&
              (!preset.query ||
                (typeof preset.query === 'object' &&
                  Object.values(preset.query).every((value) => typeof value === 'string'))) &&
              typeof preset.name === 'string' &&
              preset.filters &&
              typeof preset.filters === 'object' &&
              !Array.isArray(preset.filters) &&
              Object.values(preset.filters).every(
                (value) =>
                  typeof value === 'string' ||
                  (Array.isArray(value) && value.every((item) => typeof item === 'string')),
              ),
          )
        : [],
      order: Array.isArray(saved.order)
        ? [...new Set<string>(saved.order.filter((item: unknown) => typeof item === 'string'))]
        : undefined,
      visibility: Object.fromEntries(
        Object.entries(saved.visibility ?? {}).filter(
          (entry): entry is [string, boolean] => typeof entry[1] === 'boolean',
        ),
      ),
      density: ['comfortable', 'compact'].includes(saved.density) ? saved.density : undefined,
    }
  } catch {
    return {}
  }
}

export function useTablePreferences<T extends object>(props: {
  columns: NvDataTableColumn<T>[]
  density: NvDataTableDensity
  preferenceKey?: string
}) {
  const preferences = ref<Preferences>({})
  const storageKey = computed(() =>
    props.preferenceKey ? `nerv:table:v1:${props.preferenceKey}` : undefined,
  )
  onMounted(() => {
    watch(
      storageKey,
      (key) => {
        preferences.value = readPreferences(key)
      },
      { immediate: true, flush: 'sync' },
    )
  })

  function update(next: Preferences) {
    preferences.value = next
    if (!storageKey.value) return
    try {
      window.localStorage.setItem(storageKey.value, JSON.stringify(next))
    } catch {
      // Private browsing or a full store can still use in-memory settings.
    }
  }

  const pinnedActions = computed(() =>
    props.preferenceKey ? props.columns.find((col) => col.key === 'actions') : undefined,
  )
  const movableColumns = computed(() => {
    const remaining = new Map(props.columns.map((column) => [column.key, column]))
    if (pinnedActions.value) remaining.delete(pinnedActions.value.key)
    const ordered: NvDataTableColumn<T>[] = []
    for (const key of preferences.value.order ?? []) {
      const column = remaining.get(key)
      if (column) {
        ordered.push(column)
        remaining.delete(key)
      }
    }
    return [...ordered, ...remaining.values()]
  })
  const orderedColumns = computed(() => {
    const columns = [...movableColumns.value]
    if (pinnedActions.value)
      columns.splice(props.columns.indexOf(pinnedActions.value), 0, pinnedActions.value)
    return columns
  })
  const visibleColumns = computed(() => {
    const columns = orderedColumns.value.filter(
      (column) =>
        column === pinnedActions.value ||
        column.hideable === false ||
        (preferences.value.visibility?.[column.key] ?? !column.defaultHidden),
    )
    if (columns.some((column) => column !== pinnedActions.value) || !movableColumns.value.length)
      return columns
    const first = movableColumns.value[0]
    return orderedColumns.value.filter(
      (column) => column === first || column === pinnedActions.value,
    )
  })
  const visibleDataColumns = computed(() =>
    visibleColumns.value.filter((column) => column !== pinnedActions.value),
  )
  const visibleKeys = computed(() => new Set(visibleColumns.value.map((column) => column.key)))
  function toggleColumn(key: string, visible: boolean) {
    if (!visible && visibleKeys.value.has(key) && visibleDataColumns.value.length <= 1) return
    update({
      ...preferences.value,
      visibility: { ...preferences.value.visibility, [key]: visible },
    })
  }
  function moveColumn(index: number, offset: -1 | 1) {
    const order = movableColumns.value.map((column) => column.key)
    const target = index + offset
    if (index < 0 || index >= order.length || target < 0 || target >= order.length) return
    ;[order[index], order[target]] = [order[target], order[index]]
    update({ ...preferences.value, order })
  }
  function resetColumns() {
    update({ density: preferences.value.density, presets: preferences.value.presets })
  }
  const presets = computed(() => preferences.value.presets ?? [])
  function savePreset(name: string, filters: NvDataTableFilters, query: Record<string, string>) {
    const trimmed = name.trim()
    if (!trimmed || presets.value.some((preset) => preset.name === trimmed)) return
    update({
      ...preferences.value,
      presets: [...presets.value, { name: trimmed, filters: { ...filters }, query }],
    })
  }
  function removePreset(name: string) {
    update({
      ...preferences.value,
      presets: presets.value.filter((preset) => preset.name !== name),
    })
  }
  const innerDensity = computed({
    get: () => preferences.value.density ?? props.density,
    set: (density: NvDataTableDensity) => update({ ...preferences.value, density }),
  })
  return {
    presets,
    savePreset,
    removePreset,
    movableColumns,
    visibleDataColumns,
    visibleColumns,
    visibleKeys,
    toggleColumn,
    moveColumn,
    resetColumns,
    innerDensity,
  }
}
