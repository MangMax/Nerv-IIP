<script setup lang="ts">
import type { Component } from 'vue'
import { computed } from 'vue'
import { AlertTriangleIcon, ArrowRightIcon, PlugZapIcon, RefreshCwIcon } from '@lucide/vue'
import { NvButton, NvCard, Skeleton, cn } from '@nerv-iip/ui'
import { RouterLink } from 'vue-router'

export interface WorkbenchFocusItem {
  key: string
  /** 主行：人读编码或事件主体。 */
  primary: string
  /** 副行：状态 · 时间 · 来源。 */
  secondary: string
}

export type WorkbenchFocusTone = 'brand' | 'warning' | 'danger' | 'success' | 'neutral'

const props = withDefaults(
  defineProps<{
    title: string
    icon: Component
    tone?: WorkbenchFocusTone
    count: number
    unit?: string
    /** 右上角补充读数，例如「紧急 2」。 */
    badge?: string
    items?: WorkbenchFocusItem[]
    emptyTitle: string
    emptyHint: string
    /** 出口路由；省略时不渲染 CTA（该域当前没有落地页）。 */
    to?: string
    actionLabel?: string
    pending?: boolean
    /**
     * 该来源本次读取失败（非空即失败）。失败时读数显 `—`、卡内出失败态与重试入口，
     * 不再落到空态——「取不到数」和「真的没有」是两件事。
     */
    error?: unknown
    /**
     * 该来源未接入 / 无权限 / 暂不可用。与失败态同样显 `—`，但不给重试（重试无意义），
     * 只说明为什么这一路现在无法判断。
     */
    unavailable?: boolean
    /** 不可用原因的一句话说明；省略时给通用说明。 */
    unavailableHint?: string
  }>(),
  { tone: 'brand', items: () => [], pending: false, unavailable: false },
)

const emit = defineEmits<{ retry: [] }>()

/** tone → 图标底色（与 NvStatusBadge / NvMetricCard 的色阶保持同一套语义）。 */
const toneText: Record<WorkbenchFocusTone, string> = {
  brand: 'text-brand-strong',
  success: 'text-success-strong',
  warning: 'text-warning-strong',
  danger: 'text-destructive-strong',
  neutral: 'text-muted-foreground',
}

/**
 * 状态优先级：加载中 → 读取失败 → 来源不可用 → 有条目 → 真的清空。
 * 失败 / 不可用一定压过"空"，否则又会回到"故障显示成一切正常"。
 */
const failed = computed(() => !props.pending && props.error != null)
const unavailableState = computed(() => !props.pending && !failed.value && props.unavailable)
const trustworthy = computed(() => !props.pending && !failed.value && !unavailableState.value)

/** 条目上限 4 条：够撑起 1080 首屏的行动区高度，又不至于把卡片做成迷你表格。 */
const visibleItems = computed(() => (trustworthy.value ? props.items.slice(0, 4) : []))
const showEmptyState = computed(() => trustworthy.value && visibleItems.value.length === 0)

/** 读数：只有可信时才是数字，其余一律 `—`。 */
const readout = computed(() => (trustworthy.value ? String(props.count) : '—'))

const unavailableText = computed(
  () =>
    props.unavailableHint ?? `${props.title}来源未接入或当前账号无权查看，工作台无法统计这一路。`,
)
</script>

<template>
  <NvCard class="overflow-hidden p-0" :data-focus="title">
    <header class="flex flex-wrap items-center gap-2 px-4 py-2">
      <component :is="icon" :class="cn('size-4', toneText[tone])" aria-hidden="true" />
      <h2 class="text-sm font-semibold">{{ title }}</h2>
      <Skeleton v-if="pending" class="h-4 w-10" />
      <span
        v-else
        class="text-sm tabular-nums"
        :aria-label="trustworthy ? undefined : '数据不可用'"
      >
        {{ readout }}{{ trustworthy ? unit : '' }}
      </span>
      <span v-if="badge && trustworthy" :class="cn('text-xs', toneText[tone])">{{ badge }}</span>
      <RouterLink
        v-if="to"
        :to="to"
        class="ml-auto inline-flex items-center gap-1 text-sm text-brand-strong hover:underline"
      >
        {{ actionLabel ?? '查看全部' }} <ArrowRightIcon class="size-4" aria-hidden="true" />
      </RouterLink>
    </header>
    <div class="flex flex-col">
      <!-- 加载态：条目位出骨架，卡片外形与有数据时一致，不做高度跳变 -->
      <ul v-if="pending" class="flex flex-col divide-y border-t" aria-hidden="true">
        <li v-for="row in 3" :key="row" class="flex items-center justify-between gap-3 px-5 py-3">
          <Skeleton class="h-4 w-32 rounded" />
          <Skeleton class="h-3 w-20 rounded" />
        </li>
      </ul>

      <!-- 失败态：说清"取不到数、无法判断"，并给重试；不出现任何"暂无 / 正常"式措辞 -->
      <div
        v-else-if="failed"
        class="flex flex-1 flex-col items-center justify-center gap-2 border-t px-6 py-6 text-center"
        role="alert"
      >
        <span class="grid size-10 place-items-center rounded-full bg-destructive/10">
          <AlertTriangleIcon class="size-5 text-destructive-strong" aria-hidden="true" />
        </span>
        <p class="text-sm font-medium text-destructive-strong">{{ title }}读取失败</p>
        <p class="text-sm leading-6 text-muted-foreground">
          没有取到{{ title }}数据，无法判断当前是否有需要处理的事项。
        </p>
        <NvButton class="mt-1" size="sm" type="button" variant="outline" @click="emit('retry')">
          <RefreshCwIcon aria-hidden="true" />
          重试
        </NvButton>
      </div>

      <!-- 不可用态：来源未接入 / 无权限，重试也不会有数，只说明原因 -->
      <div
        v-else-if="unavailableState"
        class="flex flex-1 flex-col items-center justify-center gap-2 border-t px-6 py-6 text-center"
        role="alert"
      >
        <span class="grid size-10 place-items-center rounded-full bg-muted">
          <PlugZapIcon class="size-5 text-muted-foreground" aria-hidden="true" />
        </span>
        <p class="text-sm font-medium text-foreground">{{ title }}暂时无法统计</p>
        <p class="text-sm leading-6 text-muted-foreground">{{ unavailableText }}</p>
      </div>

      <ul v-else-if="visibleItems.length > 0" class="flex flex-col divide-y border-t">
        <li
          v-for="item in visibleItems"
          :key="item.key"
          class="grid min-w-0 items-baseline gap-x-4 px-4 py-2 sm:grid-cols-2"
        >
          <span class="truncate text-sm font-medium text-foreground" :title="item.primary">{{
            item.primary
          }}</span>
          <span class="shrink-0 text-xs tabular-nums text-muted-foreground">{{
            item.secondary
          }}</span>
        </li>
      </ul>

      <div
        v-else-if="showEmptyState"
        class="flex flex-1 flex-col items-baseline gap-2 border-t px-4 py-3 sm:flex-row"
      >
        <p class="text-sm font-medium text-foreground">{{ emptyTitle }}</p>
        <p class="text-sm leading-6 text-muted-foreground">{{ emptyHint }}</p>
      </div>
    </div>
  </NvCard>
</template>
