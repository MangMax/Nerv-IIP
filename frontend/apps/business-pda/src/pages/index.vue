<script setup lang="ts">
import { QUALITY_SCOPE_UNAVAILABLE } from '@/composables/shared/useAuthorizedWorkScope'
import type { Component } from 'vue'
import { canOpenMesReport } from '@/components/barcode/barcodeRoute'
import {
  BadgeCheck,
  Bell,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Cog,
  FilePen,
  ListChecks,
  LogIn,
  LogOut,
  PackageCheck,
  PackageMinus,
  PackagePlus,
  PackageSearch,
  Wrench,
} from '@lucide/vue'
import { PDA_TASK_KINDS } from '@nerv-iip/business-core'
import { useUnacknowledgedAlarmCount } from '@/composables/equipment/useBusinessEquipmentAlarms'
import RetryableListError from '@/components/RetryableListError.vue'
import {
  HOME_PERMISSIONS,
  usePdaIdentity,
  usePendingInspectionSummary,
  useWarehouseSummary,
  type WarehouseSummaryEntryState,
} from '@/composables/workbench/useWorkbenchHome'
import {
  NvAppShellMobile,
  NvCell,
  NvCellGroup,
  NvMobileAvatar,
  NvMobileTag,
} from '@nerv-iip/ui-mobile'
import { computed } from 'vue'
import { useRouter } from 'vue-router'

definePage({
  meta: {
    requiresAuth: true,
    title: '工作台',
  },
})

const router = useRouter()
const identity = usePdaIdentity()
const warehouse = useWarehouseSummary()
const inspection = usePendingInspectionSummary()

// 工作台报警角标：服务端 status=raised total（全量未确认数，不受列表首页 take 上限影响），
// 与「查看报警」入口联动（确认/搁置后经查询失效自动回落）。仅有报警读权限时查询。
const canSeeAlarms = computed(() => identity.can(HOME_PERMISSIONS.alarms))
const { unacknowledgedCount } = useUnacknowledgedAlarmCount(canSeeAlarms)

/** 首页身份行：岗位 · 班组（都有才拼接，缺失不占位）。 */
const identitySubtitle = computed(() => {
  const worker = identity.worker.value
  const parts = [worker?.jobTitle, worker?.teams?.[0]?.teamName].filter(Boolean)
  return parts.join(' · ')
})

/**
 * 仓储计数取不到时格子里写什么。**绝不回落成 `0`**：`0` 断言的是「一件都没有」，
 * 而这几种情形断言的是「这个人/这一刻看不到数」，现场据此导出的行动完全不同（#3474）。
 *
 * 用词跟 PDA 既有**可见**口径走，不用开发口径：读不到一律说「加载失败」（同文件
 * `待检任务加载失败，请重试。`、`TaskListShell` 的 `任务加载失败，请重试。`）。
 * 「取数」在 PDA 只出现在注释里，从来没上过屏。
 */
const WAREHOUSE_STATE_TEXT: Record<WarehouseSummaryEntryState, string> = {
  counted: '',
  loading: '…',
  denied: '无范围',
  failed: '加载失败',
}

/**
 * 板块级说明。全被拒时说清「不是 0」；只有部分格被拒时不能把整块说死，否则又会
 * 谎报另一个方向（真读到的那几格是真的）。
 *
 * 三句都要带**下一步动作**：只说「这不是 0」是在向用户解释缺陷，操作工据此做不了任何事。
 */
const warehouseScopeNote = computed(() => {
  if (warehouse.scopeDenied.value) {
    return '当前账号没有仓储数据范围，看不到任何仓储单据——这不是「0 件」。请联系管理员分配仓库范围。'
  }
  if (warehouse.hasDeniedEntry.value) {
    return '标「无范围」的项目没有分配给当前账号，其数量不可知，不是 0。需要这几项请联系管理员分配仓库范围。'
  }
  if (warehouse.hasFailedEntry.value) {
    return '标「加载失败」的项目本次没读到，数量不可知，不是 0。请下拉刷新或稍后重试。'
  }
  return ''
})

