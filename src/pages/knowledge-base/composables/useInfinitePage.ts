import type { Ref } from "vue"
import type { Page } from "../types"
import { ElMessage } from "element-plus"
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue"

/** Tab 内的列表按页追加；筛选改变时废弃旧请求，从第一页重新加载。 */
export function useInfinitePage<T>(root: Ref<HTMLElement | undefined>, fetchPage: (page: number) => Promise<Page<T>>) {
  const items = ref<T[]>([]) as Ref<T[]>
  const total = ref(0)
  const currentPage = ref(1)
  const hasMore = ref(false)
  const loading = ref(false)
  const loadingMore = ref(false)
  let scrollHost: HTMLElement | null = null
  let requestId = 0

  function checkScroll() {
    if (scrollHost && !loading.value && !loadingMore.value && hasMore.value && scrollHost.scrollTop + scrollHost.clientHeight >= scrollHost.scrollHeight - 120) void loadMore()
  }

  async function loadMore() {
    if (!hasMore.value || loadingMore.value) return
    const current = requestId
    loadingMore.value = true
    try {
      const page = await fetchPage(currentPage.value + 1)
      if (current !== requestId) return
      items.value.push(...page.items)
      currentPage.value = page.page
      hasMore.value = page.hasMore
    } catch (error) { if (current === requestId) ElMessage.error((error as Error).message) } finally {
      if (current === requestId) {
        loadingMore.value = false
        nextTick(checkScroll)
      }
    }
  }

  async function refresh() {
    const current = ++requestId
    items.value = []
    total.value = 0
    currentPage.value = 1
    hasMore.value = false
    loadingMore.value = false
    if (scrollHost) scrollHost.scrollTop = 0
    loading.value = true
    try {
      const page = await fetchPage(1)
      if (current !== requestId) return
      items.value = page.items
      total.value = page.total
      currentPage.value = page.page
      hasMore.value = page.hasMore
    } catch (error) { if (current === requestId) ElMessage.error((error as Error).message) } finally {
      if (current === requestId) {
        loading.value = false
        nextTick(checkScroll)
      }
    }
  }

  onMounted(() => {
    scrollHost = root.value?.closest<HTMLElement>(".kb-tabs__content") ?? null
    scrollHost?.addEventListener("scroll", checkScroll, { passive: true })
    nextTick(checkScroll)
  })
  onBeforeUnmount(() => scrollHost?.removeEventListener("scroll", checkScroll))

  return { items, total, currentPage, hasMore, loading, loadingMore, refresh }
}
