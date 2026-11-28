import { getBusinessConsolePrincipalWorkContextQueryOptions } from '@nerv-iip/api-client'
import { useQuery } from '@pinia/colada'
import { computed, type Ref } from 'vue'
import { useAuthStore } from '@/stores/auth'

const scopePriority = ['self', 'team', 'work-center', 'workshop', 'organization']
export const QUALITY_INSPECTION_READ = 'business.quality.inspection-records.read'
export const QUALITY_SCOPE_UNAVAILABLE =
  '当前账号暂无质检作业范围（请先在主数据关联人员档案或分配数据范围）'

export function useAuthorizedWorkScope(permissionCode: string, canRead?: Readonly<Ref<boolean>>) {
  const auth = useAuthStore()
  const organizationId = computed(() => auth.principal?.organizationId?.trim() ?? '')
  const environmentId = computed(() => auth.principal?.environmentId?.trim() ?? '')
  const principalId = computed(() => auth.principal?.principalId?.trim() ?? '')
  const enabled = computed(
    () =>
      Boolean(organizationId.value && environmentId.value && principalId.value) &&
      (canRead?.value ?? auth.principal?.permissionCodes?.includes(permissionCode)) === true,
  )
  const query = useQuery(() => {
    const options = getBusinessConsolePrincipalWorkContextQueryOptions({
      query: {
        organizationId: organizationId.value,
        environmentId: environmentId.value,
        permissionCode,
      },
    })
    return {
      ...options,
      key: [...options.key, principalId.value],
      enabled: enabled.value,
    }
  })
  const selectedScope = computed(() => {
    const envelope = query.data.value
    if (!enabled.value || query.error.value || !envelope?.success) return undefined
    const authorizedScopes = envelope.data?.authorizedScopes ?? []
    for (const kind of scopePriority) {
      const scope = authorizedScopes.find(
        (candidate) => candidate.kind === kind && candidate.id?.trim(),
      )
      if (scope?.id) return { scopeKind: kind, scopeId: scope.id }
    }
  })
  const scopeReady = computed(() => Boolean(selectedScope.value))
  const scopeKey = computed(() =>
    JSON.stringify([
      organizationId.value,
      environmentId.value,
      principalId.value,
      selectedScope.value,
    ]),
  )
  const scopeUnavailable = computed(
    () =>
      enabled.value &&
      !query.error.value &&
      query.data.value?.success === true &&
      !scopeReady.value,
  )
  const scopeError = computed(() =>
    enabled.value
      ? (query.error.value ??
        (query.data.value?.success === false
          ? new Error('作业范围核验失败，请刷新后重试。')
          : undefined))
      : undefined,
  )

  return {
    organizationId,
    environmentId,
    principalId,
    selectedScope,
    scopeReady,
    scopeKey,
    scopeUnavailable,
    scopeError,
    scopePending: computed(() => enabled.value && query.isLoading.value),
    refreshScope: () => (enabled.value ? query.refetch() : Promise.resolve()),
    queryScope: () => ({
      organizationId: organizationId.value,
      environmentId: environmentId.value,
      ...selectedScope.value,
    }),
  }
}
