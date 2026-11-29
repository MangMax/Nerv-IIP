<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { GripVerticalIcon } from '@lucide/vue'
import { NvButton, NvDatePicker, NvEntityPicker } from '@nerv-iip/ui'
import type { ScheduleModel } from '@nerv-iip/scheduling'
import type { SchedulingTimeContextItem } from '@nerv-iip/api-client'
import type { WorkingSchedulePendingOperation } from '@/composables/scheduling/useWorkingScheduleDraft'
import {
  acceptsResource,
  pendingDragType,
  placementReason,
  type PendingPlacement,
} from '@/composables/scheduling/pendingPlacement'
import { factoryTimeInput, factoryTimeInstant } from '@/utils/schedulingFactoryTime'

const props = defineProps<{
  items: WorkingSchedulePendingOperation[]
  model: ScheduleModel
  timeContext?: SchedulingTimeContextItem[]
  readOnly?: boolean
}>()
const emit = defineEmits<{
  drag: [id: string]
  place: [id: string, target?: PendingPlacement]
}>()
const selectedId = ref('')
const resourceId = ref('')
const wall = ref('')
const selected = computed(() => props.items.find((item) => item.id === selectedId.value))
const resources = computed(() =>
  selected.value
    ? props.model.resources
        .filter((r) => acceptsResource(props.model, selected.value!, r.id))
        .map((r) => ({ value: r.id, label: r.text || r.id }))
    : [],
)
const center = computed(
  () =>
    props.model.validationContext?.resources.find((r) => r.resourceId === resourceId.value)
      ?.workCenterId ??
    props.model.tasks.find((task) => task.resourceId === resourceId.value)?.workCenterId ??
    (selected.value?.task && selected.value.task.resourceId === resourceId.value
      ? selected.value.task.workCenterId
      : undefined),
)
const zone = computed(
  () => props.timeContext?.find((item) => item.workCenterCode === center.value)?.timezone || '',
)
const suggested = computed(() => {
  if (selected.value?.task) return selected.value.task.startUtc
  const start = props.model.horizon.startUtc
  const calendar = props.model.calendars?.find(
    (entry) =>
      entry.resourceIds.includes(resourceId.value) ||
      (center.value && entry.workCenterIds.includes(center.value)),
  )
  const window = calendar?.shiftWindows
    .filter((entry) => Date.parse(entry.endUtc) > Date.parse(start))
    .sort((a, b) => Date.parse(a.startUtc) - Date.parse(b.startUtc))[0]
  return window && Date.parse(window.startUtc) > Date.parse(start) ? window.startUtc : start
})
const instant = computed(() => factoryTimeInstant(wall.value, zone.value, suggested.value))
watch([selected, resourceId, zone], () => {
  wall.value = factoryTimeInput(suggested.value, zone.value)
})
watch(
  () => props.model.meta.planId,
  () => {
    selectedId.value = ''
  },
)
function open(item: WorkingSchedulePendingOperation) {
  selectedId.value = item.id
  resourceId.value =
    resources.value.find((r) => r.value === item.task?.resourceId)?.value ||
    resources.value[0]?.value ||
    ''
}
function start(event: DragEvent, item: WorkingSchedulePendingOperation) {
  if (props.readOnly || placementReason(props.model, item) || !event.dataTransfer) {
    event.preventDefault()
    return
  }
  event.dataTransfer.setData(pendingDragType, item.id)
  event.dataTransfer.effectAllowed = 'move'
  emit('drag', item.id)
}
</script>

<template>
  <details open class="rounded-md border" data-testid="operation-pending-pool">
    <summary class="cursor-pointer px-3 py-2 text-sm font-semibold">
      工序待排池 · {{ items.length }} 道工序
    </summary>
    <ul class="grid max-h-32 overflow-y-auto border-t divide-y">
      <li
        v-for="item in items"
        :key="item.id"
        class="flex flex-wrap items-center gap-x-2 px-2 py-1 text-sm"
        :draggable="!readOnly && !placementReason(model, item)"
        @dragstart="start($event, item)"
        @dragend="emit('drag', '')"
      >
        <span
          v-if="!readOnly && !placementReason(model, item)"
          title="拖到可用资源泳道"
          class="cursor-grab select-none text-muted-foreground"
        >
          <GripVerticalIcon class="size-4" aria-hidden="true" />
        </span>
        <span class="font-medium">{{ item.orderId }} · {{ item.operationId }}</span>
        <span class="min-w-0 flex-1 text-xs text-muted-foreground">{{ item.message }}</span>
        <span v-if="placementReason(model, item)" class="text-xs text-muted-foreground">{{
          placementReason(model, item)
        }}</span>
        <template v-else-if="!readOnly">
          <NvButton
            v-if="item.canRestore && item.taskId"
            size="sm"
            variant="ghost"
            class="h-7"
            type="button"
            @click="emit('place', item.taskId)"
            >恢复</NvButton
          >
          <NvButton
            size="sm"
            variant="outline"
            class="h-7"
            type="button"
            :aria-label="`安排 ${item.orderId} · ${item.operationId}`"
            @click="open(item)"
            >指定排入</NvButton
          >
        </template>
      </li>
    </ul>
    <form
      v-if="selected && !readOnly"
      class="flex flex-wrap items-end gap-2 border-t bg-muted/30 p-2"
      @submit.prevent="
        instant && resourceId && emit('place', selected.id, { resourceId, startUtc: instant })
      "
    >
      <div class="min-w-32 text-sm font-medium">
        {{ selected.orderId }} · {{ selected.operationId }}
      </div>
      <div class="grid gap-1">
        <span class="text-xs text-muted-foreground">目标资源</span>
        <NvEntityPicker
          v-model="resourceId"
          :options="resources"
          title="选择目标资源"
          aria-label="目标资源"
          placeholder="选择资源"
          empty-text="没有合格资源"
        />
      </div>
      <div class="grid gap-1">
        <span class="text-xs text-muted-foreground">开始时间 · {{ zone || '工厂时区未就绪' }}</span>
        <NvDatePicker
          :model-value="wall"
          aria-label="排入开始时间"
          show-time
          :disabled="!zone"
          @update:model-value="wall = String($event)"
        />
      </div>
      <NvButton size="sm" type="submit" :disabled="!instant || !resourceId || !zone"
        >排入草稿</NvButton
      >
      <NvButton size="sm" type="button" variant="ghost" @click="selectedId = ''">取消</NvButton>
    </form>
  </details>
</template>
