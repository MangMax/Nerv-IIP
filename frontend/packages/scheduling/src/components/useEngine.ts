import { useColorMode } from '@nerv-iip/ui'
import { watch, type Ref } from 'vue'
import type { EngineCommand, EngineEvents, TimeScale } from '../engine/engine'
import { NativeSchedulingEngine } from '../engine/native/NativeSchedulingEngine'
import type { LaneOrder, ScheduleModel } from '../model/types'

export interface UseEngineOptions {
  container: Ref<HTMLElement | undefined>
  model: Ref<ScheduleModel | undefined>
  view: 'order' | 'resource'
  scale: Ref<TimeScale>
  readOnly: Ref<boolean>
  groupBy?: Ref<string | undefined>
  laneOrder?: Ref<LaneOrder | undefined>
  on?: Partial<{ [E in keyof EngineEvents]: (p: EngineEvents[E]) => void }>
}

export function useEngine(opts: UseEngineOptions) {
  let engine: NativeSchedulingEngine | undefined
  const { isDark } = useColorMode()
  const pending: EngineCommand[] = []

  function command(value: EngineCommand) {
    if (engine) engine.applyCommand(value)
    else pending.push(value)
  }

  watch(
    opts.container,
    (container, _, cleanup) => {
      if (!container) return
      const current = new NativeSchedulingEngine()
      current.mount(container, {
        view: opts.view,
        readOnly: opts.readOnly.value,
        scale: opts.scale.value,
        groupBy: opts.groupBy?.value,
        laneOrder: opts.laneOrder?.value,
        locale: 'zh',
        theme: { isDark: isDark.value, tokens: {} },
      })
      for (const [name, cb] of Object.entries(opts.on ?? {}))
        current.on(name as keyof EngineEvents, cb as never)
      engine = current
      if (opts.model.value) current.setData(opts.model.value)
      for (const value of pending.splice(0)) current.applyCommand(value)
      cleanup(() => {
        current.destroy()
        engine = undefined
      })
    },
    { immediate: true, flush: 'post' },
  )

  watch(opts.model, (model) => {
    if (model) engine?.setData(model)
  })
  watch(opts.scale, (scale) => engine?.applyCommand({ kind: 'scaleTo', scale }))
  watch(opts.readOnly, (readOnly) => engine?.applyCommand({ kind: 'setReadOnly', readOnly }))
  watch(
    () => opts.groupBy?.value,
    (groupBy) => engine?.applyCommand({ kind: 'setGroupBy', groupBy: groupBy ?? 'workCenter' }),
  )
  watch(
    () => opts.laneOrder?.value,
    (laneOrder) =>
      engine?.applyCommand({ kind: 'setLaneOrder', laneOrder: laneOrder ?? 'busiest' }),
  )
  watch(isDark, (dark) =>
    engine?.applyCommand({ kind: 'setTheme', theme: { isDark: dark, tokens: {} } }),
  )
  const dropTargetAt = (clientX: number, clientY: number) => engine?.dropTargetAt(clientX, clientY)
  return { command, dropTargetAt }
}
