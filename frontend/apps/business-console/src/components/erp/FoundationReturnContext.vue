<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { queryText } from './costRecovery'
const route = useRoute()
const returnUrl = computed(() => {
  const query = new URLSearchParams()
  for (const field of ['siteCode', 'lineCode', 'workCenterCode', 'skuId', 'productionVersionId']) {
    const value = queryText(route.query, `foundation${field[0]!.toUpperCase()}${field.slice(1)}`)
    if (value) query.set(field, value)
  }
  return `/mes/foundation?${query}`
})
</script>
<template>
  <RouterLink
    v-if="route.query.fromFoundation === '1'"
    :to="returnUrl"
    class="inline-flex min-h-9 items-center text-sm text-brand hover:underline"
  >
    返回原准备检查
  </RouterLink>
</template>
