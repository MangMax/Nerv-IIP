<script setup lang="ts">
import type { TimelineItem } from '@nerv-iip/ui'
import { NvTimeline } from '@nerv-iip/ui'

defineProps<{
  timelineItems: TimelineItem[]
}>()
</script>

<template>
  <section
    class="grid gap-3 rounded-lg border bg-card p-4"
    aria-labelledby="telemetry-events-title"
  >
    <div>
      <h2 id="telemetry-events-title" class="text-base font-semibold text-foreground">
        事件上下文
      </h2>
    </div>
    <NvTimeline v-if="timelineItems.length" :items="timelineItems" />
    <p v-else class="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
      当前窗口内没有状态或报警事件。
    </p>
  </section>
</template>
