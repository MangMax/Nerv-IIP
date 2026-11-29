import { queryFilterField } from '../shared/documentFilterFields'
import { useListSort } from '../shared/useListSort'
import { APPROVAL_FILTER_DOCUMENT_TYPES, APPROVAL_FILTER_STATES } from '@/data/approvalReference'
import {
  createBusinessConsoleApprovalDelegationMutationOptions,
  createOrUpdateBusinessConsoleApprovalTemplateMutationOptions,
  getBusinessConsoleApprovalChainQueryOptions,
  listBusinessConsoleApprovalChainsQueryOptions,
  listBusinessConsoleApprovalDecisionsQueryOptions,
  listBusinessConsoleApprovalDelegationsQueryOptions,
  listBusinessConsoleApprovalTasksQueryOptions,
  listBusinessConsoleApprovalTemplatesQueryOptions,
  resolveBusinessConsoleApprovalStepMutationOptions,
  revokeBusinessConsoleApprovalDelegationMutationOptions,
  startBusinessConsoleApprovalChainMutationOptions,
  type BusinessConsoleApprovalChainEnvelope,
  type BusinessConsoleApprovalChainItem,
  type BusinessConsoleApprovalChainListEnvelope,
  type BusinessConsoleApprovalDecisionListEnvelope,
  type BusinessConsoleApprovalDecisionListItem,
  type BusinessConsoleApprovalDelegationItem,
  type BusinessConsoleApprovalDelegationListEnvelope,
  type BusinessConsoleApprovalTaskItem,
  type BusinessConsoleApprovalTaskListEnvelope,
  type BusinessConsoleApprovalTemplateItem,
  type BusinessConsoleApprovalTemplateListEnvelope,
  type BusinessConsoleApprovalTemplateStepItem,
  type BusinessConsoleStartApprovalChainEnvelope,
} from '@nerv-iip/api-client'
import type { ApprovalDecisionValue } from '@/data/approvalReference'
import { useBusinessContextStore } from '@/stores/businessContext'
import { useMutation, useQuery, useQueryCache, type UseQueryEntry } from '@pinia/colada'
import { computed, reactive, toValue, type MaybeRefOrGetter } from 'vue'
import { hasBusinessContext } from '../shared/businessContextBinding'

const DEFAULT_TAKE = 10

const APPROVAL_QUERY_IDS = [
  'getBusinessConsoleApprovalChain',
  'listBusinessConsoleApprovalChains',
  'listBusinessConsoleApprovalDecisions',
  'listBusinessConsoleApprovalDelegations',
  'listBusinessConsoleApprovalTasks',
  'listBusinessConsoleApprovalTemplates',
]

export interface ApprovalActor {
  actorType: string
  actorRef: string
}

export interface ApprovalPagedFilters {
  skip: number
  take: number
}

export interface ApprovalTemplateFilters extends ApprovalPagedFilters {
  documentType?: string
  isActive?: boolean
}

export interface ApprovalChainFilters extends ApprovalPagedFilters {
  status?: string
  startedBy?: string
  sourceService?: string
  documentType?: string
  documentId?: string
}

export interface ApprovalDecisionFilters extends ApprovalPagedFilters {
  chainId?: string
  actorType?: string
  actorRef?: string
  decision?: string
  documentType?: string
  documentId?: string
}

export interface ApprovalDelegationFilters extends ApprovalPagedFilters {
  status?: string
  delegatorActorRef?: string
  delegateActorRef?: string
  documentType?: string
}

export interface ApprovalTemplatePayload {
  templateCode: string
  documentType: string
  version: number
  isActive: boolean
  createOnly?: boolean
  steps: BusinessConsoleApprovalTemplateStepItem[]
}

export interface ApprovalDecisionPayload {
  chainId: string
  stepNo: number
  targetStepId?: string | null
  /**
   * 只接受权威小写取值：Gateway 契约把 `decision` 声明成自由 `string`，类型层不设防，
   * 所以由这里的联合类型充当前端的「契约闸门」（#1311）。
   */
  decision: ApprovalDecisionValue
  comment?: string
}

export interface ApprovalDelegationPayload {
  delegatorActorType: string
  delegatorActorRef: string
  delegateActorType: string
  delegateActorRef: string
  documentType?: string
  effectiveFromUtc?: string
  effectiveToUtc?: string
  reason?: string
}

export interface ApprovalStartChainPayload {
  templateCode: string
  sourceService: string
  documentType: string
  documentId: string
  documentLineId?: string
}

