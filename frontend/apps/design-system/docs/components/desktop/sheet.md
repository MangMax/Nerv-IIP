---
title: NvSheet 抽屉
---

<script setup>
import {
  NvSelect, NvSelectContent, NvSelectItem, NvSelectTrigger, NvSelectValue,
  NvSheet,
  NvSheetTrigger,
  NvSheetContent,
  NvSheetHeader,
  NvSheetTitle,
  NvSheetDescription,
  NvSheetFooter,
  NvSheetClose,
  NvButton,
} from '@nerv-iip/ui'
import { SlidersHorizontalIcon } from '@lucide/vue'
import { ref, watch } from 'vue'

const sheetOpen = ref(false)
const line = ref('全部产线')
const appliedLine = ref('全部产线')
watch(sheetOpen, open => { if (open) line.value = appliedLine.value })
function applyLine() {
  appliedLine.value = line.value
  sheetOpen.value = false
}
</script>

# NvSheet 抽屉

从屏幕边缘滑入的侧边面板，承载详情查看、高级筛选等不打断主流程的次级操作。`NvSheet` 默认从右侧滑入，由头部、标题、说明与底部操作区组合内容。

抽屉内容滚动时，关闭按钮固定在面板可视区右上角，显示在粘性标题栏上方。

## 基础用法

通过 `NvSheetTrigger` 触发，`v-model:open` 双向绑定开关状态。`NvSheetContent` 的 `side` 控制滑入方向，默认 `right`。

<Demo>
  <NvSheet v-model:open="sheetOpen">
    <NvSheetTrigger as-child>
      <NvButton variant="outline">
        <template #leading><SlidersHorizontalIcon aria-hidden="true" /></template>
        筛选
      </NvButton>
    </NvSheetTrigger>
    <NvSheetContent side="right">
      <NvSheetHeader>
        <NvSheetTitle>高级筛选</NvSheetTitle>
        <NvSheetDescription>
          选择产线后点「应用」。
        </NvSheetDescription>
      </NvSheetHeader>
      <div class="flex flex-col gap-2 px-4">
        <label for="sheet-line-filter">产线</label>
        <NvSelect v-model="line">
          <NvSelectTrigger id="sheet-line-filter"><NvSelectValue /></NvSelectTrigger>
          <NvSelectContent>
            <NvSelectItem v-for="option in ['全部产线', 'A 线', 'B 线', 'C 线']" :key="option" :value="option">{{ option }}</NvSelectItem>
          </NvSelectContent>
        </NvSelect>
      </div>
      <NvSheetFooter>
        <NvSheetClose as-child>
          <NvButton variant="ghost">取消</NvButton>
        </NvSheetClose>
        <NvButton variant="brand" @click="applyLine">应用</NvButton>
      </NvSheetFooter>
    </NvSheetContent>
  </NvSheet>
  <span role="status">当前产线：{{ appliedLine }}</span>
</Demo>

```vue
<script setup>
import {
  NvSheet,
  NvSheetTrigger,
  NvSheetContent,
  NvSheetHeader,
  NvSheetTitle,
  NvSheetDescription,
  NvSheetFooter,
  NvSheetClose,
  NvButton,
} from '@nerv-iip/ui'
import { ref } from 'vue'
const sheetOpen = ref(false)
</script>

<template>
  <NvSheet v-model:open="sheetOpen">
    <NvSheetTrigger as-child>
      <NvButton variant="outline">筛选</NvButton>
    </NvSheetTrigger>
    <NvSheetContent side="right">
      <NvSheetHeader>
        <NvSheetTitle>高级筛选</NvSheetTitle>
        <NvSheetDescription>选择产线后点「应用」。</NvSheetDescription>
      </NvSheetHeader>
      <div class="flex flex-col gap-4 px-4">
        <!-- 表单字段 -->
      </div>
      <NvSheetFooter>
        <NvSheetClose as-child><NvButton variant="ghost">取消</NvButton></NvSheetClose>
        <NvButton variant="brand" @click="sheetOpen = false">应用</NvButton>
      </NvSheetFooter>
    </NvSheetContent>
  </NvSheet>
</template>
```

## 组成

| 组件                                                    | 说明                                          |
| ------------------------------------------------------- | --------------------------------------------- |
| `NvSheet`                                               | 根容器，支持 `v-model:open`                   |
| `NvSheetTrigger`                                        | 触发器，配合 `as-child` 包裹自定义按钮        |
| `NvSheetContent`                                        | 抽屉面板（模糊遮罩 + 边缘滑入，内置关闭按钮） |
| `NvSheetHeader` / `NvSheetTitle` / `NvSheetDescription` | 头部、标题与描述                              |
| `NvSheetFooter`                                         | 底部操作区                                    |
| `NvSheetClose`                                          | 关闭触发器                                    |

## 属性

| 属性                | 所属                              | 说明                                                              | 类型                                     | 默认      |
| ------------------- | --------------------------------- | ----------------------------------------------------------------- | ---------------------------------------- | --------- |
| `open`              | `NvSheet`                         | 受控开关状态（`v-model:open`）                                    | `boolean`                                | `false`   |
| `side`              | `NvSheetContent`                  | 滑入方向：`top` 顶部 / `right` 右侧 / `bottom` 底部 / `left` 左侧 | `'top' \| 'right' \| 'bottom' \| 'left'` | `'right'` |
| `show-close-button` | `NvSheetContent`                  | 是否显示右上角内置关闭按钮                                        | `boolean`                                | `true`    |
| `as-child`          | `NvSheetTrigger` / `NvSheetClose` | 将渲染合并到子元素                                                | `boolean`                                | `false`   |
