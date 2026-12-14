<script lang="ts" setup>
import type { DocumentView, RoleCode, UnitView } from "../types"
import { Document, Grid, TrendCharts } from "@element-plus/icons-vue"
import { useRouter } from "vue-router"
import { clientMode, downloadDocument, getDocumentKnowledgeUnits, getDocuments, getDocumentStatistics, getTaxonomy, mockDocuments, requestDocumentAccess, syncPublishedDocuments } from "../api"
import { documentView } from "../client/adapter"
import { getDocument as getClientDocument, previewDocument } from "../client/api"
import { documentStates, hostIdentity } from "../client/display"
import { errorText } from "../client/http"
import { useLibraryOptions } from "../client/useLibraryOptions"
import { useInfinitePage } from "../composables/useInfinitePage"
import { confirmAction } from "../confirm"
import { getOwnRegion } from "../role"

const props = defineProps<{ role: RoleCode, initialSource?: string }>()
const emit = defineEmits<{ changed: [] }>()
const router = useRouter()
const listRoot = ref<HTMLElement>()
const syncing = ref(false)
const downloading = ref(false)
const syncStorageKey = "knowledge-base-mock-sync-result"
// 同步结果在当前演示会话中保留，切换 Tab 后仍可看到反馈。
const syncResult = ref(mockDocuments ? sessionStorage.getItem(syncStorageKey) || "" : "")
const detail = ref<DocumentView>()
const detailUnits = ref<UnitView[]>([])
const previewText = ref("")
const detailMeta = computed(() => detail.value
  ? [
      ["来源", detail.value.source],
      ["类型", detail.value.type || "—"],
      ["库房", libraryLabel(detail.value.lib)],
      ["场景", detail.value.scene || "—"],
      ["上传人", uploader(detail.value)],
      ["上传时间", uploadedAt(detail.value)]
    ]
  : [])
const detailTag = computed(() => detail.value?.tags.find(tag => tag !== detail.value?.scene) || (!clientMode && mockDocuments ? ({ 外贸关税: "鞋服出口", 农业排灌: "沙地井灌", 高载能: "光伏治沙" } as Record<string, string>)[detail.value?.scene || ""] || "台风过境" : ""))
const detailPreview = computed(() => clientMode ? detail.value?.candidates.filter(item => item.status === "confirmed").slice(0, 3) || [] : detailUnits.value.length || detail.value?.locked || detail.value?.status !== "已抽取" ? [] : detail.value.candidates.slice(0, 3))
const detailPublishedCount = computed(() => clientMode ? detail.value?.extractedCount ?? "未提供" : detail.value?.locked || detail.value?.status === "待抽取" ? 0 : detail.value?.extractedCount ?? 0)
const search = ref("")
const appliedSearch = ref("")
const pageSize = ref(10)
const statistics = ref<{ documents: number, extracted: number, citations: number, byType: { type: string, count: number }[] }>()
const cards = computed(() => {
  if (clientMode) {
    return [
      { label: "已同步成果", value: "— 份", note: "暂无成果同步统计接口", icon: Document },
      { label: "抽出知识单元", value: "— 条", note: "暂无全量统计接口", icon: Grid },
      { label: "本月被引用", value: "— 次", note: "暂无引用统计接口", icon: TrendCharts }
    ]
  }
  if (!statistics.value) return []
  const typeText = statistics.value.byType.map(item => `${item.type}${item.count}条`).join("、") || "暂无分类数据"
  return [
    { label: "已同步成果", value: `${statistics.value.documents} 份`, note: "经验成果库已发布成果", icon: Document },
    { label: "抽出知识单元", value: `${statistics.value.extracted} 条`, note: typeText, icon: Grid },
    { label: "本月被引用", value: `${statistics.value.citations} 次`, note: "累计被引用次数", icon: TrendCharts }
  ]
})
const taxonomy = ref<Record<string, string[]>>({})
const taxonomyError = ref("")
const { options: clientLibraries, loading: librariesLoading, error: libraryError } = useLibraryOptions(clientMode)
const filters = reactive({ lib: "all", type: "all", source: clientMode ? "all" : props.initialSource || "all" })
const { items: docs, total, currentPage, loading, loadPage, refresh } = useInfinitePage(listRoot, async page =>
  (await getDocuments({ role: props.role, ...filters, keyword: appliedSearch.value, page, pageSize: pageSize.value })).data)