function defaultPaged<T extends ApprovalPagedFilters>(
  input: Omit<T, 'skip' | 'take'> = {} as Omit<T, 'skip' | 'take'>,
): T {
  return reactive({
    skip: 0,
    take: DEFAULT_TAKE,
    ...input,
  }) as T
}

function optionalText(value?: string) {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

function optionalNullableText(value?: string) {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function unwrapItems<T>(
  envelope: { success?: boolean; data?: { items?: T[] } | null } | undefined,
): T[] {
  return envelope?.success ? (envelope.data?.items ?? []) : []
}

function unwrapTotal(
  envelope: { success?: boolean; data?: { total?: number } | null } | undefined,
): number {
  return envelope?.success ? (envelope.data?.total ?? 0) : 0
}

function unwrapData<T>(
  envelope: { success?: boolean; data?: T | null } | undefined,
): T | undefined {
  return envelope?.success ? (envelope.data ?? undefined) : undefined
}

function isApprovalQuery(entry: UseQueryEntry) {
  const keyParts = Array.isArray(entry.key) ? entry.key : [entry.key]
  return keyParts.some(
    (part) =>
      typeof part === 'object' &&
      part !== null &&
      '_id' in part &&
      APPROVAL_QUERY_IDS.includes(String(part._id)),
  )
}

function ignoreBackgroundError(_error: unknown) {}

export function useBusinessApproval(actorInput: MaybeRefOrGetter<ApprovalActor>) {
  const businessContext = useBusinessContextStore()
  const queryCache = useQueryCache()
  const actor = computed(() => toValue(actorInput))

  const templateFilters = defaultPaged<ApprovalTemplateFilters>()
  const chainFilters = defaultPaged<ApprovalChainFilters>()
  const taskFilters = defaultPaged<
    ApprovalPagedFilters & { documentId?: string; documentType?: string }
  >()
  const chainOrder = useListSort()
  const taskOrder = useListSort()
  function documentFilters(
    filters: { documentId?: string; documentType?: string },
    withDocumentId = true,
  ) {
    return computed(() =>
      (['documentId', 'documentType'] as const)
        .filter((key) => key !== 'documentId' || withDocumentId)
        .map((key) => {
          const value = filters[key] || ''
          return {
            key,
            value,
            header: key === 'documentId' ? '单据号' : '单据类型',
            text:
              key === 'documentType'
                ? (APPROVAL_FILTER_DOCUMENT_TYPES.find((x) => x.value === value)?.label ?? value)
                : value,
            set(next: string) {
              filters[key] = next || undefined
            },
          }
        }),
    )
  }
  const chainDocuments = documentFilters(chainFilters)
  const chainStateFilter = computed({
    get: () => chainFilters.status || '',
    set: (next: string) => {
      chainFilters.status = next || undefined
    },
  })
  const sourceFilter = computed({
    get: () => chainFilters.sourceService || '',
    set: (next: string) => {
      chainFilters.sourceService = next || undefined
    },
  })
  const chainQueryFilters = computed(() => [
    ...chainDocuments.value,
    queryFilterField('status', '状态', chainStateFilter, '', APPROVAL_FILTER_STATES.chain),
    queryFilterField('sourceService', '来源服务', sourceFilter),
  ])
  const taskQueryFilters = documentFilters(taskFilters)
  const decisionFilters = defaultPaged<ApprovalDecisionFilters>()
  const delegationFilters = defaultPaged<ApprovalDelegationFilters>({ status: 'active' })
  const decisionOrder = useListSort()
  const decisionStateFilter = computed({
    get: () => String(decisionFilters.decision ?? ''),
    set: (value: string) => {
      decisionFilters.decision = value || undefined
    },
  })
  const decisionDocuments = documentFilters(decisionFilters)
  const decisionQueryFilters = computed(() => [
    ...decisionDocuments.value,
    queryFilterField('decision', '决策', decisionStateFilter, '', APPROVAL_FILTER_STATES.decision),
  ])
  const templateOrder = useListSort()
  const templateStateFilter = computed({
    get: () => String(templateFilters.isActive ?? ''),
    set: (value: string) => {
      templateFilters.isActive = value ? value === 'true' : undefined
    },
  })
  const templateDocuments = documentFilters(templateFilters, false)
  const templateQueryFilters = computed(() => [
    ...templateDocuments.value,
    queryFilterField('isActive', '状态', templateStateFilter, '', APPROVAL_FILTER_STATES.template),
  ])
  const delegationOrder = useListSort()
  const delegationStateFilter = computed({
    get: () => String(delegationFilters.status ?? ''),
    set: (value: string) => {
      delegationFilters.status = value || undefined
    },
  })
  const delegationDocuments = documentFilters(delegationFilters, false)
  const delegationQueryFilters = computed(() => [
    ...delegationDocuments.value,
    queryFilterField(
      'status',
      '状态',
      delegationStateFilter,
      '',
      APPROVAL_FILTER_STATES.delegation,
    ),
  ])
  const chainDetailSelection = reactive({ chainId: '' })

  const templateQuery = useQuery(() => ({
    ...listBusinessConsoleApprovalTemplatesQueryOptions({
      query: {
        organizationId: businessContext.organizationId,
        environmentId: businessContext.environmentId,
        documentType: optionalText(templateFilters.documentType),
        isActive: templateFilters.isActive,
        ...templateOrder.sortQuery.value,
        skip: templateFilters.skip,
        take: templateFilters.take,
      },
    }),
    enabled: hasBusinessContext(businessContext),
  }))

  const chainQuery = useQuery(() => ({
    ...listBusinessConsoleApprovalChainsQueryOptions({
      query: {
        organizationId: businessContext.organizationId,
        environmentId: businessContext.environmentId,
        status: optionalText(chainFilters.status),
        startedBy: optionalText(chainFilters.startedBy),
        sourceService: optionalText(chainFilters.sourceService),
        documentType: optionalText(chainFilters.documentType),
        documentId: optionalText(chainFilters.documentId),
        ...chainOrder.sortQuery.value,
        skip: chainFilters.skip,
        take: chainFilters.take,
      },
    }),
    enabled: hasBusinessContext(businessContext),
  }))

  const runningChainQuery = useQuery(() => ({
    ...listBusinessConsoleApprovalChainsQueryOptions({
      query: {
        organizationId: businessContext.organizationId,
        environmentId: businessContext.environmentId,
        status: 'pending',
        skip: 0,
        take: 1,
      },
    }),
    enabled: hasBusinessContext(businessContext),
  }))

  const taskQuery = useQuery(() => ({
    ...listBusinessConsoleApprovalTasksQueryOptions({
      query: {
        organizationId: businessContext.organizationId,
        environmentId: businessContext.environmentId,
        actorType: actor.value.actorType,
        actorRef: actor.value.actorRef,
        ...taskOrder.sortQuery.value,
        documentId: optionalText(taskFilters.documentId),
        documentType: optionalText(taskFilters.documentType),
        skip: taskFilters.skip,
        take: taskFilters.take,
      },
    }),
    enabled: hasBusinessContext(businessContext),
  }))

  const decisionQuery = useQuery(() => ({
    ...listBusinessConsoleApprovalDecisionsQueryOptions({
      query: {
        organizationId: businessContext.organizationId,
        environmentId: businessContext.environmentId,
        chainId: optionalText(decisionFilters.chainId),
        actorType: optionalText(decisionFilters.actorType),
        actorRef: optionalText(decisionFilters.actorRef),
        decision: optionalText(decisionFilters.decision),
        documentType: optionalText(decisionFilters.documentType),
        documentId: optionalText(decisionFilters.documentId),
        ...decisionOrder.sortQuery.value,
        skip: decisionFilters.skip,
        take: decisionFilters.take,
      },
    }),
    enabled: hasBusinessContext(businessContext),
  }))

  const delegationQuery = useQuery(() => ({
    ...listBusinessConsoleApprovalDelegationsQueryOptions({
      query: {
        organizationId: businessContext.organizationId,
        environmentId: businessContext.environmentId,
        status: optionalText(delegationFilters.status),
        delegatorActorRef: optionalText(delegationFilters.delegatorActorRef),
        delegateActorRef: optionalText(delegationFilters.delegateActorRef),
        documentType: optionalText(delegationFilters.documentType),
        ...delegationOrder.sortQuery.value,
        skip: delegationFilters.skip,
        take: delegationFilters.take,
      },
    }),
    enabled: hasBusinessContext(businessContext),
  }))

  const chainDetailQuery = useQuery(() => ({
    ...getBusinessConsoleApprovalChainQueryOptions({
      path: { chainId: chainDetailSelection.chainId },
      query: {
        organizationId: businessContext.organizationId,
        environmentId: businessContext.environmentId,
      },
    }),
    enabled: hasBusinessContext(businessContext) && chainDetailSelection.chainId.trim().length > 0,
  }))

  const invalidateApprovalQueries = () =>
    queryCache.invalidateQueries({ predicate: isApprovalQuery })

  const resolveMutation = useMutation({
    ...resolveBusinessConsoleApprovalStepMutationOptions(),
    onSuccess() {
      void invalidateApprovalQueries().catch(ignoreBackgroundError)
    },
  })
  const templateMutation = useMutation({
    ...createOrUpdateBusinessConsoleApprovalTemplateMutationOptions(),
    onSuccess() {
      void invalidateApprovalQueries().catch(ignoreBackgroundError)
    },
  })
  const createDelegationMutation = useMutation({
    ...createBusinessConsoleApprovalDelegationMutationOptions(),
    onSuccess() {
      void invalidateApprovalQueries().catch(ignoreBackgroundError)
    },
  })
  const revokeDelegationMutation = useMutation({
    ...revokeBusinessConsoleApprovalDelegationMutationOptions(),
    onSuccess() {
      void invalidateApprovalQueries().catch(ignoreBackgroundError)
    },
  })
  const startChainMutation = useMutation({
    ...startBusinessConsoleApprovalChainMutationOptions(),
    onSuccess() {
      void invalidateApprovalQueries().catch(ignoreBackgroundError)
    },
  })

  return {
    /**
     * 业务上下文是否就绪 = 五张读面查询是否真的发出去了。
     * 未就绪时 `enabled:false`，pinia-colada 的 `asyncStatus` 停在 `idle`，`isLoading`
     * 为 **false**——页面只看 pending/error 会把「压根没查」当成「查过了、是 0」。
     */
    contextReady: computed(() => hasBusinessContext(businessContext)),
    chainDetail: computed(() =>
      unwrapData(chainDetailQuery.data.value as BusinessConsoleApprovalChainEnvelope | undefined),
    ),
    chainDetailError: chainDetailQuery.error,
    chainDetailPending: chainDetailQuery.isLoading,
    chainDetailSelection,
    chainFilters,
    chainSorts: chainOrder.sorts,
    chainQueryFilters,
    chainStateFilter,
    chains: computed<BusinessConsoleApprovalChainItem[]>(() =>
      unwrapItems(chainQuery.data.value as BusinessConsoleApprovalChainListEnvelope | undefined),
    ),
    chainsError: chainQuery.error,
    chainsPending: chainQuery.isLoading,
    chainsTotal: computed(() =>
      unwrapTotal(chainQuery.data.value as BusinessConsoleApprovalChainListEnvelope | undefined),
    ),
    runningChainsTotal: computed(() =>
      unwrapTotal(
        runningChainQuery.data.value as BusinessConsoleApprovalChainListEnvelope | undefined,
      ),
    ),
    runningChainsPending: runningChainQuery.isLoading,
    runningChainsError: runningChainQuery.error,
    createDelegation: (payload: ApprovalDelegationPayload) =>
      createDelegationMutation.mutateAsync({
        body: {
          organizationId: businessContext.organizationId,
          environmentId: businessContext.environmentId,
          delegatorActorType: payload.delegatorActorType,
          delegatorActorRef: payload.delegatorActorRef,
          delegateActorType: payload.delegateActorType,
          delegateActorRef: payload.delegateActorRef,
          documentType: optionalNullableText(payload.documentType),
          effectiveFromUtc: optionalText(payload.effectiveFromUtc),
          effectiveToUtc: optionalText(payload.effectiveToUtc),
          reason: optionalNullableText(payload.reason),
          createdBy: actor.value.actorRef,
        },
      }),
    createDelegationError: createDelegationMutation.error,
    createDelegationPending: createDelegationMutation.isLoading,
    decisionFilters,
    decisionSorts: decisionOrder.sorts,
    decisionStateFilter,
    decisionQueryFilters,
    decisions: computed<BusinessConsoleApprovalDecisionListItem[]>(() =>
      unwrapItems(
        decisionQuery.data.value as BusinessConsoleApprovalDecisionListEnvelope | undefined,
      ),
    ),
    decisionsError: decisionQuery.error,
    decisionsPending: decisionQuery.isLoading,
    decisionsTotal: computed(() =>
      unwrapTotal(
        decisionQuery.data.value as BusinessConsoleApprovalDecisionListEnvelope | undefined,
      ),
    ),
    delegationFilters,
    delegationSorts: delegationOrder.sorts,
    delegationStateFilter,
    delegationQueryFilters,
    delegations: computed<BusinessConsoleApprovalDelegationItem[]>(() =>
      unwrapItems(
        delegationQuery.data.value as BusinessConsoleApprovalDelegationListEnvelope | undefined,
      ),
    ),
    delegationsError: delegationQuery.error,
    delegationsPending: delegationQuery.isLoading,
    delegationsTotal: computed(() =>
      unwrapTotal(
        delegationQuery.data.value as BusinessConsoleApprovalDelegationListEnvelope | undefined,
      ),
    ),
    refreshAll: async () => {
      if (!hasBusinessContext(businessContext)) {
        return
      }

      await Promise.all([
        templateQuery.refetch(),
        chainQuery.refetch(),
        runningChainQuery.refetch(),
        taskQuery.refetch(),
        decisionQuery.refetch(),
        delegationQuery.refetch(),
      ])
    },
    resolveTask: (payload: ApprovalDecisionPayload) =>
      resolveMutation.mutateAsync({
        path: { chainId: payload.chainId, stepNo: payload.stepNo },
        body: {
          organizationId: businessContext.organizationId,
          environmentId: businessContext.environmentId,
          actorType: actor.value.actorType,
          actorRef: actor.value.actorRef,
          decision: payload.decision,
          targetStepId: payload.targetStepId,
          comment: optionalNullableText(payload.comment),
        },
      }),
    resolveTaskError: resolveMutation.error,
    resolveTaskPending: resolveMutation.isLoading,
    revokeDelegation: (delegationId: string) =>
      revokeDelegationMutation.mutateAsync({
        path: { delegationId },
        query: {
          organizationId: businessContext.organizationId,
          environmentId: businessContext.environmentId,
        },
        body: { revokedBy: actor.value.actorRef },
      }),
    revokeDelegationError: revokeDelegationMutation.error,
    revokeDelegationPending: revokeDelegationMutation.isLoading,
    startChain: async (payload: ApprovalStartChainPayload) => {
      const result = await startChainMutation.mutateAsync({
        body: {
          organizationId: businessContext.organizationId,
          environmentId: businessContext.environmentId,
          templateCode: payload.templateCode.trim(),
          sourceService: payload.sourceService.trim(),
          documentType: payload.documentType.trim(),
          documentId: payload.documentId.trim(),
          documentLineId: optionalNullableText(payload.documentLineId),
        },
      })
      return result as BusinessConsoleStartApprovalChainEnvelope
    },
    startChainError: startChainMutation.error,
    startChainPending: startChainMutation.isLoading,
    saveTemplate: (payload: ApprovalTemplatePayload) =>
      templateMutation.mutateAsync({
        body: {
          organizationId: businessContext.organizationId,
          environmentId: businessContext.environmentId,
          templateCode: payload.templateCode,
          documentType: payload.documentType,
          version: payload.version,
          isActive: payload.isActive,
          steps: payload.steps,
          createOnly: payload.createOnly,
        },
      }),
    saveTemplateError: templateMutation.error,
    saveTemplatePending: templateMutation.isLoading,
    taskFilters,
    taskSorts: taskOrder.sorts,
    taskQueryFilters,
    tasks: computed<BusinessConsoleApprovalTaskItem[]>(() =>
      unwrapItems(taskQuery.data.value as BusinessConsoleApprovalTaskListEnvelope | undefined),
    ),
    tasksError: taskQuery.error,
    tasksPending: taskQuery.isLoading,
    tasksTotal: computed(() =>
      unwrapTotal(taskQuery.data.value as BusinessConsoleApprovalTaskListEnvelope | undefined),
    ),
    templateFilters,
    templateSorts: templateOrder.sorts,
    templateStateFilter,
    templateQueryFilters,
    templates: computed<BusinessConsoleApprovalTemplateItem[]>(() =>
      unwrapItems(
        templateQuery.data.value as BusinessConsoleApprovalTemplateListEnvelope | undefined,
      ),
    ),
    templatesError: templateQuery.error,
    templatesPending: templateQuery.isLoading,
    templatesTotal: computed(() =>
      unwrapTotal(
        templateQuery.data.value as BusinessConsoleApprovalTemplateListEnvelope | undefined,
      ),
    ),
  }
}
