import type { Ref } from "vue"
import type { Page } from "../types"
import { ElMessage } from "element-plus"
import { ref } from "vue"

/** Tab 列表按页请求，旧请求返回时不覆盖新页。 */
export function useInfinitePage<T>(root: Ref<HTMLElement | undefined>, fetchPage: (page: number) => Promise<Page<T>>) {
  const items = ref<T[]>([]) as Ref<T[]>
  const total = ref(0)
  const currentPage = ref(1)
  const loading = ref(false)
  let requestId = 0

  async function loadPage(pageNumber: number) {
    const current = ++requestId
    items.value = []
    if (root.value) root.value.scrollTop = 0
    loading.value = true
    try {
      const page = await fetchPage(pageNumber)
      if (current !== requestId) return
      items.value = page.items
      total.value = page.total
      currentPage.value = page.page
    } catch (error) { if (current === requestId) ElMessage.error((error as Error).message) } finally {
      if (current === requestId) loading.value = false
    }
  }

  const refresh = () => loadPage(1)
  return { items, total, currentPage, loading, loadPage, refresh }
}
