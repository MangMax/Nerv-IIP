<script setup lang="ts">
import type { BusinessConsoleQualityNcrDetailResponse } from '@nerv-iip/api-client'
import { NvMobileTag } from '@nerv-iip/ui-mobile'
import { computed } from 'vue'

const props = defineProps<{
  ncr: BusinessConsoleQualityNcrDetailResponse
}>()

const statusLabel = computed(() => {
  switch (props.ncr.status) {
    case 'open':
      return '待处置'
    case 'disposition-submitted':
      return '处置待审'
    case 'closed':
      return '已关闭'
    default:
      return props.ncr.status ?? ''
  }
})
</script>

<template>
  <section class="space-y-2 rounded-lg border border-border bg-card p-4" data-testid="ncr-detail">
    <div class="flex items-start justify-between gap-2">
      <p class="min-w-0 break-all text-base font-semibold text-foreground">{{ ncr.code }}</p>
      <NvMobileTag class="shrink-0" :variant="ncr.status === 'closed' ? 'default' : 'warning'">
        {{ statusLabel }}
      </NvMobileTag>
    </div>
  </section>
</template>
