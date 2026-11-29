<script setup lang="ts">
const model = defineModel<string>()
</script>

<template>
  <textarea
    v-model="model"
    data-slot="nv-textarea"
    class="min-h-20 w-full rounded-md border border-input bg-card px-3 py-2 text-sm outline-none placeholder:text-muted-foreground hover:border-foreground/20 focus-visible:border-brand focus-visible:ring-[3px] focus-visible:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
  />
</template>
