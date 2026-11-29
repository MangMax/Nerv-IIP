<script setup lang="ts">
import { ClipboardList, House, ScanLine, UserRound } from '@lucide/vue'
import { NvTabBar, type TabItem } from '@nerv-iip/ui-mobile'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()

const items: TabItem[] = [
  { value: '/', label: '工作台', icon: House },
  { value: '/tasks', label: '任务', icon: ClipboardList },
  { value: '/scan', label: '扫码', icon: ScanLine },
  { value: '/me', label: '我的', icon: UserRound },
]

const activeEntrance = computed(() => {
  const exact = items.find((item) => item.value === route.path)
  return exact?.value ?? '/'
})

function navigate(value: string) {
  if (value === route.path) return
  router.push(value).catch(() => undefined)
}
</script>

<template>
  <footer class="pb-safe px-safe fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card">
    <NvTabBar
      aria-label="现场作业导航"
      class="pda-tabs"
      :model-value="activeEntrance"
      :items="items"
      @update:model-value="navigate"
    />
  </footer>
</template>

<style scoped>
.pda-tabs :deep(button[aria-current='page']) {
  font-weight: 650;
}
.pda-tabs :deep(button[aria-current='page']::after) {
  position: absolute;
  inset-block-start: 0;
  width: 1.5rem;
  height: 0.1875rem;
  border-radius: 0 0 2px 2px;
  background: currentColor;
  content: '';
}
</style>
