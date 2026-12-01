// A new tab needs longer to load its bytes than a save dialog needs to start a download.
function activateBlobLink(link: HTMLAnchorElement, blob: Blob, releaseAfterMs: number) {
  const url = URL.createObjectURL(blob)
  const revoke = URL.revokeObjectURL.bind(URL)
  try {
    link.href = url
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => revoke(url), releaseAfterMs)
  }
}

export function downloadBlob(blob: Blob, fileName: string) {
  const link = document.createElement('a')
  link.download = fileName
  activateBlobLink(link, blob, 1000)
}

export function openBlobInNewTab(blob: Blob) {
  const link = document.createElement('a')
  link.target = '_blank'
  link.rel = 'noopener'
  activateBlobLink(link, blob, 60_000)
}
