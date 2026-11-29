import type { ScheduleAssignmentContract } from '@nerv-iip/api-client'
import { computed, ref, type Ref } from 'vue'
import type { TaskDragPayload } from '../engine/engine'
import { toLockedAssignments } from '../model/aps-mapper'
import { cloneModel } from '../model/clone'
import { assignedResource } from '../model/assigned-resource'
import type { ScheduleModel } from '../model/types'

export interface SchedulingEditsDeps {
  /** 锁定分配 → 围绕锁定项重算 → 新模型。业务层注入(对接后端 preview)。 */
  preview: (locked: ScheduleAssignmentContract[]) => Promise<ScheduleModel>
  /** 提交发布当前计划。 */
  release: (planId: string) => Promise<void>
}

/** 锁定—重预览编辑闭环 + 前端撤销/重做栈。贴合后端确定性重排能力,不做前端假持久化。 */
export function useSchedulingEdits(model: Ref<ScheduleModel>, deps: SchedulingEditsDeps) {
  const history = ref<ScheduleModel[]>([cloneModel(model.value)])
  const pointer = ref(0)
  const busy = ref(false)
  const error = ref<unknown>()
  let revision = 0

  const dirty = computed(() => pointer.value > 0)
  const canUndo = computed(() => pointer.value > 0)
  const canRedo = computed(() => pointer.value < history.value.length - 1)

  function commitSnapshot() {
    history.value = history.value.slice(0, pointer.value + 1)
    history.value.push(cloneModel(model.value))
    pointer.value = history.value.length - 1
  }

  function resetBaseline() {
    history.value = [cloneModel(model.value)]
    pointer.value = 0
  }

  /** 拖动落点:乐观更新本地模型(仅改位置/资源,不改锁定状态)。
   *  锁定是用户显式动作(详情面板);拖拽不应自动上锁,否则"拖一次即锁死、无法再拖"。
   *  如需让该落点在重排中保留,由用户手动锁定后再重预览。 */
  function onTaskDragEnd(p: TaskDragPayload) {
    const task = model.value.tasks.find((entry) => entry.id === p.taskId)
    if (!task || task.locked || task.blockKind || task.type !== 'operation') return
    const shift = Date.parse(p.startUtc) - Date.parse(task.startUtc)
    let segments = task.segments
    if (segments?.length === 1) segments = [{ startUtc: p.startUtc, endUtc: p.endUtc }]
    if (segments && segments.length > 1) {
      if (p.kind === 'resize' || Date.parse(p.endUtc) - Date.parse(task.endUtc) !== shift) return
      segments = segments.map((segment) => ({
        startUtc: new Date(Date.parse(segment.startUtc) + shift).toISOString(),
        endUtc: new Date(Date.parse(segment.endUtc) + shift).toISOString(),
      }))
    }
    const updated = {
      ...task,
      ...(p.kind === 'reassign' && p.resourceId
        ? assignedResource(model.value, task, p.resourceId, p.destinationLane)
        : {}),
      resourceId: p.resourceId ?? task.resourceId,
      startUtc: p.startUtc,
      endUtc: p.endUtc,
      segments,
    }
    const tasks = model.value.tasks.map((entry) => (entry === task ? updated : entry))
    model.value = { ...model.value, tasks }
    commitSnapshot()
  }

  function setLocked(taskId: string, locked: boolean) {
    const tasks = model.value.tasks.map((t) => (t.id === taskId ? { ...t, locked } : t))
    model.value = { ...model.value, tasks }
    commitSnapshot()
  }

  function undo() {
    if (!canUndo.value) return
    pointer.value -= 1
    model.value = cloneModel(history.value[pointer.value])
  }

  function redo() {
    if (!canRedo.value) return
    pointer.value += 1
    model.value = cloneModel(history.value[pointer.value])
  }

  /** 携带锁定分配重预览,用后端返回的新计划替换并以其为新基线。 */
  async function repreview() {
    const activeRevision = ++revision
    busy.value = true
    error.value = undefined
    try {
      const next = await deps.preview(toLockedAssignments(model.value))
      if (activeRevision !== revision) return false
      model.value = next
      resetBaseline()
      return true
    } catch (e) {
      if (activeRevision !== revision) return false
      error.value = e
      throw e
    } finally {
      if (activeRevision === revision) busy.value = false
    }
  }

  async function release() {
    const activeRevision = ++revision
    busy.value = true
    error.value = undefined
    try {
      await deps.release(model.value.meta.planId)
      if (activeRevision !== revision) return false
      resetBaseline()
      return true
    } catch (e) {
      if (activeRevision !== revision) return false
      error.value = e
      throw e
    } finally {
      if (activeRevision === revision) busy.value = false
    }
  }

  return {
    replaceModel(next: ScheduleModel) {
      revision++
      busy.value = false
      error.value = undefined
      model.value = cloneModel(next)
      resetBaseline()
    },
    dirty,
    canUndo,
    canRedo,
    busy,
    error,
    onTaskDragEnd,
    setLocked,
    undo,
    redo,
    repreview,
    release,
  }
}
