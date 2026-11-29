<script setup lang="ts">
import { Skeleton } from '@nerv-iip/ui'
import { CalendarClockIcon } from '@lucide/vue'
import { computed, ref, toRef } from 'vue'
import type { TaskDragPayload, TimeScale } from '../engine/engine'
import type { LaneOrder, ScheduleModel } from '../model/types'
import { useEngine } from './useEngine'
import '../styles/scheduling.css'

// 内部工作组件:GanttChart(view=order)与 ResourceSchedulerBoard(view=resource)的共享内核。
const props = withDefaults(
  defineProps<{
    view: 'order' | 'resource'
    model?: ScheduleModel
    scale?: TimeScale
    readOnly?: boolean
    loading?: boolean
    groupBy?: string
    laneOrder?: LaneOrder
  }>(),
  { scale: 'auto', readOnly: false, loading: false },
)

const emit = defineEmits<{
  taskSelect: [taskId: string]
  taskDragEnd: [payload: TaskDragPayload]
  conflictClick: [taskId: string]
  lockedDragAttempt: [taskId: string]
}>()

const container = ref<HTMLElement>()
const unresolvedFactoryTime = computed(() => props.model?.timezones?.length === 0)
const isEmpty = computed(() => {
  const model = props.model
  if (!model || model.tasks.length) return false
  const hasLanes =
    model.groupValues?.[props.groupBy ?? 'workCenter']?.length ||
    model.resources.length ||
    model.validationContext?.resources.length
  return props.view !== 'resource' || !hasLanes || !model.horizon.startUtc || !model.horizon.endUtc
})

const { command, dropTargetAt } = useEngine({
  container,
  model: toRef(props, 'model'),
  view: props.view,
  scale: toRef(props, 'scale'),
  readOnly: toRef(props, 'readOnly'),
  groupBy: toRef(props, 'groupBy'),
  laneOrder: toRef(props, 'laneOrder'),
  on: {
    taskSelected: (p) => emit('taskSelect', p.taskId),
    taskDragEnd: (p) => emit('taskDragEnd', p),
    conflictClicked: (p) => emit('conflictClick', p.taskId),
    lockedDragAttempt: (p) => emit('lockedDragAttempt', p.taskId),
  },
})

/** 供父组件(工作台)下发命令,如缩放/定位/选中。 */
defineExpose({ command, dropTargetAt })
</script>

<template>
  <div class="relative h-full w-full">
    <div v-if="loading" data-testid="gantt-skeleton" class="flex h-full w-full flex-col gap-2 p-4">
      <Skeleton v-for="i in 6" :key="i" class="h-7 w-full" />
    </div>
    <template v-else>
      <div
        ref="container"
        :data-view="view"
        data-engine="native"
        class="absolute inset-0 min-h-[50px]"
        :class="{ invisible: unresolvedFactoryTime || isEmpty || !model }"
      />
      <p v-if="unresolvedFactoryTime" role="status" class="p-4 text-sm text-muted-foreground">
        工厂时区尚未解析，保留当前草案；请核对工厂配置后查看时间轴。
      </p>
      <div
        v-else-if="isEmpty"
        data-testid="gantt-empty"
        role="status"
        aria-live="polite"
        class="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-md border border-dashed bg-card text-center text-muted-foreground"
      >
        <CalendarClockIcon class="h-8 w-8" aria-hidden="true" />
        <div class="space-y-1">
          <p class="text-sm font-medium">暂无排程任务</p>
          <p class="text-xs">调整筛选条件或生成排程后再查看甘特图。</p>
        </div>
      </div>
    </template>
  </div>
</template>
