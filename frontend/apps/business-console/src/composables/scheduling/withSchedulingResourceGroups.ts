import type { ScheduleModel } from '@nerv-iip/scheduling'

type ResolveName = (id: string) => string | undefined

/** 以所选方案为范围，保留空闲设备、仅有时间块的设备以及按中心排程的旧方案。 */
export function withSchedulingResourceGroups(
  model: ScheduleModel,
  resolveDevice: ResolveName,
  resolveWorkCenter: ResolveName,
): ScheduleModel {
  const directory = new Map(model.resources.map((resource) => [resource.id, resource]))
  const ids = new Set([
    ...directory.keys(),
    ...(model.validationContext?.resources.map((resource) => resource.resourceId) ?? []),
    ...model.loads.map((load) => load.resourceId),
    ...model.tasks.map((task) => task.resourceId),
  ])
  const resources = [...ids]
    .filter((id): id is string => Boolean(id))
    .map((id) => {
      const existing = directory.get(id)
      const text =
        resolveDevice(id) ??
        (existing?.text !== id ? existing?.text : undefined) ??
        resolveWorkCenter(id) ??
        id
      return { ...existing, id, text }
    })
  const values = resources.map(({ id, text }) => ({ id, label: text }))
  const byId = new Map(values.map((value) => [value.id, value]))
  return {
    ...model,
    resources,
    groupDimensions: [
      ...(model.groupDimensions?.length
        ? model.groupDimensions
        : [{ key: 'workCenter', label: '工作中心' }]
      ).filter((group) => group.key !== 'resource'),
      { key: 'resource', label: '设备 / 资源' },
    ],
    groupValues: { ...model.groupValues, resource: values },
    tasks: model.tasks.map((task) => {
      const resource = task.resourceId && byId.get(task.resourceId)
      return resource ? { ...task, dimensions: { ...task.dimensions, resource } } : task
    }),
  }
}
