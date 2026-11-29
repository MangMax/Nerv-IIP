<script setup lang="ts">
import type { InstanceListItem } from '@nerv-iip/api-client'
import type { NvDataTableColumn } from '@nerv-iip/ui'
import { Button, NvDataTable, NvStatusBadge } from '@nerv-iip/ui'
import { EyeIcon, RotateCwIcon } from '@lucide/vue'
import ConfirmAction from './ConfirmAction.vue'
import { instanceStatusLabel, instanceTone } from './instanceStatus'

const props = defineProps<{
  instances: InstanceListItem[]
  pending?: boolean
  organizationId?: string | null
  environmentId?: string | null
  canRestart?: boolean
  restartError?: string
  restartPending?: boolean
  selectedInstanceKey?: string
}>()

const emit = defineEmits<{
  restartInstance: [instanceKey: string, close: () => void]
  selectInstance: [instanceKey: string]
}>()

type InstanceRow = InstanceListItem

const columns: NvDataTableColumn<InstanceRow>[] = [
  {
    key: 'app',
    header: '应用',
    accessor: (r) => r.applicationName ?? r.applicationKey ?? '未知应用',
  },
  {
    key: 'instance',
    header: '实例',
    accessor: (r) => r.instanceName ?? r.instanceKey ?? '未知实例',
  },
  { key: 'node', header: '节点', accessor: (r) => r.nodeName ?? r.nodeKey ?? '未分配' },
  {
    key: 'reportedStatus',
    header: '状态',
    width: 'w-24',
    filter: 'enum',
    accessor: (row) => instanceStatusLabel(row.reportedStatus),
  },
  {
    key: 'healthStatus',
    header: '健康',
    width: 'w-24',
    filter: 'enum',
    accessor: (row) => instanceStatusLabel(row.healthStatus),
  },
  { key: 'actions', header: '操作', align: 'end', width: 'w-24' },
]

function instanceLabel(instance: InstanceListItem) {
  return instance.instanceName ?? instance.instanceKey ?? '未知实例'
}

function rowKey(instance: InstanceListItem) {
  return instance.instanceKey ?? instance.instanceName ?? instance.applicationKey ?? '未知实例'
}
</script>

<template>
  <NvDataTable
    :pagination="false"
    :searchable="false"
    preference-key="console.console.instance-table"
    :columns="columns"
    :rows="props.instances"
    :row-key="rowKey"
    :loading="props.pending"
    empty-message="该环境暂无实例。"
  >
    <template #cell-app="{ row }">
      <div class="flex flex-col gap-0.5">
        <span class="truncate font-semibold" :title="row.applicationName ?? row.applicationKey">{{
          row.applicationName ?? row.applicationKey ?? '未知应用'
        }}</span>
        <span class="truncate text-xs text-muted-foreground" :title="row.version">{{
          row.version ?? '无版本'
        }}</span>
      </div>
    </template>
    <template #cell-reportedStatus="{ row }">
      <NvStatusBadge
        :label="instanceStatusLabel(row.reportedStatus)"
        :tone="instanceTone(row.reportedStatus)"
      />
    </template>
    <template #cell-healthStatus="{ row }">
      <NvStatusBadge
        :label="instanceStatusLabel(row.healthStatus)"
        :tone="instanceTone(row.healthStatus)"
      />
    </template>
    <template #cell-actions="{ row }">
      <div class="flex items-center justify-end gap-1">
        <Button
          size="icon"
          class="size-8"
          type="button"
          variant="ghost"
          :title="`查看 ${instanceLabel(row)}`"
          :aria-label="`查看 ${instanceLabel(row)}`"
          :aria-current="row.instanceKey === props.selectedInstanceKey ? 'true' : undefined"
          :disabled="!row.instanceKey"
          @click="row.instanceKey && emit('selectInstance', row.instanceKey)"
        >
          <EyeIcon aria-hidden="true" />
        </Button>
        <ConfirmAction
          v-if="props.canRestart && organizationId && environmentId"
          :key="JSON.stringify([organizationId, environmentId, row.instanceKey])"
          title="重启实例"
          action="确认重启"
          :disabled="props.restartPending || !row.instanceKey"
          :pending="props.restartPending"
          :error="props.restartError"
          @confirm="(close) => row.instanceKey && emit('restartInstance', row.instanceKey, close)"
        >
          <Button
            size="icon"
            class="size-8"
            type="button"
            variant="ghost"
            :title="`重启 ${instanceLabel(row)}`"
            :aria-label="`重启 ${instanceLabel(row)}`"
            :disabled="props.restartPending || !row.instanceKey"
          >
            <RotateCwIcon aria-hidden="true" />
          </Button>
          <template #description
            >重启 {{ instanceLabel(row) }}（{{ row.instanceKey }}）。组织 {{ organizationId }}，环境
            {{ environmentId }}。</template
          >
        </ConfirmAction>
      </div>
    </template>
  </NvDataTable>
</template>
