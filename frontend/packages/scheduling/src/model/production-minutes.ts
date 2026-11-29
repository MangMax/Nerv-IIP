import type { ScheduleTask } from './types'

/** 实际生产段的时长；跨班休息、准备时间和利用率折算均不算工序工时。 */
export function productionMinutes(task: ScheduleTask) {
  const segments = task.segments?.length ? task.segments : [task]
  return segments.reduce((sum, segment) => {
    const duration = Date.parse(segment.endUtc) - Date.parse(segment.startUtc)
    return sum + (Number.isFinite(duration) && duration > 0 ? duration / 60_000 : 0)
  }, 0)
}
