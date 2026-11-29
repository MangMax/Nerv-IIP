import type { ResolvedTimeScale } from '../../model/scale'
import type { ScheduleCalendar } from '../../model/types'
import { TimeIndex, type Span } from './layout'

export const HOUR = 3_600_000
export const DAY = 24 * HOUR
export const STEPS = { hour: HOUR, shift: 2 * HOUR, day: DAY, week: DAY, month: 7 * DAY }
export const SNAP = { hour: HOUR / 4, shift: HOUR / 2, day: HOUR / 2, week: HOUR, month: HOUR }
const WIDTHS = { hour: 64, shift: 48, day: 120, week: 55, month: 76 }

export function indexShifts(calendars: ScheduleCalendar[]) {
  const starts = new Map<number, { end: number; codes: Set<string> }>()
  for (const calendar of calendars) {
    for (const window of calendar.shiftWindows) {
      const start = Date.parse(window.startUtc)
      const end = Date.parse(window.endUtc)
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue
      const shift = starts.get(start) ?? { end, codes: new Set<string>() }
      shift.codes.add(window.shiftCode)
      shift.end = Math.max(shift.end, end)
      starts.set(start, shift)
    }
  }
  const shifts = Array.from(starts, ([start, shift]) => ({ start, ...shift })).sort(
    (a, b) => a.start - b.start,
  )
  for (let i = 1; i < shifts.length; i++) {
    shifts[i - 1].end = Math.min(shifts[i - 1].end, shifts[i].start)
  }
  return new TimeIndex(shifts)
}

export class Axis {
  readonly start: number
  readonly end: number
  readonly width: number
  readonly pixelsPerMs: number
  private format: Intl.DateTimeFormat

  constructor(
    range: Span,
    scale: ResolvedTimeScale,
    viewport: number,
    fit: boolean,
    zone: string,
    readonly gutter = 240,
  ) {
    this.format = new Intl.DateTimeFormat('sv-SE', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    this.start = this.floor(range.start, scale === 'hour' ? HOUR : DAY)
    this.end = Math.max(this.start + HOUR, range.end)
    const duration = this.end - this.start
    this.width = fit ? viewport : Math.max(viewport, (duration * WIDTHS[scale]) / STEPS[scale])
    this.pixelsPerMs = this.width / duration
  }

  x(time: number) {
    return (time - this.start) * this.pixelsPerMs
  }
  time(x: number) {
    return this.start + x / this.pixelsPerMs
  }

  private instant(wall: number, original: number) {
    let time = original + wall - this.wall(original)
    // Re-evaluate the offset at the boundary when a DST transition falls in between.
    const display = this.wall(time)
    if (display !== wall) time += wall - display
    return time - (time % 1000)
  }

  private wall(time: number) {
    return Date.parse(this.format.format(time).replace(' ', 'T') + 'Z')
  }

  floor(time: number, step: number) {
    const wall = this.wall(time)
    // Monday is the first day of the week.
    const origin = step === 7 * DAY ? 4 * DAY : 0
    return this.instant(Math.floor((wall - origin) / step) * step + origin, time)
  }

  *ticks(start: number, end: number, step: number, upper?: 'month' | 'year') {
    const first = start
    let time = this.floor(start, step)
    if (upper) {
      const date = new Date(this.wall(start))
      date.setUTCDate(1)
      date.setUTCHours(0, 0, 0, 0)
      if (upper === 'year') date.setUTCMonth(0)
      time = this.instant(date.getTime(), start)
    }
    while (time < end) {
      const wall = new Date(this.wall(time))
      if (upper === 'month') wall.setUTCMonth(wall.getUTCMonth() + 1)
      else if (upper === 'year') wall.setUTCFullYear(wall.getUTCFullYear() + 1)
      const next =
        step < DAY && !upper ? time + step : this.instant(wall.getTime() + (upper ? 0 : step), time)
      yield { time, start: Math.max(first, time), end: Math.min(end, next) }
      time = next
    }
  }
}
