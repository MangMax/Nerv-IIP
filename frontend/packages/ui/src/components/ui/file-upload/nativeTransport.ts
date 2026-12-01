import type { FileUploadSession, FileUploadTransportContext } from './types'

const tusVersion = '1.0.0'
const defaultChunkSizeBytes = 1024 * 1024

export async function uploadWithNativeFileStorageTransport(context: FileUploadTransportContext) {
  if (isTusSession(context.session)) {
    await uploadWithTus(context)
    return
  }

  if (isServerProxySession(context.session)) {
    await uploadWithServerProxy(context)
    return
  }

  throw new Error(`Unsupported upload provider: ${context.session.provider}`)
}

async function uploadWithTus({ file, session, onProgress, signal }: FileUploadTransportContext) {
  const head = await fetch(session.upload.url, {
    method: 'HEAD',
    headers: { ...session.upload.headers, 'Tus-Resumable': tusVersion },
    signal,
  })
  if (!head.ok) throw new Error(toTusError(head.status))
  let offset = readTusOffset(head, 0, file.size) ?? 0
  onProgress(toProgress(offset, file.size))

  while (offset < file.size) {
    const chunk = file.slice(offset, Math.min(offset + defaultChunkSizeBytes, file.size))
    const response = await fetch(session.upload.url, {
      method: 'PATCH',
      headers: {
        ...session.upload.headers,
        'Tus-Resumable': tusVersion,
        'Upload-Offset': String(offset),
        'Content-Type': 'application/offset+octet-stream',
      },
      body: chunk,
      signal,
    })

    if (!response.ok) {
      throw new Error(toTusError(response.status))
    }

    // A successful PATCH can hide its response headers under CORS. The upload session
    // still requires successful completion before FileUpload publishes the file.
    const chunkEnd = offset + chunk.size
    offset = readTusOffset(response, offset + 1, chunkEnd) ?? chunkEnd
    onProgress(toProgress(offset, file.size))
  }
}

function readTusOffset(response: Response, min: number, max: number) {
  const raw = response.headers.get('Upload-Offset')
  if (raw === null) return undefined
  const offset = Number(raw)
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(offset) || offset < min || offset > max) {
    throw new Error('Invalid upload offset. Please retry the upload.')
  }
  return offset
}

async function uploadWithServerProxy({
  file,
  session,
  onProgress,
  signal,
}: FileUploadTransportContext) {
  const response = await fetch(session.upload.url, {
    method: 'PUT',
    headers: {
      ...session.upload.headers,
      'Content-Type': file.type || 'application/octet-stream',
    },
    body: file,
    signal,
  })

  if (!response.ok) {
    throw new Error(`Server-proxy upload failed with HTTP ${response.status}.`)
  }

  onProgress(100)
}

function isTusSession(session: FileUploadSession) {
  return session.uploadMode === 'tus' || session.provider === 'tus'
}

function isServerProxySession(session: FileUploadSession) {
  return session.uploadMode === 'server-proxy' || session.provider === 'server-proxy'
}

function toProgress(offset: number, size: number) {
  return size === 0 ? 100 : (offset / size) * 100
}

function toTusError(status: number) {
  if (status === 409) {
    return 'Upload offset changed. Please retry the upload.'
  }

  if (status === 412) {
    return 'Upload session is expired or not resumable.'
  }

  if (status === 413) {
    return 'Upload is larger than the session allows.'
  }

  if (status === 460) {
    return 'Upload checksum did not match.'
  }

  return `Upload failed with HTTP ${status}.`
}
