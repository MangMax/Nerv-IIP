import { afterEach, expect, it, vi } from 'vitest'
import { uploadWithNativeFileStorageTransport } from './nativeTransport'
import type { FileUploadSession } from './types'

const session: FileUploadSession = {
  uploadSessionId: 'session',
  fileId: 'evidence',
  expiresAtUtc: '',
  uploadMode: 'tus',
  provider: 'tus',
  upload: { url: '/uploads/session', headers: {} },
}
const file = new File(['abcdef'], 'record.txt')

afterEach(() => vi.unstubAllGlobals())

function response(offset?: string) {
  return new Response(null, {
    status: 204,
    headers: offset === undefined ? {} : { 'Upload-Offset': offset },
  })
}

it('resumes from HEAD and advances once when the PATCH offset is not exposed', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(response('2'))
    .mockResolvedValueOnce(response())
    .mockRejectedValue(new Error('unexpected extra PATCH'))
  vi.stubGlobal('fetch', fetch)
  const progress = vi.fn()
  await uploadWithNativeFileStorageTransport({ file, session, onProgress: progress })
  const patch = fetch.mock.calls[1]![1]!
  expect(new Headers(patch.headers).get('Upload-Offset')).toBe('2')
  expect(await (patch.body as Blob).text()).toBe('cdef')
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(progress).toHaveBeenLastCalledWith(100)
})

it.each(['2', '1', '7', '1.5'])(
  'stops a PATCH with invalid acknowledged offset %s',
  async (ack) => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response('2'))
      .mockResolvedValueOnce(response(ack))
      .mockRejectedValue(new Error('unexpected extra PATCH'))
    vi.stubGlobal('fetch', fetch)
    await expect(
      uploadWithNativeFileStorageTransport({ file, session, onProgress: vi.fn() }),
    ).rejects.toThrow(/offset/i)
    expect(fetch).toHaveBeenCalledTimes(2)
  },
)

it.each(['-1', '7', 'bad'])(
  'rejects invalid resume offset %s before sending any bytes',
  async (start) => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response(start))
      .mockRejectedValue(new Error('unexpected PATCH'))
    vi.stubGlobal('fetch', fetch)
    await expect(
      uploadWithNativeFileStorageTransport({ file, session, onProgress: vi.fn() }),
    ).rejects.toThrow(/offset/i)
    expect(fetch).toHaveBeenCalledTimes(1)
  },
)

it('continues from a partially acknowledged chunk and publishes progress for the acknowledged bytes', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(response('0'))
    .mockResolvedValueOnce(response('4'))
    .mockResolvedValueOnce(response('6'))
  vi.stubGlobal('fetch', fetch)
  const progress = vi.fn()
  await uploadWithNativeFileStorageTransport({ file, session, onProgress: progress })
  const patches = fetch.mock.calls.slice(1).map(([, init]) => init!)
  expect(patches.map((patch) => new Headers(patch.headers).get('Upload-Offset'))).toEqual([
    '0',
    '4',
  ])
  expect(await Promise.all(patches.map((patch) => (patch.body as Blob).text()))).toEqual([
    'abcdef',
    'ef',
  ])
  expect(progress.mock.calls.map(([value]) => value)).toEqual([0, (4 / 6) * 100, 100])
})