const INSPECTION_PREVIEW = 3
const scopedInspectionTasks = computed(() =>
  inspection.scopeReady.value ? inspection.tasks.value : [],
)
const inspectionPreview = computed(() => scopedInspectionTasks.value.slice(0, INSPECTION_PREVIEW))
const inspectionFailure = computed(() =>
  inspection.error.value
    ? inspection.error.value
    : inspection.hasFailedResponse.value
      ? new Error('待检任务加载失败，请重试。')
      : null,
)

/** 快捷应用按登录人权限裁剪：无读权限的入口不出现（点了也是 403）。 */
const KIND_PERMISSIONS: Record<string, string> = {
  'wms.inbound': 'business.wms.receipts.read',
  'wms.putaway': 'business.wms.receipts.read',
  'wms.pick': 'business.wms.shipments.read',
  'wms.review': HOME_PERMISSIONS.wmsShipments,
  'wms.count': 'business.wms.counts.read',
  'mes.issue': 'business.mes.materials.read',
  'mes.receipt': 'business.mes.receipts.read',
  'mes.operation': 'business.mes.operations.read',
  // 交班要写（建单），接班入口先要读（列表）；两条权限不同，入口必须分别裁剪。
  'mes.handover': 'business.mes.handovers.manage',
  'mes.handover-accept': 'business.mes.handovers.read',
  'equipment.repair': 'business.maintenance.work-orders.manage',
  'equipment.inspect': 'business.maintenance.plans.read',
  'equipment.alarms': 'business.iiot.alarms.read',
  'quality.tasks': 'business.quality.inspection-records.read',
}

const KIND_ICONS: Record<string, Component> = {
  'wms.inbound': PackageCheck,
  'wms.putaway': PackagePlus,
  'wms.pick': PackageSearch,
  'wms.review': ClipboardCheck,
  'wms.count': ListChecks,
  'mes.report': FilePen,
  'mes.issue': PackageMinus,
  'mes.receipt': PackagePlus,
  'mes.operation': Cog,
  'mes.handover': LogOut,
  'mes.handover-accept': LogIn,
  'equipment.repair': Wrench,
  'equipment.inspect': ClipboardList,
  'equipment.alarms': Bell,
  'quality.tasks': BadgeCheck,
}

const visibleKinds = computed(() =>
  PDA_TASK_KINDS.filter((kind) => {
    if (kind.id === 'mes.report') return kind.routeReady && canOpenMesReport(identity.can)
    const permission = KIND_PERMISSIONS[kind.id]
    return kind.routeReady && (!permission || identity.can(permission))
  }),
)

const workGroups = computed(() =>
  [
    { domain: 'wms', label: '仓储作业' },
    { domain: 'mes', label: '生产执行' },
    { domain: 'equipment', label: '设备运维' },
    { domain: 'quality', label: '质量检验' },
  ]
    .map((group) => ({
      ...group,
      entries: visibleKinds.value
        .filter((kind) => kind.id.startsWith(group.domain + '.'))
        .map((kind) => ({
          ...kind,
          pending: warehouse.scopeDenied.value
            ? undefined
            : warehouse.entries.value.find((entry) => entry.route === kind.route),
        })),
    }))
    .filter((group) => group.entries.length),
)

function openRoute(route: string) {
  router.push(route).catch(() => {})
}
</script>

