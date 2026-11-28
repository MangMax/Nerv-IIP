import { computed } from 'vue'
import {
  MAINTENANCE_READ_MODEL_PERMISSIONS,
  canAccessMaintenanceWorkOrderReadModel,
} from '@/permissions/maintenanceReadModelAccess'
import { useAuthStore } from '@/stores/auth'
import { useAuthorizedWorkScope } from '../shared/useAuthorizedWorkScope'

export function useMaintenanceSelfScope() {
  const auth = useAuthStore()
  const permissions = computed(() => new Set(auth.principal?.permissionCodes ?? []))
  const canReadMaintenance = computed(() =>
    permissions.value.has(MAINTENANCE_READ_MODEL_PERMISSIONS.workOrders),
  )
  const canReadDevice = computed(() =>
    permissions.value.has(MAINTENANCE_READ_MODEL_PERMISSIONS.masterDataResources),
  )
  const canRead = computed(() => canAccessMaintenanceWorkOrderReadModel(permissions.value))
  const workScope = useAuthorizedWorkScope(MAINTENANCE_READ_MODEL_PERMISSIONS.workOrders, canRead)
  const selfScopeId = computed(() =>
    workScope.selectedScope.value?.scopeKind === 'self'
      ? workScope.selectedScope.value.scopeId
      : undefined,
  )

  return {
    ...workScope,
    selfScopeId,
    permissions,
    canRead,
    canReadMaintenance,
    canReadDevice,
  }
}
