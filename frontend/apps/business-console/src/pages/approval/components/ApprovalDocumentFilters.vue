<script setup lang="ts">
import {
  NvInput,
  NvSelect,
  NvSelectContent,
  NvSelectItem,
  NvSelectTrigger,
  NvSelectValue,
} from '@nerv-iip/ui'
import { APPROVAL_FILTER_DOCUMENT_TYPES, APPROVAL_FILTER_STATES } from '@/data/approvalReference'

const props = defineProps<{ mode?: keyof typeof APPROVAL_FILTER_STATES }>()
const state = defineModel<string>('state')
const documentId = defineModel<string>('documentId')
const documentType = defineModel<string>('documentType')
</script>

<template>
  <NvInput
    v-if="!props.mode || props.mode === 'decision' || props.mode === 'chain'"
    v-model="documentId"
    class="w-48"
    aria-label="单据号"
    placeholder="单据号"
  />
  <NvSelect
    :model-value="documentType || 'all'"
    @update:model-value="documentType = $event === 'all' ? undefined : String($event)"
  >
    <NvSelectTrigger class="w-40" aria-label="单据类型"><NvSelectValue /></NvSelectTrigger>
    <NvSelectContent>
      <NvSelectItem value="all">全部单据类型</NvSelectItem>
      <NvSelectItem
        v-for="item in APPROVAL_FILTER_DOCUMENT_TYPES"
        :key="item.value"
        :value="item.value"
        >{{ item.label }}</NvSelectItem
      >
    </NvSelectContent>
  </NvSelect>
  <NvSelect
    v-if="mode"
    :model-value="state || 'all'"
    @update:model-value="state = $event === 'all' ? '' : String($event)"
  >
    <NvSelectTrigger class="w-32" :aria-label="mode === 'decision' ? '决策结果' : '状态'"
      ><NvSelectValue
    /></NvSelectTrigger>
    <NvSelectContent>
      <NvSelectItem value="all">{{ mode === 'decision' ? '全部决策' : '全部状态' }}</NvSelectItem>
      <NvSelectItem
        v-for="option in APPROVAL_FILTER_STATES[mode]"
        :key="option.value"
        :value="option.value"
        >{{ option.label }}</NvSelectItem
      >
    </NvSelectContent>
  </NvSelect>
</template>
