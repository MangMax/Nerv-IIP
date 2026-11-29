<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Columns2Icon, ListFilterPlusIcon, XIcon } from '@lucide/vue'
import { factoryTimeInput, type ScheduleModel, type ScheduleTask } from '@nerv-iip/scheduling'
import {
  NvButton,
  NvEntityPicker,
  NvInput,
  NvSelect,
  NvSelectContent,
  NvSelectItem,
  NvSelectTrigger,
  NvSelectValue,
} from '@nerv-iip/ui'
import {
  previewTimelineEdit,
  type TimelineEdit,
  type TimelineEditResult,
} from '@/composables/scheduling/scheduleTimelineEdit'
const props = defineProps<{ model: ScheduleModel; focusedId: string }>()
const emit = defineEmits<{ apply: [edit: TimelineEdit] }>()
const editorRegion = ref<HTMLElement>()
const expanded = ref(false)
const ids = defineModel<string[]>('selection', { required: true })
const selectedIds = computed(() => new Set(ids.value))
const action = ref('later')
const minutes = ref(30)
const after = ref(30)
const pause = ref(15)
const segment = ref('0')
const announcement = ref('')
const operations = computed(() =>
  props.model.tasks.filter((task) => task.type === 'operation' && !task.blockKind && !task.locked),
)
const options = computed(() =>
  operations.value.map((task) => ({
    value: task.id,
    label: task.orderId + ' · ' + task.text,
    hint: task.resourceId,
  })),
)
const selected = computed(() => operations.value.filter((task) => selectedIds.value.has(task.id)))
const single = computed(() => (selected.value.length === 1 ? selected.value[0] : undefined))
const segmentMode = computed(() => action.value === 'split' || action.value === 'merge')
const command = computed<TimelineEdit | undefined>(() => {
  if (segmentMode.value) {
    if (!single.value) return
    if (action.value === 'split')
      return {
        kind: 'split',
        taskId: single.value.id,
        segment: Number(segment.value),
        afterMinutes: Number(after.value),
        pauseMinutes: Number(pause.value),
      }
    return { kind: 'merge', taskId: single.value.id, segment: Number(segment.value) }
  }
  return {
    kind: 'shift',
    taskIds: selected.value.map((task) => task.id),
    minutes: Number(minutes.value) * (['earlier', 'pushEarlier'].includes(action.value) ? -1 : 1),
    ripple: action.value.startsWith('push'),
  }
})
const preview = computed<TimelineEditResult | undefined>(() => {
  if (announcement.value || !expanded.value || !selected.value.length) return
  if (!command.value) return { error: '分段调整每次选择一道工序。' }
  if (!segmentMode.value && Number(minutes.value) < 1) return { error: '请输入正整数分钟。' }
  return previewTimelineEdit(props.model, command.value)
})
const previewPage = ref(0)
const pageSize = 8
const previewRows = computed(() =>
  Array.from(preview.value?.changes?.values() ?? []).slice(
    previewPage.value * pageSize,
    (previewPage.value + 1) * pageSize,
  ),
)
function showTime(value: string, task: ScheduleTask) {
  const local = task.timezone && factoryTimeInput(value, task.timezone)
  return local ? local.replace('T', ' ') : value
}
watch([action, ids, minutes, after, pause, segment], () => {
  previewPage.value = 0
  announcement.value = ''
})
function add(id: string) {
  if (!ids.value.includes(id)) ids.value = [...ids.value, id]
}
function open(id?: string) {
  expanded.value = true
  if (id && operations.value.some((task) => task.id === id)) add(id)
  void nextTick(() => {
    editorRegion.value?.scrollIntoView?.({ block: 'nearest' })
    editorRegion.value?.focus({ preventScroll: true })
  })
}
function apply() {
  if (!command.value || !preview.value?.changes) return
  const count = preview.value.changes.size
  emit('apply', command.value)
  announcement.value = '已调整 ' + count + ' 道工序，可在草案操作中撤销。'
}
watch([action, () => single.value?.id], () => {
  segment.value = '0'
})
watch(
  () => props.model.meta.planId,
  () => {
    ids.value = []
    expanded.value = false
    announcement.value = ''
  },
)
defineExpose({ open })
</script>
<template>
  <section class="text-sm" aria-label="工序调整">
    <NvButton
      variant="outline"
      size="sm"
      :aria-expanded="expanded"
      @click="expanded ? (expanded = false) : open(selected.length ? undefined : focusedId)"
    >
      <ListFilterPlusIcon aria-hidden="true" />调整工序<span v-if="selected.length">
        · {{ selected.length }}</span
      >
    </NvButton>
    <div
      v-if="expanded"
      ref="editorRegion"
      tabindex="-1"
      class="mt-2 grid gap-2 border-s-2 border-primary ps-3"
    >
      <div class="flex flex-wrap items-end gap-2">
        <label class="grid gap-1 text-xs"
          >选入工序
          <NvEntityPicker
            class="w-56"
            :show-code="false"
            :options="options.filter((option) => !selectedIds.has(option.value))"
            title="选入调整工序"
            placeholder="按工单或工序查找"
            @update:model-value="add"
          />
        </label>
        <label class="grid gap-1 text-xs"
          >操作
          <NvSelect v-model="action"
            ><NvSelectTrigger aria-label="调整操作"><NvSelectValue /></NvSelectTrigger
            ><NvSelectContent>
              <NvSelectItem value="earlier">前移所选工序</NvSelectItem
              ><NvSelectItem value="later">后移所选工序</NvSelectItem>
              <NvSelectItem value="pushEarlier">联动前推</NvSelectItem
              ><NvSelectItem value="pushLater">联动后推</NvSelectItem>
              <NvSelectItem value="split">拆分生产段</NvSelectItem
              ><NvSelectItem value="merge">合并相邻段</NvSelectItem>
            </NvSelectContent></NvSelect
          >
        </label>
        <label v-if="!segmentMode" class="grid gap-1 text-xs"
          >移动分钟<NvInput v-model="minutes" type="number" min="1" class="w-24"
        /></label>
        <template v-else>
          <label class="grid gap-1 text-xs"
            >起始生产段
            <NvSelect v-model="segment"
              ><NvSelectTrigger aria-label="起始生产段"
                ><NvSelectValue placeholder="选择生产段" /></NvSelectTrigger
              ><NvSelectContent>
                <NvSelectItem
                  v-for="(item, i) in single?.segments ?? (single ? [single] : [])"
                  :key="item.startUtc"
                  :value="String(i)"
                  >第 {{ i + 1 }} 段</NvSelectItem
                >
              </NvSelectContent></NvSelect
            >
          </label>
          <template v-if="action === 'split'">
            <label class="grid gap-1 text-xs"
              >生产多少分钟后拆分<NvInput v-model="after" type="number" min="1" class="w-28"
            /></label>
            <label class="grid gap-1 text-xs"
              >间隔分钟<NvInput v-model="pause" type="number" min="1" class="w-24"
            /></label>
          </template>
        </template>
        <NvButton size="sm" :disabled="!preview?.changes" @click="apply">应用调整</NvButton>
      </div>
      <div v-if="selected.length" class="flex flex-wrap gap-1">
        <NvButton
          v-for="task in selected.slice(0, 12)"
          :key="task.id"
          size="sm"
          variant="secondary"
          :aria-label="'移出调整范围 ' + task.orderId + ' ' + task.text"
          @click="ids = ids.filter((id) => id !== task.id)"
        >
          {{ task.orderId }} · {{ task.text }} <XIcon aria-hidden="true" />
        </NvButton>
        <span v-if="selected.length > 12" class="self-center text-xs text-muted-foreground"
          >另 {{ selected.length - 12 }} 道</span
        >
        <NvButton v-if="selected.length > 1" size="sm" variant="ghost" @click="ids = []"
          >清空选择</NvButton
        >
      </div>
      <p v-if="action.startsWith('push')" class="text-xs text-muted-foreground">
        先利用空闲时间，再顺延或提前有依赖关系的工序和单容量资源上的相邻工序。
      </p>
      <p v-if="action === 'merge'" class="text-xs text-muted-foreground">
        取消两段间隔，保留生产时长，后续生产段同步提前。
      </p>
      <p v-if="preview?.error" role="status" class="text-xs text-warning">{{ preview.error }}</p>
      <details v-else-if="preview?.changes" class="text-xs">
        <summary class="w-fit cursor-pointer text-muted-foreground">
          <Columns2Icon class="me-1 inline size-3" aria-hidden="true" />将调整
          {{ preview.changes.size }} 道工序 · 查看结果
        </summary>
        <div class="mt-1 overflow-x-auto">
          <table class="w-full text-start">
            <thead>
              <tr class="border-b text-muted-foreground">
                <th scope="col" class="px-2 py-1 text-start">工单 / 工序</th>
                <th scope="col" class="px-2 py-1 text-start">调整后开始</th>
                <th scope="col" class="px-2 py-1 text-start">调整后结束</th>
                <th scope="col" class="px-2 py-1 text-start">时区</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="task in previewRows" :key="task.id" class="border-b">
                <td class="px-2 py-1">{{ task.orderId }} · {{ task.text }}</td>
                <td class="px-2 py-1">{{ showTime(task.startUtc, task) }}</td>
                <td class="px-2 py-1">{{ showTime(task.endUtc, task) }}</td>
                <td class="px-2 py-1">{{ task.timezone || '原始时刻' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="preview.changes.size > pageSize" class="mt-1 flex items-center gap-2">
          <NvButton size="sm" variant="ghost" :disabled="previewPage === 0" @click="previewPage--"
            >上一页</NvButton
          >
          <span>{{ previewPage + 1 }} / {{ Math.ceil(preview.changes.size / pageSize) }}</span>
          <NvButton
            size="sm"
            variant="ghost"
            :disabled="(previewPage + 1) * pageSize >= preview.changes.size"
            @click="previewPage++"
            >下一页</NvButton
          >
        </div>
      </details>
    </div>
    <div v-if="announcement" class="flex items-center gap-1">
      <span role="status" class="text-xs text-muted-foreground">{{ announcement }}</span
      ><NvButton v-if="expanded" size="sm" variant="ghost" @click="announcement = ''"
        >继续调整</NvButton
      >
    </div>
  </section>
</template>
