import { describe, expect, it } from 'vitest'
import { factoryTimeInput, factoryTimeInstant } from './schedulingFactoryTime'

describe('factory time editing (#4448)', () => {
  it('shows Shanghai wall time and preserves the exact no-op instant', () => {
    const original = '2026-10-13T19:25:29.123+08:00'
    expect(factoryTimeInput(original, 'Asia/Shanghai')).toBe('2026-10-13T19:25:29')
    expect(factoryTimeInstant('2026-10-13T19:25:29', 'Asia/Shanghai', original)).toBe(original)
    expect(factoryTimeInstant('2026-10-13T20:25:29', 'Asia/Shanghai', original)).toBe(
      '2026-10-13T12:25:29.123Z',
    )
  })
  it('uses the configured factory rather than the browser timezone', () => {
    expect(factoryTimeInput('2026-10-13T11:25:29Z', 'UTC')).toBe('2026-10-13T11:25:29')
    expect(factoryTimeInstant('2026-10-13T12:25:29', 'UTC', '2026-10-13T11:25:29Z')).toBe(
      '2026-10-13T12:25:29.000Z',
    )
  })
  it('refuses missing/invalid zones and nonexistent or ambiguous wall times', () => {
    expect(factoryTimeInput('2026-10-13T11:25:29Z', '')).toBe('')
    expect(factoryTimeInstant('2026-10-13T12:25:29', 'invalid', '')).toBeUndefined()
    expect(factoryTimeInstant('2026-03-08T02:30:00', 'America/New_York', '')).toBeUndefined()
    expect(factoryTimeInstant('2026-11-01T01:30:00', 'America/New_York', '')).toBeUndefined()
  })
  it('preserves either occurrence of a repeated wall time when it was not edited', () => {
    for (const offset of ['-04:00', '-05:00']) {
      const original = `2026-11-01T01:30:00.1234567${offset}`
      expect(factoryTimeInstant('2026-11-01T01:30', 'America/New_York', original)).toBe(original)
    }
  })

  it('keeps fractional seconds before the epoch and historical offsets with seconds', () => {
    expect(
      factoryTimeInstant('1971-01-01T00:00', 'Africa/Monrovia', '1960-01-02T12:00:00.765Z'),
    ).toBe('1971-01-01T00:44:30.765Z')
  })

  it('rejects invalid calendar fields and non-hour daylight saving transitions', () => {
    for (const wall of [
      '2026-02-29T00:00',
      '2026-03-00T08:30',
      '2026-03-25T24:00',
      '2026-01-01T00:00:60',
    ]) {
      expect(factoryTimeInstant(wall, 'UTC', '')).toBeUndefined()
    }
    expect(factoryTimeInstant('0099-04-02T15:00', 'UTC', '')).toBeUndefined()
    expect(factoryTimeInstant('2026-04-05T01:45', 'Australia/Lord_Howe', '')).toBeUndefined()
    expect(factoryTimeInstant('2026-10-04T02:15', 'Australia/Lord_Howe', '')).toBeUndefined()
  })
})