const ownLibrary = computed(() => clientMode ? hostIdentity().province : getOwnRegion()?.provinceName || ({ fj: "福建", qz: "福建", md: "蒙东", cf: "蒙东", hq: "通用库", ex: "" })[props.role])
const libraryOptions = computed<{ value: string, label: string }[]>(() => clientMode
  ? clientLibraries.value
  : [
      { value: "all", label: "全部" },
      { value: "pub", label: "通用库" },
      ...(props.role === "hq" || props.role === "ex" ? [] : [{ value: "mine" as const, label: "本省库" }]),
      { value: "other", label: "他省库" }
    ])
const sourceOptions = computed(() => clientMode ? [["all", "暂无筛选接口"]] : [["all", "全部"], ["本库上传", "本库上传"], ["经验成果库", "经验成果库同步"]])
function searchDocuments() {
  appliedSearch.value = search.value.trim()
  void refresh()
}
function changePageSize(size: number) {
  pageSize.value = size
  currentPage.value = 1
  void refresh()
}
function resetFilters() {
  filters.lib = "all"
  filters.source = "all"
  filters.type = "all"
  search.value = ""
  appliedSearch.value = ""
  void refresh()
}

async function loadStatistics() {
  if (clientMode) return
  try {
    statistics.value = (await getDocumentStatistics(props.role)).data
  } catch {
    statistics.value = undefined
  }
}

function libraryLabel(lib: string) {
  return lib === "通用库" ? "通用库" : `${lib}库${lib === ownLibrary.value ? "（本省）" : ""}`
}

function libraryTone(lib: string) {
  return lib === "通用库" ? "shared" : lib === ownLibrary.value ? "mine" : "other"
}

function uploadedAt(doc: DocumentView) {
  if (clientMode) return doc.uploadedAt || "—"
  const oldDates: Record<string, string> = { D1: "2026-11-05", D5: "2026-08-22", D6: "2026-05-30", D7: "2026-03-18", D8: "2025-12-10", D9: "2025-10-15", D10: "2026-06-03", D11: "2026-03-21" }
  const date = doc.uploadedAt || oldDates[doc.id] || doc.by.match(/\d{4}-\d{2}-\d{2}/)?.[0]
  return date || "—"
}

function uploader(doc: DocumentView) {
  return doc.by.replace(/\s*·\s*(?:\d{4}-\d{2}(?:-\d{2})?|\d{2}-\d{2})$/, "")
}

function documentBody(doc: DocumentView) {
  if (clientMode) return previewText.value || "正在加载正文…"
  // 原型用场景示例正文模拟预览；未授权的他省文档只展示目录提示。
  if (doc.locked) return "他省本地材料：目录可见，文件内容需授权后可查看。"
  if (!mockDocuments) return doc.hasFile ? "原文件按上传格式保存，可下载查看；下方展示抽取结果。" : "当前仅有文档目录和抽取记录，暂无可下载的原文件。"
  const focus: Record<string, string> = {
    月度运行分析: "本月全社会用电同比 +2.1%，较上月回落 3.4 个百分点。其中制造业用电同比 −1.8%，居民生活 +6.3%，第三产业 +4.0%。",
    迎峰度夏: "入夏以来最高负荷同比增长 4.8%，空调负荷占比约 34%。7—8 月持续高温期间，居民日电量多次刷新年内峰值。",
    外贸关税: "重点跟踪的纺织、鞋服、家电企业出口订单同比下降约 15%，部分企业将订单转移至东南亚。",
    农业排灌: "4 月以来降水偏少 42%，墒情低于 55% 的天数较常年多 6 天，机井普遍提前 9 天开机。",
    高载能: "高载能行业日电量连续 5 天低于近 30 天 P20 分位，负荷曲线平台整体下移，判定为限产而非计划检修。"
  }
  return `（原型示例正文，用于展示原文档内容）\n\n一、基本情况\n${focus[doc.scene] || "本期报告围绕用电态势、重点行业变化和影响因素开展分析。"}\n\n二、主要影响因素\n从需求侧看，工业生产节奏放缓与外贸订单回落是主要拖累；从气象侧看，气温较常年偏低，空调负荷贡献相应减少。\n\n三、后续关注\n持续跟踪重点企业订单、开工情况和极端天气影响，结合规则库与市场主体反馈研判下月用电增速。\n\n四、数据来源与说明\n本文为交互原型中的示例文本，非真实报告原文。`
}

