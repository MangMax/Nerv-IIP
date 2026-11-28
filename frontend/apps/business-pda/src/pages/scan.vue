<script setup lang="ts">
import { ClipboardCheck, Cog, FilePen, PackageCheck, PackageSearch, Wrench } from '@lucide/vue'
import { NvAppShellMobile, NvCellGroup, NvNavBar } from '@nerv-iip/ui-mobile'
import { computed, shallowRef } from 'vue'

import {
  BARCODE_SCAN_PERMISSION,
  canOpenMesReport,
  canOpenDeviceWorkOrders,
} from '@/components/barcode/barcodeRoute'
import { MAINTENANCE_PLANS_READ } from '@/permissions/maintenanceReadModelAccess'
import PdaBarcodeResolver from '@/components/barcode/PdaBarcodeResolver.vue'
import PdaNavigationCell from '@/components/navigation/PdaNavigationCell.vue'
import { HOME_PERMISSIONS, usePdaIdentity } from '@/composables/workbench/useWorkbenchHome'

definePage({ meta: { requiresAuth: true, title: '扫码' } })

const identity = usePdaIdentity()
const canScanObjects = computed(
  () =>
    identity.can(BARCODE_SCAN_PERMISSION) &&
    (canOpenMesReport(identity.can) ||
      identity.can(HOME_PERMISSIONS.mesOperations) ||
      identity.can(MAINTENANCE_PLANS_READ) ||
      canOpenDeviceWorkOrders(identity.can)),
)
const navigationFocused = shallowRef(false)
const workEntrances = computed(() =>
  [
    {
      title: '生产报工',
      route: '/mes/report',
      visible: canOpenMesReport(identity.can),
      icon: FilePen,
    },
    {
      title: '生产作业',
      route: '/mes/operation',
      visible: identity.can(HOME_PERMISSIONS.mesOperations),
      icon: Cog,
    },
    {
      title: '收货入库',
      route: '/wms/inbound',
      visible: identity.can(HOME_PERMISSIONS.wmsReceipts),
      icon: PackageCheck,
    },
    {
      title: '拣货',
      route: '/wms/pick',
      visible: identity.can(HOME_PERMISSIONS.wmsShipments),
      icon: PackageSearch,
    },
    {
      title: '质检任务',
      route: '/quality/tasks',
      visible: identity.can(HOME_PERMISSIONS.quality),
      icon: ClipboardCheck,
    },
    {
      title: '设备点检',
      route: '/equipment/inspect',
      visible: identity.can(MAINTENANCE_PLANS_READ),
      icon: ClipboardCheck,
    },
    {
      title: '维修工单',
      route: '/equipment/work-orders',
      visible: canOpenDeviceWorkOrders(identity.can),
      icon: Wrench,
    },
  ].filter((entry) => entry.visible),
)
</script>

<template>
  <NvAppShellMobile>
    <template #header><NvNavBar title="扫码" /></template>

    <div class="space-y-5 p-4">
      <PdaBarcodeResolver v-if="canScanObjects" :active="!navigationFocused" />

      <section v-if="workEntrances.length">
        <h1 class="mb-2 text-sm font-semibold text-foreground">选择作业</h1>
        <NvCellGroup class="overflow-hidden rounded-xl border border-border">
          <PdaNavigationCell
            v-for="entry in workEntrances"
            :key="entry.route"
            :to="entry.route"
            :title="entry.title"
            @focusin="navigationFocused = true"
            @focusout="navigationFocused = false"
          >
            <template #icon><component :is="entry.icon" /></template>
          </PdaNavigationCell>
        </NvCellGroup>
      </section>
    </div>
  </NvAppShellMobile>
</template>
