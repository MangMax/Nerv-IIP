import type { BusinessConsoleEngineeringDocumentItem } from '@nerv-iip/api-client'
import { downloadBlob, readSopFileContent, type BusinessScopeLike } from '@nerv-iip/business-core'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { notifyError } from '@/utils/notify'

const previewTypes = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'text/plain',
])

export function useEngineeringDocumentPreview(
  scope: BusinessScopeLike,
  fetchDocumentDetail: (
    documentNumber: string,
    revision: string,
  ) => Promise<BusinessConsoleEngineeringDocumentItem | undefined>,
) {
  let viewGeneration = 0
  const viewOpen = shallowRef(false)
  const viewTarget = shallowRef<BusinessConsoleEngineeringDocumentItem | null>(null)
  const detailPending = ref(false)
  const fileOpening = ref(false)
  const fileFailed = ref(false)
  const openedFileUrl = ref('')
  const previewType = computed(() => {
    const type = viewTarget.value?.contentType?.split(';')[0]?.trim().toLowerCase()
    return type && previewTypes.has(type) ? type : undefined
  })

  function clearPreview() {
    if (openedFileUrl.value) URL.revokeObjectURL(openedFileUrl.value)
    openedFileUrl.value = ''
  }

  onBeforeUnmount(() => {
    viewGeneration += 1
    clearPreview()
  })

  async function openFile(mode: 'preview' | 'download') {
    const target = viewTarget.value
    if (!target?.fileId || fileOpening.value) return
    const generation = viewGeneration
    const type = mode === 'preview' ? previewType.value : undefined
    fileOpening.value = true
    fileFailed.value = false
    if (type) clearPreview()
    try {
      const blob = await readSopFileContent(target.fileId, {
        organizationId: scope.organizationId,
        environmentId: scope.environmentId,
      })
      if (generation !== viewGeneration || !viewOpen.value || viewTarget.value !== target) return
      if (type) {
        openedFileUrl.value = URL.createObjectURL(blob.slice(0, blob.size, type))
      } else {
        downloadBlob(blob, target.fileName || '工程文档')
      }
    } catch (error) {
      if (generation !== viewGeneration) return
      fileFailed.value = true
      notifyError(error, '打开附件失败，请重试。')
    } finally {
      if (generation === viewGeneration) fileOpening.value = false
    }
  }
  watch(
    viewOpen,
    (open) => {
      if (!open) {
        viewGeneration += 1
        fileOpening.value = false
        clearPreview()
      }
    },
    { flush: 'sync' },
  )
  async function openView(row: BusinessConsoleEngineeringDocumentItem) {
    const generation = ++viewGeneration
    fileOpening.value = false
    fileFailed.value = false
    clearPreview()
    detailPending.value = false
    viewTarget.value = row
    viewOpen.value = true
    if (!row.documentNumber || !row.revision) return
    detailPending.value = true
    try {
      const detail = await fetchDocumentDetail(row.documentNumber, row.revision)
      if (detail && generation === viewGeneration && viewOpen.value) viewTarget.value = detail
    } catch (error) {
      // 结果一律 toast；列表行数据仍可展示，不在抽屉里留常驻错误条。
      if (generation === viewGeneration) notifyError(error, '加载文档明细失败，请稍后重试。')
    } finally {
      if (generation === viewGeneration) detailPending.value = false
    }
  }

  return {
    viewOpen,
    viewTarget,
    detailPending,
    fileOpening,
    fileFailed,
    openedFileUrl,
    previewType,
    openFile,
    openView,
  }
}
