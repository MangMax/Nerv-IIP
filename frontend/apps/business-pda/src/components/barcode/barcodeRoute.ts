import type { BusinessConsoleBarcodeResolveCandidate } from '@nerv-iip/api-client'
import type { RouteLocationRaw } from 'vue-router'
import { normalizeCanonicalGuid } from '@/composables/maintenance/maintenancePublicIds'
import {
  MAINTENANCE_PLANS_READ,
  MAINTENANCE_READ_MODEL_PERMISSIONS,
} from '@/permissions/maintenanceReadModelAccess'

export const BARCODE_SCAN_PERMISSION = 'business.barcodes.scans.write'

type Can = (permission: string) => boolean

export function canOpenMesReport(can: Can) {
  return can('business.mes.reporting.read') && can('business.mes.work-orders.read')
}

export function canOpenDeviceWorkOrders(can: Can) {
  return (
    can(MAINTENANCE_READ_MODEL_PERMISSIONS.workOrders) &&
    can(MAINTENANCE_READ_MODEL_PERMISSIONS.masterDataResources)
  )
}

export function barcodeCandidateRoute(
  candidate: BusinessConsoleBarcodeResolveCandidate,
  can: Can,
): RouteLocationRaw | null {
  const strongId = (name: string) => {
    const value = candidate.strongIds?.[name]?.trim()
    return value || null
  }

  if (candidate.objectType === 'mes-work-order' && canOpenMesReport(can)) {
    const workOrderId = strongId('workOrderId')
    return workOrderId ? { path: '/mes/report', query: { workOrderId } } : null
  }

  if (candidate.objectType === 'mes-operation' && can('business.mes.operations.read')) {
    const workOrderId = strongId('workOrderId')
    const operationTaskId = strongId('operationTaskId')
    return workOrderId && operationTaskId
      ? { path: '/mes/operation', query: { workOrderId, operationTaskId } }
      : null
  }

  if (candidate.objectType === 'equipment-device') {
    const deviceAssetId = strongId('deviceAssetId')
    if (!deviceAssetId) return null
    if (can(MAINTENANCE_PLANS_READ)) {
      return { path: '/equipment/inspect', query: { deviceAssetId } }
    }
    if (canOpenDeviceWorkOrders(can)) {
      const canonicalId = normalizeCanonicalGuid(deviceAssetId)
      return canonicalId
        ? { path: '/equipment/work-orders', query: { deviceAssetId: canonicalId } }
        : null
    }
  }

  return null
}