<template>
  <NvAppShellMobile>
    <template #header>
      <div class="flex items-center gap-3 px-4 py-3">
        <h1 class="mr-auto shrink-0 text-xl font-semibold tracking-tight">工作台</h1>
        <NvMobileAvatar :name="identity.displayName.value" size="sm" />
        <div class="min-w-0">
          <p class="truncate text-sm font-semibold text-foreground" data-testid="home-name">
            {{ identity.displayName.value || '工作台' }}
          </p>
          <p v-if="identitySubtitle" class="truncate text-xs text-muted-foreground">
            {{ identitySubtitle }}
          </p>
        </div>
        <NvMobileTag v-if="identity.worker.value?.employeeNo" size="sm">
          {{ identity.worker.value.employeeNo }}
        </NvMobileTag>
      </div>
    </template>

    <div class="pda-workspace">
      <div v-if="workGroups.length" data-testid="home-apps" class="pda-directory">
        <section
          v-for="group in workGroups"
          :key="group.domain"
          :data-testid="group.domain === 'wms' ? 'home-warehouse' : undefined"
        >
          <h2 class="pda-section-heading">{{ group.label }}</h2>
          <p
            v-if="group.domain === 'wms' && warehouseScopeNote"
            class="mb-2 border-l-2 border-border pl-3 text-sm text-muted-foreground"
            data-testid="home-warehouse-scope-note"
          >
            {{ warehouseScopeNote }}
          </p>
          <div
            class="grid border-t border-border"
            :class="{ 'grid-cols-2': workGroups.length > 1 }"
          >
            <button
              v-for="entry in group.entries"
              :key="entry.id"
              type="button"
              :class="{ 'border-b border-border last:border-b-0': workGroups.length === 1 }"
              class="pda-work-entry"
              @click="openRoute(entry.route)"
            >
              <component :is="KIND_ICONS[entry.id]" aria-hidden="true" />
              <span class="min-w-0 text-left">
                {{ entry.label }}
                <span v-if="entry.pending" class="block text-xs text-muted-foreground">
                  {{ entry.pending.label }}
                  <span
                    class="tabular-nums"
                    :class="{ 'font-semibold text-brand-strong': entry.pending.count }"
                    :data-testid="`home-warehouse-${entry.pending.key}-value`"
                    >{{
                      entry.pending.state === 'counted'
                        ? entry.pending.count
                        : WAREHOUSE_STATE_TEXT[entry.pending.state]
                    }}</span
                  >
                </span>
              </span>
              <span
                v-if="entry.id === 'equipment.alarms' && canSeeAlarms && unacknowledgedCount > 0"
                class="rounded-full bg-destructive px-1.5 text-xs font-medium text-destructive-foreground"
                data-testid="alarm-count"
                >{{ unacknowledgedCount }}</span
              >
              <ChevronRight v-if="workGroups.length === 1" aria-hidden="true" class="ml-auto" />
            </button>
          </div>
        </section>
      </div>
      <!-- 检验任务（有质检读权限的检验员可见） -->
      <section v-if="inspection.visible.value" data-testid="home-inspection">
        <div class="mb-2 flex items-baseline justify-between">
          <h2 class="pda-section-heading">组织范围待检</h2>
          <span
            v-if="
              inspection.total.value > 0 &&
              inspection.hasSuccessfulResponse.value &&
              inspection.scopeReady.value &&
              !inspectionFailure
            "
            class="text-xs text-muted-foreground"
          >
            共 <span class="font-semibold text-foreground">{{ inspection.total.value }}</span> 项
          </span>
        </div>
        <RetryableListError
          v-if="inspectionFailure"
          :error="inspectionFailure"
          :pending="inspection.pending.value"
          fallback="待检任务加载失败，请重试。"
          test-id="home-inspection-error"
          @retry="() => inspection.refresh()"
        />
        <p v-if="inspection.scopeUnavailable.value" class="py-4 text-sm text-muted-foreground">
          {{ QUALITY_SCOPE_UNAVAILABLE }}
        </p>
        <NvCellGroup
          v-else-if="inspectionPreview.length > 0"
          class="overflow-hidden rounded-xl border border-border"
        >
          <NvCell
            v-for="task in inspectionPreview"
            :key="task.inspectionTaskId"
            :title="task.skuCode || '检验任务'"
            :note="task.batchNo ? `批次 ${task.batchNo}` : ''"
            :value="task.quantity != null ? `${task.quantity} ${task.uomCode ?? ''}` : ''"
            arrow
            @click="openRoute('/quality/tasks')"
          />
        </NvCellGroup>
        <div
          v-else-if="
            inspection.scopeReady.value &&
            !inspection.pending.value &&
            !inspection.error.value &&
            inspection.hasSuccessfulResponse.value
          "
          class="py-1 text-sm text-muted-foreground"
        >
          暂无待检任务
        </div>
      </section>
    </div>
  </NvAppShellMobile>
</template>
