<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import type { FileUploadRow } from './types'
import { useObjectUrl } from '@vueuse/core'
import { computed } from 'vue'
import { getFileFamily } from '../../../lib/file'
import { cn } from '../../../lib/utils'
import { rowKind } from './useFileUpload'

const props = defineProps<{
  row: FileUploadRow
  class?: HTMLAttributes['class']
}>()

const kind = computed(() => rowKind(props.row))
const isImage = computed(() => getFileFamily(props.row.fileName, props.row.contentType) === 'image')

const previewUrl = useObjectUrl(() =>
  isImage.value &&
  typeof URL.createObjectURL === 'function' &&
  typeof URL.revokeObjectURL === 'function'
    ? props.row.file
    : undefined,
)
</script>

<template>
  <div
    data-slot="file-upload-preview"
    :data-image="previewUrl ? 'true' : 'false'"
    :class="
      cn(
        'bg-muted text-muted-foreground flex shrink-0 items-center justify-center overflow-hidden rounded-md',
        props.class,
      )
    "
  >
    <img
      v-if="previewUrl"
      data-slot="file-upload-thumbnail"
      :src="previewUrl"
      :alt="row.fileName"
      class="size-full object-cover"
      draggable="false"
    />
    <component :is="kind.icon" v-else class="size-4" aria-hidden="true" />
  </div>
</template>
