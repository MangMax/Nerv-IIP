import { useAuthStore } from '@/stores/auth'
import {
  acquirePendingBusinessIntent,
  completePendingBusinessIntent,
} from '@nerv-iip/business-core'
import { newCreateIdempotencyKey } from '../master-data/masterDataShared'
import { useListSort } from '@/composables/shared/useListSort'
import {
  BusinessOperationUnconfirmedError,
  changeBusinessConsoleToolingStatusMutationOptions,
  listBusinessConsoleToolingAssetsQueryOptions,
  recordBusinessConsoleToolingUsageMutationOptions,
  registerBusinessConsoleToolingAssetMutationOptions,
  type BusinessConsoleChangeToolingStatusRequest,
  type BusinessConsoleRecordToolingUsageRequest,
  type BusinessConsoleRegisterToolingAssetRequest,
  type BusinessConsoleToolingAssetItem,
  type BusinessConsoleToolingAssetStatus,
} from '@nerv-iip/api-client'
import { useMutation, useQuery, useQueryCache, type UseQueryEntry } from '@pinia/colada'
import { computed, reactive } from 'vue'
import {
  bindBusinessContext,
  refetchWithBusinessContext,
  withBusinessContextEnabled,
  type BusinessContextFields,
} from '../shared/businessContextBinding'

export interface ToolingFilters extends BusinessContextFields {
  keyword?: string
  status?: BusinessConsoleToolingAssetStatus
  skip: number
  take: number
}

type RegisterToolingInput = Omit<
  BusinessConsoleRegisterToolingAssetRequest,
  'organizationId' | 'environmentId'
>

function optionalQuery<TKey extends string, TValue>(key: TKey, value: TValue | undefined) {
  return value === undefined || (typeof value === 'string' && value.trim().length === 0)
    ? {}
    : { [key]: value }
}

function isToolingQuery(entry: UseQueryEntry) {
  const parts = Array.isArray(entry.key) ? entry.key : [entry.key]
  return parts.some(
    (part) =>
      typeof part === 'object' &&
      part !== null &&
      '_id' in part &&
      part._id === 'listBusinessConsoleToolingAssets',
  )
}

const toolingStatuses = ['available', 'maintenance', 'retired'] as const

function normalizeToolingStatus(value: string | number | null | undefined) {
  const status = String(value ?? '')
    .trim()
    .toLowerCase()
  switch (status) {
    case '0':
    case '1':
    case '2':
      return toolingStatuses[Number(status)]
    default:
      return toolingStatuses.find((candidate) => candidate === status)
  }
}

export function toolingStatusLabel(value: string | number | null | undefined): string {
  const status = normalizeToolingStatus(value)
  return status ? { available: '可用', maintenance: '保养中', retired: '已退役' }[status] : '未知'
}

export function toolingTypeLabel(value: string | null | undefined) {
  if (!value) return '未分类'
  return (
    {
      mould: '模具',
      fixture: '夹具',
      jig: '工装夹具',
      cutting: '刀具',
      gauge: '检具',
    }[value] ?? '其他类型'
  )
}

export function useBusinessTooling() {
  const auth = useAuthStore()
  const { sorts, sortQuery } = useListSort()
  const filters = bindBusinessContext(
    reactive<ToolingFilters>({
      organizationId: '',
      environmentId: '',
      skip: 0,
      take: 10,
    }),
  )
  const queryCache = useQueryCache()
  const invalidate = () => queryCache.invalidateQueries({ predicate: isToolingQuery })

  const toolingQuery = useQuery(() =>
    withBusinessContextEnabled(
      listBusinessConsoleToolingAssetsQueryOptions({
        query: {
          ...sortQuery.value,
          organizationId: filters.organizationId,
          environmentId: filters.environmentId,
          ...optionalQuery('keyword', filters.keyword?.trim()),
          ...optionalQuery('status', filters.status),
          skip: filters.skip,
          take: filters.take,
        },
      }),
      filters,
    ),
  )
  const registerMutation = useMutation({
    ...registerBusinessConsoleToolingAssetMutationOptions(),
    onSuccess: invalidate,
  })
  const statusMutation = useMutation({
    ...changeBusinessConsoleToolingStatusMutationOptions(),
    onSuccess: invalidate,
  })
  const usageMutation = useMutation({
    ...recordBusinessConsoleToolingUsageMutationOptions(),
    onSuccess: invalidate,
  })

  function submitToolingAction(
    operationType: string,
    payload: object,
    submit: (
      idempotencyKey: string,
    ) => Promise<{ success?: boolean; data?: { accepted?: boolean } | null }>,
  ) {
    const scope = {
      principalId: auth.principal?.principalId ?? auth.sessionId ?? 'unrestored-session',
      organizationId: filters.organizationId,
      environmentId: filters.environmentId,
      operationType,
      payloadFingerprint: JSON.stringify(payload),
    }
    const intent = acquirePendingBusinessIntent(scope, () => newCreateIdempotencyKey(operationType))
    return completePendingBusinessIntent(scope, async () => {
      const reply = await submit(intent.idempotencyKey)
      if (!reply?.success || reply.data?.accepted !== true) {
        throw new BusinessOperationUnconfirmedError(
          '未收到工装操作回执，请刷新核对后重试。',
          operationType,
        )
      }
      return reply
    })
  }

  const response = computed(() =>
    toolingQuery.data.value?.success ? toolingQuery.data.value.data : undefined,
  )

  return {
    sorts,
    filters,
    toolingAssets: computed<BusinessConsoleToolingAssetItem[]>(() =>
      (response.value?.items ?? []).map((item) => ({
        ...item,
        status: normalizeToolingStatus(item.status),
      })),
    ),
    toolingTotal: computed(() => response.value?.total ?? 0),
    toolingPending: toolingQuery.isLoading,
    toolingError: toolingQuery.error,
    refresh: () => refetchWithBusinessContext(filters, toolingQuery),
    register: (body: RegisterToolingInput) =>
      registerMutation.mutateAsync({
        body: {
          organizationId: filters.organizationId,
          environmentId: filters.environmentId,
          ...body,
        },
      }),
    registerPending: registerMutation.isLoading,
    changeStatus: (code: string, status: BusinessConsoleToolingAssetStatus, reason: string) =>
      submitToolingAction('tooling.status', { code, status, reason }, (idempotencyKey) =>
        statusMutation.mutateAsync({
          body: {
            organizationId: filters.organizationId,
            environmentId: filters.environmentId,
            code,
            status,
            reason,
            idempotencyKey,
          } satisfies BusinessConsoleChangeToolingStatusRequest,
        }),
      ),
    changeStatusPending: statusMutation.isLoading,
    recordUsage: (code: string, count: number) =>
      submitToolingAction('tooling.usage', { code, count }, (idempotencyKey) =>
        usageMutation.mutateAsync({
          body: {
            organizationId: filters.organizationId,
            environmentId: filters.environmentId,
            code,
            count,
            idempotencyKey,
          } satisfies BusinessConsoleRecordToolingUsageRequest,
        }),
      ),
    recordUsagePending: usageMutation.isLoading,
  }
}
