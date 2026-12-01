/** 表单日历日期按设备本地零点转换，偏移按日历天计算。 */
export function localMidnightIso(value: string, dayOffset: number) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year!, month! - 1, day! + dayOffset).toISOString()
}

/** Date 转回 datetime-local 控件的分钟值。 */
export function toLocalDateTimeInput(date: Date) {
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}
