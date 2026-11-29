<script setup lang="ts">
import {
  NvAlertDialog,
  NvButton,
  NvAlertDialogCancel,
  NvAlertDialogContent,
  NvAlertDialogDescription,
  NvAlertDialogFooter,
  NvAlertDialogHeader,
  NvAlertDialogTitle,
  NvAlertDialogTrigger,
} from '@nerv-iip/ui'

defineProps<{
  title: string
  action: string
  disabled?: boolean
  pending?: boolean
  error?: string
}>()
defineEmits<{ confirm: [close: () => void] }>()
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
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <NvAlertDialogFooter>
        <NvAlertDialogCancel :disabled="pending">取消</NvAlertDialogCancel>
        <NvButton
          type="button"
          variant="destructive"
          :disabled="disabled || pending"
          @click="$emit('confirm', () => (open = false))"
        >
          {{ action }}
        </NvButton>
      </NvAlertDialogFooter>
    </NvAlertDialogContent>
  </NvAlertDialog>
</template>
