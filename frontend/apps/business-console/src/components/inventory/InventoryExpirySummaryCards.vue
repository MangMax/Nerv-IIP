<script setup lang="ts">
import type { InventoryExpirySummary } from '@/utils/inventoryExpiryPresentation'

defineProps<{ summary: InventoryExpirySummary }>()
</script>

<template>
  <dl
    v-if="typeof summary.alertCount === 'number' && summary.alertCount > 0"
    aria-label="库存效期预警"
    class="flex flex-wrap gap-x-6 gap-y-1 text-sm"
  >
    <div class="flex items-baseline gap-2">
      <dt class="text-muted-foreground">已过期</dt>
      <dd
        class="font-medium tabular-nums"
        :class="{ 'text-destructive': Number(summary.expiredCount) > 0 }"
      >
        {{ summary.expiredCount }} 条
      </dd>
    </div>
    <div class="flex items-baseline gap-2">
      <dt class="text-muted-foreground">30 天内到期</dt>
      <dd class="font-medium tabular-nums">{{ summary.nearCount }} 条</dd>
    </div>
    <div class="flex items-baseline gap-2">
      <dt class="text-muted-foreground">涉及物料</dt>
      <dd class="font-medium tabular-nums">{{ summary.skuCount }} 种</dd>
    </div>
  </dl>
</template>
