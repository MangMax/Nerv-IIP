<script setup lang="ts">
import { ClipboardCheck, Factory, PackageOpen, Wrench } from '@lucide/vue'
import { NvAppShellMobile, NvNavBar } from '@nerv-iip/ui-mobile'
import { computed } from 'vue'

import PdaNavigationCell from '@/components/navigation/PdaNavigationCell.vue'
import { HOME_PERMISSIONS, usePdaIdentity } from '@/composables/workbench/useWorkbenchHome'
import {
  MAINTENANCE_WORK_ORDERS_MANAGE,
  canAccessMaintenanceWorkOrderReadModel,
} from '@/permissions/maintenanceReadModelAccess'

definePage({ meta: { requiresAuth: true, title: '任务' } })

const identity = usePdaIdentity()
const canSeeMesOperations = computed(() => identity.can(HOME_PERMISSIONS.mesOperations))
const canSeeQualitySelfTasks = computed(() => identity.can(HOME_PERMISSIONS.quality))
const canSeeMaintenanceSelfQueue = computed(
  () =>
    identity.can(MAINTENANCE_WORK_ORDERS_MANAGE) &&
    canAccessMaintenanceWorkOrderReadModel(identity.permissionCodes.value),
)
const warehouseEntrances = computed(() => {
  const entries: Array<{ title: string; route: string }> = []
  if (identity.can(HOME_PERMISSIONS.wmsReceipts)) {
    entries.push(
      { title: '收货入库', route: '/wms/inbound' },
      { title: '上架', route: '/wms/putaway' },
    )
  }
  if (identity.can(HOME_PERMISSIONS.wmsShipments)) {
    entries.push({ title: '拣货', route: '/wms/pick' }, { title: '复核出库', route: '/wms/review' })
  }
  if (identity.can(HOME_PERMISSIONS.wmsCounts)) {
    entries.push({ title: '盘点执行', route: '/wms/count' })
  }
  return entries
})
</script>

<template>
  <NvAppShellMobile>
    <template #header><NvNavBar title="任务" /></template>

    <div class="pda-workspace">
      <section v-if="canSeeMesOperations || canSeeQualitySelfTasks || canSeeMaintenanceSelfQueue">
        <h1 class="pda-section-heading">岗位任务</h1>
        <div class="divide-y divide-border border-y border-border">
          <PdaNavigationCell
            v-if="canSeeMesOperations"
            to="/mes/operation"
            title="生产作业"
            note="查看当前账号可执行的生产作业"
            accessible-name="生产作业，查看当前账号可执行的生产作业"
          >
            <template #icon><Factory /></template>
          </PdaNavigationCell>
          <PdaNavigationCell
            v-if="canSeeQualitySelfTasks"
            data-testid="quality-self-tasks"
            to="/quality/tasks"
            title="我的质检任务"
            note="查看分派给当前账号的质检任务"
          >
            <template #icon><ClipboardCheck /></template>
          </PdaNavigationCell>
          <PdaNavigationCell
            v-if="canSeeMaintenanceSelfQueue"
            data-testid="maintenance-self-work-orders"
            to="/equipment/work-orders"
            title="维修工单"
            note="查看分派给当前维修人员的工单与设备位置"
          >
            <template #icon><Wrench /></template>
          </PdaNavigationCell>
        </div>
      </section>

      <section v-if="warehouseEntrances.length">
        <h2 class="pda-section-heading">仓储作业</h2>
        <p class="mb-2 text-xs text-muted-foreground">按当前作业范围查看</p>
        <div class="divide-y divide-border border-y border-border">
          <PdaNavigationCell
            v-for="entry in warehouseEntrances"
            :key="entry.route"
            :to="entry.route"
            :title="entry.title"
            :accessible-name="`${entry.title}，按当前作业范围查看`"
          >
            <template #icon><PackageOpen /></template>
          </PdaNavigationCell>
        </div>
      </section>
    </div>
  </NvAppShellMobile>
</template>