async function openDetail(doc: DocumentView) {
  // 详情中的关联知识按文档名匹配，最多展示三条抽取结果。
  detail.value = doc
  detailUnits.value = []
  if (clientMode) {
    previewText.value = ""
    const responses = await Promise.allSettled([getClientDocument(doc.id), previewDocument(doc.id)])
    if (detail.value?.id !== doc.id) return
    if (responses[0].status === "fulfilled") detail.value = documentView(responses[0].value)
    else ElMessage.error(errorText(responses[0].reason))
    previewText.value = responses[1].status === "fulfilled" ? `${responses[1].value.text}${responses[1].value.truncated ? "\n（预览已截断，请下载原件）" : ""}` : errorText(responses[1].reason)
    return
  }
  if (!mockDocuments) return
  try {
    const units = (await getDocumentKnowledgeUnits(props.role)).data
    const stem = doc.name.replace(/\.[^.]+$/, "")
    detailUnits.value = doc.locked ? [] : units.filter(unit => unit.src.includes(doc.name) || unit.src.includes(stem)).slice(0, 3)
  } catch {
    detailUnits.value = []
  }
}

async function downloadFile(doc: DocumentView) {
  downloading.value = true
  try {
    const blob = await downloadDocument(doc.id)
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = doc.name
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  } catch (error) {
    ElMessage.error(clientMode ? errorText(error) : (error as { response?: { status?: number } }).response?.status === 404 ? "该文档暂无可下载的原文件" : "下载失败，请检查权限后重试")
  } finally {
    downloading.value = false
  }
}

