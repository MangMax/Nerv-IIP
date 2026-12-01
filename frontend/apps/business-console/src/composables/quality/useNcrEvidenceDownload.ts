import { downloadBusinessConsoleQualityEvidenceContent } from '@nerv-iip/api-client'
import { downloadBlob } from '@nerv-iip/business-core'
import { shallowRef } from 'vue'
import {
  hasBusinessContext,
  type BusinessContextFields,
} from '@/composables/shared/businessContextBinding'
import { notifyOperationFailure } from '@/utils/notify'

export function useNcrEvidenceDownload(scope: BusinessContextFields) {
  const evidenceDownloadPending = shallowRef(false)

  async function downloadNcrEvidence(fileId: string, index: number) {
    if (!hasBusinessContext(scope) || evidenceDownloadPending.value) return
    evidenceDownloadPending.value = true
    try {
      const { data, response } = await downloadBusinessConsoleQualityEvidenceContent({
        path: { fileId },
        query: {
          organizationId: scope.organizationId,
          environmentId: scope.environmentId,
        },
        parseAs: 'blob',
        throwOnError: true,
      })
      if (!data) throw new Error('未取得证据文件。')
      const disposition = response.headers.get('Content-Disposition')
      const encodedName = disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
      let fileName = `证据 ${index + 1}`
      if (encodedName) {
        try {
          fileName = decodeURIComponent(encodedName)
        } catch {
          // 文件名解析失败时仍可保存证据字节。
        }
      }
      downloadBlob(data, fileName)
    } catch (error) {
      notifyOperationFailure('证据下载失败', error, '证据下载失败，请稍后重试。')
    } finally {
      evidenceDownloadPending.value = false
    }
  }

  return { evidenceDownloadPending, downloadNcrEvidence }
}
