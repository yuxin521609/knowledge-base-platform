import type { DocumentRecord } from "./types"
import { onBeforeUnmount, ref } from "vue"
import { getDocument, getDocuments } from "./api"
import { errorText } from "./http"

/** 从当前身份可见材料恢复候选，不把检索卡片或本机回执当作全量待审列表。 */
export function useKnowledgeReview(enabled: boolean) {
  const documents = ref<DocumentRecord[]>([])
  const loading = ref(false)
  const error = ref("")
  let sequence = 0
  let alive = true
  function update(doc: DocumentRecord) {
    const index = documents.value.findIndex(item => item.id === doc.id)
    if (index >= 0) documents.value[index] = doc
  }
  async function load() {
    if (!enabled) return
    const current = ++sequence
    loading.value = true
    error.value = ""
    documents.value = []
    try {
      const summaries = (await getDocuments()).items.filter(doc => ["review", "published"].includes(doc.state))
      const loaded: DocumentRecord[] = []
      const failures: string[] = []
      // 每次最多四个详情查询，单份材料失败不丢弃其它已成功读取的记录。
      for (let index = 0; index < summaries.length; index += 4) {
        if (!alive || current !== sequence) return
        const batch = summaries.slice(index, index + 4)
        const responses = await Promise.allSettled(batch.map(doc => getDocument(doc.id)))
        responses.forEach((response, offset) => {
          if (response.status === "fulfilled") loaded.push(response.value)
          else failures.push(`${batch[offset].filename}：${errorText(response.reason)}`)
        })
      }
      if (alive && current === sequence) {
        documents.value = loaded
        error.value = failures.length ? `部分材料读取失败：${failures.join("；")}` : ""
      }
    } catch (reason) {
      if (alive && current === sequence) error.value = errorText(reason)
    } finally {
      if (alive && current === sequence) loading.value = false
    }
  }
  onBeforeUnmount(() => {
    alive = false
    sequence++
  })
  return { documents, loading, error, load, update }
}
