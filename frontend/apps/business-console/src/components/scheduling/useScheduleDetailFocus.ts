import { nextTick, shallowRef } from 'vue'

// 详情在窄屏排在图面下方。只在用户激活工序时移动焦点，搜索输入、拖动和数据刷新保留原位。
export function useScheduleDetailFocus() {
  const canvasRegion = shallowRef<HTMLElement>()
  const detailRegion = shallowRef<HTMLElement>()
  let conflictTriggerId: string | undefined

  async function focusDetailOnNarrowScreen() {
    await nextTick()
    if (detailRegion.value && window.innerWidth < 1280) detailRegion.value.focus()
  }

  function onCanvasClick(event: MouseEvent) {
    const trigger = event
      .composedPath()
      .find(
        (node): node is HTMLButtonElement =>
          node instanceof HTMLButtonElement && Boolean(node.closest('[data-task-id]')),
      )
    if (trigger) {
      conflictTriggerId = trigger.dataset.conflictTask
      void focusDetailOnNarrowScreen()
    }
  }

  async function returnToCanvas(taskId: string) {
    await nextTick()
    const selector = `[data-task-id="${CSS.escape(taskId)}"]`
    const bar = canvasRegion.value?.querySelector<HTMLElement>(selector)
    const button =
      bar instanceof HTMLButtonElement
        ? bar
        : bar?.querySelector<HTMLElement>(
            conflictTriggerId === taskId ? '[data-conflict-task]' : 'button[aria-pressed]',
          )
    conflictTriggerId = undefined
    const target = button ?? canvasRegion.value
    target?.focus()
  }

  return { canvasRegion, detailRegion, onCanvasClick, focusDetailOnNarrowScreen, returnToCanvas }
}
