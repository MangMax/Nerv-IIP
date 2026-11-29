<script setup lang="ts">
import { Button } from '@nerv-iip/ui'
import { computed } from 'vue'
import { firstConsolePage } from '@/router/access'
import { useAuthStore } from '@/stores/auth'
import DefaultLayout from '@/layouts/DefaultLayout.vue'

const auth = useAuthStore()
const firstPage = computed(() => firstConsolePage(auth.principal?.permissionCodes))

definePage({
  meta: {
    requiresAuth: true,
  },
})
</script>

<template>
  <DefaultLayout>
    <section class="max-w-xl">
      <h1 class="mb-2 text-2xl font-semibold">页面不存在</h1>
      <Button as-child variant="outline"
        ><RouterLink :to="firstPage">前往可用页面</RouterLink></Button
      >
    </section>
  </DefaultLayout>
</template>
