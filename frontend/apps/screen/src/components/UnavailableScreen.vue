<script setup lang="ts">
import InspectionDetail from './InspectionDetail.vue'
import ScreenLayout from '@/layouts/ScreenLayout.vue'
import HallMetric from '@/components/launcher/HallMetric.vue'
import { canReadRealScreen, type ScreenDef } from '@/data/screens'
import { useBackLink } from '@/composables/useBackLink'
import { useRealAuthStore } from '@/stores/realAuth'
import { computed } from 'vue'

defineProps<{ screen: ScreenDef }>()
const back = useBackLink(() => ({ to: '/', label: '返回大屏门厅' }))
const auth = useRealAuthStore()
const session = computed(() => ({
  organizationId: auth.principal?.organizationId ?? '',
  environmentId: auth.principal?.environmentId ?? '',
}))
</script>

<template>
  <ScreenLayout :title="screen.title" :line="session.organizationId" screen="">
    <section v-if="screen.key === 'quality'" class="quality-board">
      <div class="quality-board__queues">
        <HallMetric detail metric="ncr" label="NCR 未处置 / 处置中（单）" :session="session" />
        <InspectionDetail :session="session" />
      </div>
      <footer>
        <p>每种状态最多展示 5 条。批次合格率与缺陷分布未接入</p>
        <RouterLink :to="back.to">‹ {{ back.label }}</RouterLink>
      </footer>
    </section>
    <section v-else class="missing">
      <h2>当前范围暂无指标来源</h2>
      <nav aria-label="可用大屏">
        <RouterLink v-if="canReadRealScreen('andon', auth.principal?.permissionCodes)" to="/andon">
          进入真实安灯队列
        </RouterLink>
        <RouterLink :to="back.to">‹ {{ back.label }}</RouterLink>
      </nav>
    </section>
  </ScreenLayout>
</template>

<style scoped>
.quality-board,
.missing {
  height: 100%;
  color: var(--nv-scr-text);
}
.quality-board {
  display: flex;
  flex-direction: column;
  padding: 32px 48px;
  gap: 20px;
}
.quality-board__queues {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  flex: 1;
  min-height: 0;
}
.quality-board__queues > * {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 14px;
  min-width: 0;
  overflow: auto;
  overflow-wrap: anywhere;
  padding-inline-end: 32px;
  font-size: 28px;
}
.quality-board__queues > :last-child {
  border-inline-start: 1px solid var(--nv-scr-line-2);
  padding-inline-start: 40px;
}
.quality-board__queues :deep(strong) {
  font-size: 64px;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.quality-board footer,
.missing nav {
  display: flex;
  align-items: baseline;
  gap: 32px;
  font-size: 22px;
}
.quality-board footer {
  border-top: 1px solid var(--nv-scr-line-2);
  justify-content: space-between;
  padding-top: 16px;
  color: var(--nv-scr-muted);
}
.missing {
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 28px;
}
.missing h2 {
  font-size: 42px;
}
a {
  color: var(--nv-scr-cyan);
}
</style>
