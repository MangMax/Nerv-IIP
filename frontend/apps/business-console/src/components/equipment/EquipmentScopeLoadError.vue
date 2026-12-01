<script setup lang="ts">
import { NvButton } from '@nerv-iip/ui'

defineEmits<{ retry: [] }>()
</script>

<template>
  <div
    role="alert"
    class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 p-4 text-sm"
  >
    <span>设备范围读取失败。</span>
    <NvButton size="sm" variant="outline" @click="$emit('retry')">重试设备范围</NvButton>
  </div>
</template>
