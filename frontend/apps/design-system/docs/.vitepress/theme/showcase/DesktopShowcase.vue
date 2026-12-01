<script setup lang="ts">
import type { CommandGroup, CommandItem } from '@nerv-iip/ui'
import { NvButton, NvCommand, nvMessage, NvNotifierHost, NvTooltipProvider } from '@nerv-iip/ui'
import { ActivityIcon, GaugeIcon, LayersIcon, PlusIcon, RocketIcon, SearchIcon } from '@lucide/vue'
import { ref } from 'vue'
import DesktopFoundationsShowcase from './DesktopFoundationsShowcase.vue'
import DesktopComponentsShowcase from './DesktopComponentsShowcase.vue'
import DesktopChartsShowcase from './DesktopChartsShowcase.vue'
import DesktopDetailShowcase from './DesktopDetailShowcase.vue'
import DesktopMotionShowcase from './DesktopMotionShowcase.vue'

// ---- ⌘K command palette ----
const cmdOpen = ref(false)
const cmdGroups: CommandGroup[] = [
  {
    label: '导航',
    items: [
      { id: 'instances', label: '实例总览', hint: 'G I', icon: LayersIcon },
      { id: 'orders', label: '工单工作台', hint: 'G O', icon: GaugeIcon },
      { id: 'iam', label: '用户与权限', icon: ActivityIcon, keywords: 'user role permission' },
    ],
  },
  {
    label: '快捷操作',
    items: [
      {
        id: 'new-wo',
        label: '新建工单',
        hint: '⌘N',
        icon: PlusIcon,
        keywords: 'create work order',
      },
      { id: 'dispatch', label: '派发到产线', icon: RocketIcon, keywords: 'dispatch line' },
      { id: 'search-material', label: '搜索物料编码', icon: SearchIcon, keywords: 'material' },
    ],
  },
]
function onCommandSelect(item: CommandItem) {
  nvMessage.success(`执行：${item.label}`)
}
</script>

<template>
  <NvTooltipProvider :delay-duration="200">
    <div class="ds min-h-screen bg-background text-foreground">
      <header class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 pt-8">
        <h1 class="text-2xl font-semibold">桌面组件示例</h1>
        <nav class="flex flex-wrap gap-2" aria-label="示例导航">
          <NvButton as="a" href="#components" variant="outline">组件</NvButton>
          <NvButton as="a" href="#foundations" variant="outline">设计基础</NvButton>
        </nav>
      </header>

      <main class="mx-auto max-w-6xl space-y-12 px-6 py-8">
        <!-- ============ 基础 ============ -->
        <DesktopFoundationsShowcase />
        <DesktopComponentsShowcase @open-command="cmdOpen = true" />
        <DesktopChartsShowcase />
        <DesktopDetailShowcase />
        <DesktopMotionShowcase />
      </main>

      <NvCommand v-model:open="cmdOpen" :groups="cmdGroups" @select="onCommandSelect" />
      <NvNotifierHost />
    </div>
  </NvTooltipProvider>
</template>
