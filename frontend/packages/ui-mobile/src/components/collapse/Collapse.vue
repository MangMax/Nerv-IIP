<script setup lang="ts">
import { useTemplateRef, watch, type HTMLAttributes } from 'vue'
import { ChevronDown } from '@lucide/vue'
import { cn } from '../../lib/utils'

/**
 * Mobile Collapse — a single collapsible panel (Vant / tdesign-mobile style).
 * Smooth height animation via the grid 0fr↔1fr technique (no max-height jank),
 * chevron rotates. v-model:open optional; works uncontrolled too.
 */
defineProps<{ title?: string; class?: HTMLAttributes['class'] }>()
const open = defineModel<boolean>('open', { default: false })
const trigger = useTemplateRef<HTMLButtonElement>('trigger')
const panel = useTemplateRef<HTMLDivElement>('panel')

watch(open, (expanded) => {
  if (!expanded && panel.value?.contains(panel.value.ownerDocument.activeElement)) {
    trigger.value?.focus()
  }
})
</script>

<template>
  <div data-slot="collapse" :class="cn('overflow-hidden bg-card', $props.class)">
    <button
      ref="trigger"
      type="button"
      :aria-expanded="open"
      class="nv-m-collapse-head flex min-h-touch w-full items-center gap-3 px-4 py-3 text-left text-[15px] active:bg-accent"
      @click="open = !open"
    >
      <span class="min-w-0 flex-1"><slot name="title">{{ title }}</slot></span>
      <ChevronDown
        class="nv-m-collapse-chevron size-5 shrink-0 text-muted-foreground"
        :class="open && 'rotate-180'"
        aria-hidden="true"
      />
    </button>
    <div
      ref="panel"
      class="nv-m-collapse-wrap grid"
      :class="open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'"
      :inert="open ? undefined : true"
    >
      <div class="min-h-0 overflow-hidden">
        <div class="px-4 pb-3 text-sm text-muted-foreground"><slot /></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
@layer nv-components {
  .nv-m-collapse-head {
    -webkit-tap-highlight-color: transparent;
    touch-action: manipulation;
  }
  .nv-m-collapse-chevron {
    transition: transform 0.24s var(--nv-ease-out-quart, ease-out);
  }
  .nv-m-collapse-wrap {
    transition: grid-template-rows 0.28s var(--nv-ease-out-expo);
  }
  @media (prefers-reduced-motion: reduce) {
    .nv-m-collapse-chevron,
    .nv-m-collapse-wrap {
      transition: none;
    }
  }
}
</style>
