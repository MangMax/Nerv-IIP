import type { TaskDragPayload } from '../engine/engine'
import type { ScheduleModel, ScheduleTask } from './types'

export function assignedResource(
  model: ScheduleModel,
  task: ScheduleTask,
  resourceId: string,
  lane?: TaskDragPayload['destinationLane'],
  savedWorkCenterId?: string,
): Pick<ScheduleTask, 'resourceId' | 'workCenterId' | 'dimensions'> {
  const targetCenterId = lane?.key === 'workCenter' ? lane.id : savedWorkCenterId
  const destination =
    task.resourceId === resourceId && (!targetCenterId || task.workCenterId === targetCenterId)
      ? task
      : model.tasks.find(
          (candidate) =>
            candidate.type === 'operation' &&
            !candidate.blockKind &&
            candidate.resourceId === resourceId &&
            (!targetCenterId || candidate.workCenterId === targetCenterId),
        )
  const workCenterId =
    targetCenterId ??
    model.validationContext?.resources.find((resource) => resource.resourceId === resourceId)
      ?.workCenterId ??
    destination?.workCenterId
  const dimensions = { ...task.dimensions }
  for (const key of ['workCenter', 'workshop', 'productionLine', 'device', 'resource']) {
    delete dimensions[key]
    if (destination?.dimensions?.[key]) dimensions[key] = destination.dimensions[key]
  }
  if (workCenterId && dimensions.workCenter?.id !== workCenterId)
    dimensions.workCenter = { id: workCenterId, label: workCenterId }
  if (task.dimensions?.device || destination?.dimensions?.device || lane?.key === 'device')
    dimensions.device =
      dimensions.device?.id === resourceId
        ? dimensions.device
        : { id: resourceId, label: resourceId }
  if (task.dimensions?.resource || destination?.dimensions?.resource)
    dimensions.resource =
      dimensions.resource?.id === resourceId
        ? dimensions.resource
        : { id: resourceId, label: resourceId }
  if (lane) dimensions[lane.key] = { id: lane.id, label: lane.label }
  for (const [key, value] of Object.entries(dimensions)) {
    const directory = model.groupValues?.[key]?.find((entry) => entry.id === value.id)
    const resource =
      key === 'device' || key === 'resource' || key === 'workCenter'
        ? model.resources.find((entry) => entry.id === value.id)
        : undefined
    const label =
      [directory?.label, value.label, resource?.text].find((name) => name && name !== value.id) ??
      value.id
    dimensions[key] = { id: value.id, label }
  }
  return { resourceId, workCenterId, dimensions }
}
