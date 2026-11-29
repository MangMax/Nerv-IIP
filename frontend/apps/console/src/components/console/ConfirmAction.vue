<script setup lang="ts">
import {
  NvAlertDialog,
  NvAlertDialogAction,
  NvAlertDialogCancel,
  NvAlertDialogContent,
  NvAlertDialogDescription,
  NvAlertDialogFooter,
  NvAlertDialogHeader,
  NvAlertDialogTitle,
  NvAlertDialogTrigger,
} from '@nerv-iip/ui'

defineProps<{ title: string; action: string; disabled?: boolean }>()
defineEmits<{ confirm: [] }>()
const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <NvAlertDialog v-model:open="open">
    <NvAlertDialogTrigger as-child><slot /></NvAlertDialogTrigger>
    <NvAlertDialogContent>
      <NvAlertDialogHeader>
        <NvAlertDialogTitle>{{ title }}</NvAlertDialogTitle>
        <NvAlertDialogDescription><slot name="description" /></NvAlertDialogDescription>
      </NvAlertDialogHeader>
      <NvAlertDialogFooter>
        <NvAlertDialogCancel>取消</NvAlertDialogCancel>
        <NvAlertDialogAction
          type="button"
          variant="destructive"
          :disabled="disabled"
          @click="$emit('confirm')"
        >
          {{ action }}
        </NvAlertDialogAction>
      </NvAlertDialogFooter>
    </NvAlertDialogContent>
  </NvAlertDialog>
</template>