async function requestAccess(doc: DocumentView) {
  // Mock 会延迟模拟省级审核，真实接口的授权状态由后端返回。
  if (doc.accessStatus === "granted") {
    await openDetail(doc)
    return
  }
  if (doc.accessStatus === "pending") return
  if (!await confirmAction("申请文档授权", doc.name)) return
  try {
    await requestDocumentAccess(doc.id, props.role)
    ElMessage.success(`已向${doc.lib}省公司申请授权`)
    await refresh()
    if (mockDocuments) {
      window.setTimeout(() => {
        refresh()
        ElMessage.success(`${doc.lib}已审核通过，可查看内容`)
      }, 2700)
    }
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function syncPublished() {
  // 从成果库同步新文档，随后刷新列表与首页概览。
  if (!await confirmAction("同步新发布成果", "经验成果库")) return
  syncing.value = true
  try {
    const count = (await syncPublishedDocuments(props.role)).data
    syncResult.value = count ? `✓ 已同步 ${count} 份新发布成果，标“待抽取”；可逐份点“按模板抽取”` : "当前没有待同步成果"
    if (mockDocuments) sessionStorage.setItem(syncStorageKey, syncResult.value)
    filters.source = "all"
    await Promise.all([refresh(), loadStatistics()])
    emit("changed")
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    syncing.value = false
  }
}

getTaxonomy().then(({ data }) => {
  taxonomy.value = data
}).catch((error) => {
  taxonomyError.value = (error as Error).message
  ElMessage.error(taxonomyError.value)
})
watch(() => props.role, () => {
  void refresh()
  void loadStatistics()
}, { immediate: true })
watch(() => props.initialSource, (source) => {
  filters.source = clientMode ? "all" : source || "all"
  void refresh()
})
</script>

<template>
  <!-- 文档筛选列表与详情预览共用当前查询状态。 -->
  <div class="documents-layout" v-loading="loading">
    <div class="module-heading">
      <div><h2>文档库</h2></div><div class="heading-actions">
        <el-button :disabled="clientMode || role === 'ex'" :loading="syncing" @click="syncPublished">
          同步成果
        </el-button><el-button type="primary" :disabled="role === 'ex'" @click="router.push('/knowledge-base/upload')">
          ＋ 上传文档
        </el-button>
      </div>
    </div>
    <div v-if="syncResult" class="sync-result">
      {{ syncResult }}
    </div>

    <div v-if="cards.length" class="document-stats">
      <div v-for="card in cards" :key="card.label" class="document-stat">
        <el-icon class="document-stat-deco">
          <component :is="card.icon" />
        </el-icon>
        <div class="document-stat-left">
          <span class="document-stat-icon"><el-icon><component :is="card.icon" /></el-icon></span><span class="document-stat-label">{{ card.label }}</span>
        </div>
        <div class="document-stat-body">
          <strong>{{ card.value }}</strong><small>{{ card.note }}</small>
        </div>
      </div>
    </div>

    <p v-if="clientMode && libraryError" role="alert">
      库房字典加载失败：{{ libraryError }}
    </p>
    <p v-if="clientMode && taxonomyError" role="alert">
      文档类型字典加载失败：{{ taxonomyError }}
    </p>
    <div class="kb-filter documents-filter">
      <div class="document-filter-fields">
        <label class="document-filter-field"><span>库房</span><el-select v-model="filters.lib" class="document-filter-library" :loading="librariesLoading" :disabled="clientMode && clientLibraries.length <= 1"><el-option v-for="option in libraryOptions" :key="option.value" :label="option.label" :value="option.value" /></el-select></label>
        <label class="document-filter-field"><span>来源</span><el-select v-model="filters.source" class="document-filter-source" :disabled="clientMode"><el-option v-for="option in sourceOptions" :key="option[0]" :label="option[1]" :value="option[0]" /></el-select></label>
        <label class="document-filter-field"><span>类型</span><el-select v-model="filters.type" class="document-filter-type" :disabled="clientMode && !taxonomy['文档类型']?.length"><el-option label="全部" value="all" /><el-option v-for="item in taxonomy['文档类型'] || []" :key="item" :label="item" :value="item" /></el-select></label>
      </div>
      <el-input v-model="search" clearable placeholder="搜索" class="document-filter-keyword" @keyup.enter="searchDocuments" />
      <div class="document-filter-actions">
        <el-button type="primary" @click="searchDocuments">
          搜索
        </el-button><el-button @click="resetFilters">
          重置
        </el-button>
      </div>
    </div>

    <div ref="listRoot" class="document-list-scroll">
      <el-table :data="docs" class="documents-table" height="100%" empty-text="暂无文档" @row-click="row => openDetail(row as DocumentView)">
        <el-table-column label="文档" min-width="280">
          <template #default="scope">
            <button class="document-name" :title="scope.row.name" @click.stop="openDetail(scope.row as DocumentView)">
              {{ scope.row.name }}{{ scope.row.locked ? '（目录）' : '' }}
            </button><div class="document-size">
              {{ scope.row.size }}
            </div>
          </template>
        </el-table-column>
        <el-table-column label="来源" width="108">
          <template #default="scope">
            <span class="source-tag" :data-source="scope.row.source">{{ clientMode ? scope.row.source : scope.row.source === '经验成果库' ? '成果库' : '本库上传' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="类型" width="90">
          <template #default="scope">
            {{ scope.row.type || '—' }}
          </template>
        </el-table-column>
        <el-table-column label="库房" min-width="138">
          <template #default="scope">
            <span class="library-tag" :data-tone="libraryTone(scope.row.lib)">{{ libraryLabel(scope.row.lib) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="场景" min-width="110">
          <template #default="scope">
            {{ scope.row.scene || '—' }}
          </template>
        </el-table-column>
        <el-table-column label="上传人" min-width="150" show-overflow-tooltip>
          <template #default="scope">
            {{ uploader(scope.row as DocumentView) }}
          </template>
        </el-table-column>
        <el-table-column label="上传时间" width="118">
          <template #default="scope">
            {{ uploadedAt(scope.row as DocumentView) }}
          </template>
        </el-table-column>
        <el-table-column prop="extractedCount" label="抽出知识单元" width="125">
          <template #default="scope">
            {{ scope.row.extractedCount ?? '—' }}
          </template>
        </el-table-column>
        <el-table-column label="状态" width="118">
          <template #default="scope">
            <span class="document-status" :data-status="scope.row.locked ? 'locked' : scope.row.status">{{ clientMode ? documentStates[scope.row.client?.state] || scope.row.client?.state : scope.row.locked ? '需授权' : scope.row.accessStatus === 'granted' ? '已授权' : scope.row.status }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="120" fixed="right">
          <template #default="scope">
            <el-button v-if="scope.row.canExtract" size="small" class="kb-list-action" :class="[scope.row.status === '待抽取' ? 'kb-list-action--primary' : 'kb-list-action--secondary']" @click.stop="router.push({ path: '/knowledge-base/upload', query: { documentId: scope.row.id } })">
              {{ clientMode ? '详情 / 审核' : scope.row.status === '待逐条校核' ? '继续校核' : scope.row.status === '待抽取' ? '按模板抽取' : '重新抽取' }}
            </el-button><el-button v-else-if="scope.row.lib !== ownLibrary && scope.row.lib !== '通用库' && role !== 'hq' && role !== 'ex'" class="kb-list-action kb-list-action--secondary" size="small" :disabled="scope.row.accessStatus === 'pending'" @click.stop="requestAccess(scope.row as DocumentView)">
              {{ scope.row.accessStatus === 'pending' ? '待审核' : scope.row.accessStatus === 'granted' ? '查看' : '申请授权' }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <el-pagination class="document-pagination" background :current-page="currentPage" :page-size="pageSize" :page-sizes="[10, 20, 50]" :total="total" layout="total, prev, pager, next, sizes, jumper" @current-change="loadPage" @size-change="changePageSize" />
    <el-dialog :model-value="!!detail" :title="detail?.name" class="document-detail-dialog" width="min(880px, 92vw)" append-to-body align-center @close="detail = undefined">
      <template v-if="detail">
        <div class="detail-meta">
          <div v-for="item in detailMeta" :key="item[0]">
            <span>{{ item[0] }}</span>{{ item[1] }}
          </div>
        </div><el-button v-if="clientMode" type="primary" @click="router.push({ path: '/knowledge-base/upload', query: { documentId: detail.id } })">
          抽取 / 校核 / 审核
        </el-button><h4>文件内容</h4><div class="document-body">
          {{ documentBody(detail) }}
        </div><el-button v-if="!mockDocuments && detail.hasFile" :loading="downloading" @click="downloadFile(detail)">
          下载原文件
        </el-button><div v-if="!detail.locked" class="detail-chips">
          <el-tag v-if="detail.status !== '待抽取'" type="success">
            场景：{{ detail.scene }}
          </el-tag><el-tag v-if="detailTag" type="success">
            二级标签：{{ detailTag }}
          </el-tag>
        </div><h4>抽出知识单元（{{ detailPublishedCount }}）</h4><div v-if="detailUnits.length || detailPreview.length" class="detail-units">
          <div v-for="unit in detailUnits" :key="unit.id">
            <el-tag size="small">
              {{ unit.type }}
            </el-tag><strong>{{ unit.title }}</strong><p>{{ unit.content }}</p><small>出处：{{ unit.src }} · 适用：{{ unit.scope }} · 有效期至 {{ unit.until }} · 贡献：{{ unit.by }}</small>
          </div><div v-for="unit in detailPreview" :key="unit.id">
            <el-tag size="small">
              {{ unit.type }}
            </el-tag><strong>{{ unit.title }}</strong><p>{{ unit.content }}</p><small>出处：{{ detail.name }} · {{ unit.src }} · 适用：{{ detail.scene }} · {{ detail.lib }}</small>
          </div><small v-if="detailPreview.length"><template v-if="clientMode">已发布总数：{{ detailPublishedCount }}；当前展示 {{ detailPreview.length }} 条。</template><template v-else>{{ mockDocuments ? '原型展示' : '展示' }}前 {{ detailPreview.length }} 条，完整 {{ detail.extractedCount }} 条已入库。</template></small>
        </div><el-empty v-else :description="clientMode ? '暂无已发布知识预览，可进入详情继续校核和发布' : detail.locked ? '他省材料：目录可见，内容需授权。' : '尚未抽取知识单元，可回到列表点“按模板抽取”。'" :image-size="64" />
      </template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.documents-layout {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
.document-list-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--kb-line);
  border-radius: 10px;
}
.document-pagination {
  flex: 0 0 auto;
  justify-content: flex-end;
  min-height: 46px;
  padding-top: 10px;
}
.module-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.module-heading h2 {
  margin: 0;
  font-size: 22px;
}
.heading-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.heading-actions :deep(.kb-button) {
  margin: 0;
}
.sync-result {
  margin: 0 0 12px;
  color: #1b6b36;
  font-size: 12px;
  font-weight: 600;
}

.document-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
.document-stat {
  position: relative;
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
  padding: 10px 14px;
  overflow: hidden;
  border: 1px solid var(--kb-line);
  border-radius: 12px;
  background: #fff;
}
.document-stat-left {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 58px;
}
.document-stat-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: #d6e6fb;
  color: #2459c7;
  font-size: 18px;
}
.document-stat-label {
  color: #56616f;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
}
.document-stat-body {
  flex: 1 1 auto;
  min-width: 0;
}
.document-stat-body strong {
  display: block;
  margin: 0 0 3px;
  color: #2459c7;
  font-size: 21px;
  line-height: 1;
  letter-spacing: 0.3px;
}
.document-stat-body small {
  display: block;
  color: #8a94a3;
  font-size: 10.5px;
  line-height: 1.5;
}
.document-stat-deco {
  position: absolute;
  right: -8px;
  top: -12px;
  width: 84px;
  height: 84px;
  color: #2f6fe4;
  font-size: 84px;
  opacity: 0.1;
  pointer-events: none;
}

.kb-filter.documents-filter {
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
  padding: 12px 16px;
  background: #fff;
}
.document-filter-fields {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.document-filter-field {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #56616f;
  font-size: 13px;
  white-space: nowrap;
}
.document-filter-field :deep(.kb-select) {
  width: 220px;
}
.document-filter-keyword {
  flex: 0 0 220px;
  width: 220px;
}
.document-filter-actions {
  display: flex;
  gap: 10px;
}
.document-filter-actions :deep(.kb-button) {
  margin: 0;
}

.documents-table {
  width: 100%;
}
.documents-table :deep(.kb-table__header th) {
  background: #f7f9fc;
  color: #53627a;
  font-size: 13px;
  font-weight: 600;
}
.documents-table :deep(.kb-table__body td) {
  color: var(--kb-ink);
  font-size: 13px;
}
.documents-table :deep(.kb-table__body tr) {
  cursor: pointer;
}
.documents-table :deep(.kb-table__body tr:hover > td) {
  background: #f8fbff;
}
.document-name {
  max-width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: #2455c8;
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
  cursor: pointer;
}
.document-name:hover {
  text-decoration: underline;
}
.document-size {
  color: var(--kb-muted);
  font-size: 13px;
}
.source-tag,
.library-tag {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 6px;
  font-size: 13px;
  white-space: nowrap;
}
.source-tag {
  background: #eef1f5;
  color: #3a4655;
}
.source-tag[data-source="经验成果库"] {
  background: #f3eefb;
  color: #5b2e9c;
}
.library-tag {
  background: #eef1f5;
  color: #56616f;
}
.library-tag[data-tone="mine"] {
  background: #e6f4f1;
  color: #0f5c44;
}
.library-tag[data-tone="shared"] {
  background: #14325e;
  color: #fff;
}
.document-status {
  color: #1b6b36;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}
.document-status[data-status="待抽取"],
.document-status[data-status="locked"] {
  color: #9a3412;
}
.document-status[data-status="待逐条校核"] {
  color: #2455c8;
}
.detail-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 24px;
  color: #3a4655;
  font-size: 12px;
}
.detail-meta span {
  display: inline-block;
  min-width: 64px;
  color: #8e99a8;
}
.document-body {
  padding: 12px 14px;
  border-radius: 10px;
  background: #f7f8fa;
  font-size: 13px;
  line-height: 1.8;
  white-space: pre-line;
}
.detail-chips {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}
.detail-units > div {
  margin-bottom: 10px;
  padding: 12px 14px;
  border: 1px solid var(--kb-line);
  border-radius: 10px;
}
.detail-units strong {
  margin-left: 8px;
  font-size: 14px;
}
.detail-units p {
  white-space: pre-line;
  font-size: 13px;
}
.detail-units small {
  color: var(--kb-muted);
}

:global(.document-detail-dialog) {
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 48px);
  max-height: calc(100dvh - 48px);
  overflow: hidden;
}
:global(.document-detail-dialog .kb-dialog__body) {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

@media (max-width: 900px) {
  .document-stats {
    grid-template-columns: 1fr;
  }
  .document-filter-fields {
    width: 100%;
  }
  .document-filter-field {
    flex: 1 1 220px;
  }
  .document-filter-field :deep(.kb-select),
  .document-filter-field :deep(.kb-input) {
    flex: 1;
    width: auto;
  }
  .document-filter-actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
