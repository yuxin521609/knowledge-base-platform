<script lang="ts" setup>
import type { PageFilters } from "../client/api"
import type { Candidate } from "../client/types"
import type { RoleCode, UnitAction, UnitFilterOptions, UnitTypeCode, UnitView } from "../types"
import { ChatDotRound, Connection, DataAnalysis, Document, Grid, Operation, Share } from "@element-plus/icons-vue"
import { useRouter } from "vue-router"
import { clientMode, getKnowledgeUnit, getKnowledgeUnits, getPageFilters, getUnitFilterOptions, runKnowledgeAction } from "../api"
import { getDocument as getClientDocument, reviseCandidate } from "../client/api"
import { hostIdentity } from "../client/display"
import { errorText } from "../client/http"
import { candidateRevision } from "../client/review"
import { confirmAction } from "../confirm"
import { actionLabels, qualityLabel } from "../constants"
import { flowSteps } from "../flow"
import { displayStorageTime, knowledgeSource, knowledgeSources, knowledgeStatus, knowledgeStatuses, knowledgeSubtype, scopeFields, storedAt, typeNames } from "../presentation"
import { getOwnRegion } from "../role"

const props = defineProps<{ role: RoleCode, selectedId?: string, shareRequested?: boolean }>()
const emit = defineEmits<{ changed: [], openTodos: [], shareOpened: [] }>()
const router = useRouter()

const loading = ref(false)
const queryError = ref("")
const listHost = ref<HTMLElement>()
const units = ref<UnitView[]>([])
const visibleUnits = computed(() => units.value)
const total = ref(0)
const backendFilters = ref<PageFilters>({})
const overviewTotal = ref<number>()
const counts = ref<Partial<Record<UnitTypeCode, number>>>({})
const currentPage = ref(1)
const filterOptions = ref<UnitFilterOptions>({ unitType: [], libraryScope: [], qualityLevel: [], unitSource: [], unitStage: [] })
const enumsError = ref(false)
const type = ref("all")
const lib = ref("all")
const level = ref("all")
const source = ref("all")
const knowledgeStatusFilter = ref("all")
const knowledgeSourceFilter = ref("all")
const keyword = ref("")
const appliedSearch = ref({ lib: "all", knowledgeStatus: "all", knowledgeSource: "all", keyword: "" })
const expandedId = ref("")
const openLogId = ref("")
const editingId = ref("")
const editDraft = ref("")
const revisionCandidate = ref<Candidate>()
const revisionBusy = ref(false)
const shareId = ref("")
const shareDialog = ref(false)
const newDialog = ref(false)
const detailDialog = ref(false)
const detailUnit = ref<UnitView>()
const shareTitle = computed(() => units.value.find(unit => unit.id === shareId.value)?.title || "")
const shareScope = ref("全网")
const shareProvinces = ref<string[]>([])
const localProvinces = ["北京", "天津", "河北", "山西", "辽宁", "吉林", "黑龙江", "上海", "江苏", "浙江", "安徽", "福建", "江西", "山东", "河南", "湖北", "湖南", "广东", "广西", "海南", "重庆", "四川", "贵州", "云南", "陕西", "甘肃", "新疆", "蒙东"]
const provinces = computed(() => clientMode ? (backendFilters.value.regions || []).filter(region => region !== "全网") : localProvinces)
const desensitized = ref(true)
const keepLocal = ref(true)

async function openManualEntry() {
  await router.push({ path: "/knowledge-base", query: { tab: "units", flow: "manual", mode: "manual" } })
  newDialog.value = false
}
// 列表按页请求，每页只获取 10 条。
const pageSize = ref(10)
const countOf = (code: string) => code === "all" ? (overviewTotal.value ?? (clientMode ? "—" : Object.values(counts.value).reduce((sum, count) => sum + (count || 0), 0))) : (counts.value[categoryCounts[code] || code as UnitTypeCode] ?? (clientMode ? "—" : 0))
// 审核类动作在卡片审核区展示，其余可执行动作在操作区展示。
const reviewActions: UnitAction[] = ["approve-province", "approve-province-expert", "reject-city", "certify", "reject-expert", "accept-expert", "return-expert", "publish", "trial", "reject-share"]
const cardActions = (unit: UnitView) => unit.actions.filter(action => action !== "cite" && !reviewActions.includes(action) && !["request-access", "discard-city", "reject-draft", "verify", "revise-return"].includes(action))
const primaryAction = (unit: UnitView) => cardActions(unit).find(action => action !== "cite")
const hasReview = (unit: UnitView) => unit.actions.some(action => reviewActions.includes(action))
const ownLibrary = computed(() => clientMode ? hostIdentity().province : getOwnRegion()?.provinceName || ({ fj: "福建", qz: "福建", md: "蒙东", cf: "蒙东", hq: "通用库", ex: "" })[props.role])
const libraryOptions = computed(() => [
  { value: "all", label: "全部库房" },
  ...(clientMode ? (backendFilters.value.visible_libraries || []).map(item => ({ value: item.scope, label: item.label })) : [{ value: "pub", label: "通用库" }, { value: "mine", label: "本省库" }])
])
const statusOptions = computed(() => clientMode ? backendFilters.value.review_levels || [] : knowledgeStatuses.map(label => ({ code: label, label })))
const sourceOptions = computed(() => clientMode ? backendFilters.value.origins || [] : knowledgeSources.map(label => ({ code: label, label })))
const categoryIcons: Record<string, typeof Grid> = { F: Document, M: DataAnalysis, P: Share, I: Connection, C: Operation, QA: ChatDotRound }
const categoryCounts: Record<string, UnitTypeCode> = { F: "fact", M: "method", P: "process", I: "mechanism", C: "case", QA: "qa" }
const overviewItems = computed(() => clientMode
  ? [{ code: "all", label: "全部", icon: Grid }, ...(backendFilters.value.categories || []).filter(item => item.code !== "all").map(item => ({ ...item, icon: categoryIcons[item.code] || Document }))]
  : [
      { code: "all", label: "全部", icon: Grid },
      ...filterOptions.value.unitType.filter(item => item.code !== "all").map(item => ({ code: item.code, label: typeNames[item.storedValue as keyof typeof typeNames] || item.label, icon: ({ fact: Document, mechanism: Connection, method: DataAnalysis, process: Share, case: Operation, qa: ChatDotRound } as Record<string, typeof Grid>)[item.code] || Document })).sort((a, b) => ["事实知识", "方法知识", "流程知识", "推理知识", "案例与经验", "常见问答"].indexOf(a.label) - ["事实知识", "方法知识", "流程知识", "推理知识", "案例与经验", "常见问答"].indexOf(b.label))
    ])
if (!clientMode) {
  getUnitFilterOptions().then(({ data }) => {
    filterOptions.value = data
  }).catch((error) => {
    enumsError.value = true
    ElMessage.error((error as Error).message)
  })
}
let requestId = 0
let loadedOverviewKey = ""
let fallbackFiltersRequested = false

function unitSubtype(unit: UnitView) {
  return unit.client ? unit.subtype || "" : knowledgeSubtype(unit)
}

function libraryName(unit: UnitView) {
  if (clientMode) return unit.lib || "—"
  if (unit.city && unit.stage === "c0") return `${unit.city}市 · 地市内`
  if (unit.city && unit.stage === "c1") return `${unit.city}市 · 待${unit.lib}省审核`
  if (unit.lib === "通用库") return `通用库${unit.origin ? `（源自${unit.origin}）` : ""}`
  if (!unit.lib || unit.lib === "—") return "—"
  return `${unit.lib}库${unit.lib === ownLibrary.value ? "（本省）" : ""}`
}

function libraryTone(unit: UnitView) {
  if (unit.stage === "c0" || unit.stage === "c1") return "pending"
  if (unit.lib === "通用库") return "shared"
  return unit.lib === ownLibrary.value ? "mine" : "other"
}

// 右上角质量色带颜色，与原型一致（lv0 灰 / lv1 绿 / lv2 橙 / lv3 青绿）。
const ribbonBg = [["#8E99A8", "#6B7785"], ["#0E7A5E", "#0A5B46"], ["#C8791E", "#9A3412"], ["#1B9E84", "#0F5138"]]
function ribbonStyle(unit: UnitView) {
  if (clientMode) return { "background": "#0E7A5E", "--fold": "#0A5B46" }
  const [background, fold] = ribbonBg[unit.lv] || ribbonBg[0]
  return { background, "--fold": fold } as Record<string, string>
}
// 知识来源标签颜色，与原型一致。
const sourceBg: Record<string, [string, string]> = { 直接录入: ["#FFF4E5", "#9A3412"], 本地上传: ["#EEF1F5", "#3A4655"], 经验成果同步: ["#E6F6F1", "#1B9E84"], 智能问答对: ["#E8F1FE", "#2F6FE4"], 知识沉淀: ["#E6F4F1", "#0F5C44"] }
function sourceStyle(unit: UnitView) {
  const [background, color] = sourceBg[knowledgeSource(unit)] || ["#EEF1F5", "#3A4655"]
  return { background, color }
}

async function revealSelected(id?: string) {
  // 从待办跳转时单独取目标详情，无需逐页加载到目标位置。
  if (!id) return
  openLogId.value = id
  expandedId.value = id
  if (!units.value.some(unit => unit.id === id)) {
    try {
      const unit = (await getKnowledgeUnit(id, props.role)).data
      if (props.selectedId === id && !units.value.some(item => item.id === id)) units.value.unshift(unit)
    } catch {
      ElMessage.warning("所选知识暂不可查看")
    }
  }
  const selected = units.value.find(unit => unit.id === id)
  if (props.shareRequested && selected?.actions.includes("request-share")) {
    await doAction(selected, "request-share")
    emit("shareOpened")
  }
}

function filters(page: number) {
  return { role: props.role, type: type.value, level: level.value, source: source.value, ...appliedSearch.value, page, pageSize: pageSize.value }
}

async function loadPage(pageNumber = 1, reloadOverview = false) {
  const query = filters(pageNumber)
  const overviewKey = JSON.stringify([query.role, query.lib, query.knowledgeStatus, query.knowledgeSource, query.keyword])
  // 每次仅请求当前页；请求序号避免切换筛选时旧响应覆盖新列表。
  const current = ++requestId
  units.value = []
  expandedId.value = ""
  openLogId.value = ""
  queryError.value = ""
  if (listHost.value) listHost.value.scrollTop = 0

  loading.value = true
  try {
    const page = (await getKnowledgeUnits(query)).data
    if (current !== requestId) return
    units.value = page.items
    total.value = page.total
    if (!clientMode || query.type === "all") {
      counts.value = page.counts
      overviewTotal.value = clientMode ? page.total : page.overviewTotal
      loadedOverviewKey = overviewKey
    } else if (reloadOverview || overviewKey !== loadedOverviewKey) {
      if (overviewKey !== loadedOverviewKey) {
        overviewTotal.value = undefined
        counts.value = {}
      }
      getKnowledgeUnits({ ...query, type: "all", page: 1, pageSize: 1 }).then(({ data }) => {
        if (current !== requestId) return
        counts.value = data.counts
        overviewTotal.value = data.total
        loadedOverviewKey = overviewKey
      }).catch((error) => {
        if (current === requestId) ElMessage.error(errorText(error))
      })
    }
    if (page.filters) backendFilters.value = { ...backendFilters.value, ...page.filters }
    if (clientMode && !fallbackFiltersRequested && (!backendFilters.value.categories || !backendFilters.value.review_levels || !backendFilters.value.origins || !backendFilters.value.visible_libraries)) {
      fallbackFiltersRequested = true
      getPageFilters().then((options) => {
        backendFilters.value = { ...options, ...backendFilters.value }
      }).catch((error) => {
        fallbackFiltersRequested = false
        ElMessage.error(errorText(error))
      })
    }
    currentPage.value = page.page
    if (props.selectedId) await revealSelected(props.selectedId)
  } catch (error) {
    if (current === requestId) {
      queryError.value = errorText(error)
      ElMessage.error(queryError.value)
    }
  } finally {
    if (current === requestId) loading.value = false
  }
}

function refresh() {
  return loadPage(1)
}
function changePageSize(size: number) {
  pageSize.value = size
  currentPage.value = 1
  void refresh()
}
function search() {
  appliedSearch.value = { lib: lib.value, knowledgeStatus: knowledgeStatusFilter.value, knowledgeSource: knowledgeSourceFilter.value, keyword: keyword.value.trim() }
  void loadPage(1)
}
function resetFilters() {
  const categoryChanged = type.value !== "all"
  type.value = "all"
  lib.value = "all"
  level.value = "all"
  source.value = "all"
  knowledgeStatusFilter.value = "all"
  knowledgeSourceFilter.value = "all"
  keyword.value = ""
  appliedSearch.value = { lib: "all", knowledgeStatus: "all", knowledgeSource: "all", keyword: "" }
  if (!categoryChanged) void refresh()
}

async function openRevision(unit: UnitView) {
  if (!unit.revisionTarget || revisionBusy.value) return
  const { documentId, candidateId } = unit.revisionTarget
  revisionBusy.value = true
  try {
    const document = await getClientDocument(documentId)
    const candidate = document.candidates?.find(item => item.id === candidateId)
    if (!candidate?.version || candidate.decision?.discarded || (candidate.correction && !["published", "rejected"].includes(candidate.correction.status))) {
      ElMessage.warning("当前知识无法修改，请刷新后重试")
      return
    }
    revisionCandidate.value = candidate
    editDraft.value = unit.content || candidate.object
    editingId.value = unit.id
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    revisionBusy.value = false
  }
}

const historyLabels: Record<string, string> = { recognize: "认可", approve_publish: "通过入库", confirm: "确认", approved: "通过", rejected: "退回", revise: "修改", publish: "发布", expert: "提交专家认证", discard: "丢弃" }

function unitFlowSteps(unit: UnitView) {
  if (!clientMode) return flowSteps(unit)
  const nodes = unit.flowNodes || []
  return nodes.map((node, index) => ({ ...node, last: index === nodes.length - 1 }))
}

function toggleLog(unit: UnitView) {
  if (unit.locked) return
  openLogId.value = openLogId.value === unit.id ? "" : unit.id
}

async function doAction(unit: UnitView, action: UnitAction) {
  // 引用在本地复制；共享先展示范围表单；其余动作走统一状态流转接口。
  if (action === "cite") {
    try {
      await navigator.clipboard.writeText(`${unit.title}（${unit.src}）`)
      ElMessage.success("已复制引用")
    } catch {
      ElMessage.error("复制引用失败")
    }
    return
  }
  if (action === "request-share") {
    shareId.value = unit.id
    shareDialog.value = true
    desensitized.value = true
    keepLocal.value = true
    shareScope.value = "全网"
    shareProvinces.value = []
    return
  }
  let reason = ""
  if (["reject-city", "reject-share", "certify", "verify"].includes(action)) {
    try {
      reason = (await ElMessageBox.prompt(action === "verify" ? "请填写后验命中或验证结果" : action === "certify" ? "请填写专家认证意见或参数区间" : "请填写退回原因", actionLabels[action], { inputValidator: value => !!value.trim() || "处理意见不能为空" })).value
    } catch {
      return
    }
  } else if (!await confirmAction(actionLabels[action], unit.title)) {
    return
  }
  try {
    await runKnowledgeAction({ id: unit.id, role: props.role, action, reason })
    ElMessage.success("操作成功")
    await refresh()
    emit("changed")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

function isReturnEdit(unit: UnitView) {
  return !!unit.returnReason || unit.actions.includes("revise-return")
}

function canEditUnit(unit: UnitView) {
  return !!unit.canAmend || unit.actions.includes("revise-return")
}

async function saveRevision(unit: UnitView) {
  if (revisionBusy.value) return
  if (!editDraft.value.trim()) {
    ElMessage.warning("修改内容不能为空")
    return
  }
  if (clientMode && unit.revisionTarget && revisionCandidate.value) {
    revisionBusy.value = true
    try {
      if (!await confirmAction("保存并重新提交审核", unit.title)) return
      await reviseCandidate(unit.revisionTarget.documentId, candidateRevision(revisionCandidate.value, editDraft.value.trim(), "修改知识内容"))
      editingId.value = ""
      revisionCandidate.value = undefined
      ElMessage.success("已提交更正审核")
      await refresh()
      emit("changed")
    } catch (error) {
      ElMessage.error(errorText(error))
    } finally {
      revisionBusy.value = false
    }
    return
  }
  const returnEdit = isReturnEdit(unit)
  if (!await confirmAction(returnEdit ? "保存修改并重新确认" : "保存修改并重新提交审核", unit.title)) return
  try {
    await runKnowledgeAction({ id: unit.id, role: props.role, action: returnEdit ? "revise-return" : "amend", reason: editDraft.value })
    editingId.value = ""
    ElMessage.success(returnEdit ? unit.stage === "c0" ? "已保存修改并确认，可提交省级" : "已保存修改，可重新提请专家认证" : "已保存修改，按新建流程重新提交审核")
    await refresh()
    emit("changed")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

async function submitShare() {
  // 共享申请要求确认脱敏和保留本省版本，并提交选定的可见范围。
  if (shareScope.value === "指定省份" && !shareProvinces.value.length) {
    ElMessage.warning("请至少选择一个省份")
    return
  }
  if (!desensitized.value || !keepLocal.value) {
    ElMessage.warning("请先确认已脱敏并保留本省版本")
    return
  }
  try {
    if (!await confirmAction("提交共享申请", shareTitle.value || shareId.value)) return
    await runKnowledgeAction({ id: shareId.value, role: props.role, action: "request-share", shareScope: shareScope.value === "全网" ? "全网" : `指定省份：${shareProvinces.value.join("、")}` })
    shareDialog.value = false
    ElMessage.success("已提交总部审核")
    await refresh()
    emit("changed")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

watch([type, () => props.role], refresh, { immediate: true })
watch(() => props.selectedId, (id) => {
  void revealSelected(id)
})
</script>

<template>
  <!-- 筛选区、分页知识列表和共享范围选择由当前 Tab 自行维护。 -->
  <div v-loading="loading || (!clientMode && !filterOptions.unitType.length && !enumsError)" class="units-tab-layout">
    <div class="module-heading">
      <div><span class="heading-mark" /><h2>知识单元</h2></div><div class="heading-actions">
        <el-button type="primary" :disabled="role === 'ex'" @click="newDialog = true">
          ＋ 新增知识
        </el-button>
      </div>
    </div>
    <!-- 知识概览：与原型一致的水平统计卡片，点击即按类型筛选 -->
    <div class="kb-sec">
      <div class="kb-sec-hd">
        <span class="t">知识概览</span>
      </div>
      <div class="kb-stats">
        <button v-for="option in overviewItems" :key="option.code" type="button" class="typecard" :class="{ on: type === option.code }" @click="type = option.code">
          <span class="tc-icon"><el-icon><component :is="option.icon" /></el-icon></span>
          <span class="tc-meta"><span class="tc-label">{{ option.label }}</span><span class="tc-val"><b>{{ option.code === 'all' ? countOf('all') : countOf(option.code) }}</b><i>条</i></span></span>
        </button>
      </div>
    </div>

    <!-- 筛选：库房 / 知识状态 / 知识来源 + 右侧关键词搜索，与原型一致 -->
    <div class="kb-sec">
      <div class="kb-sec-hd">
        <span class="t">筛选</span>
      </div>
      <div class="kb-filter">
        <span class="kb-fl">库房</span>
        <el-select v-model="lib" class="kb-filter-select">
          <el-option v-for="option in libraryOptions" :key="option.value" :label="option.label" :value="option.value" />
        </el-select>
        <span class="kb-fl">知识状态</span>
        <el-select v-model="knowledgeStatusFilter" class="kb-filter-select">
          <el-option label="全部知识状态" value="all" /><el-option v-for="item in statusOptions" :key="item.code" :label="item.label" :value="item.code" />
        </el-select>
        <span class="kb-fl">知识来源</span>
        <el-select v-model="knowledgeSourceFilter" class="kb-filter-select">
          <el-option label="全部知识来源" value="all" /><el-option v-for="item in sourceOptions" :key="item.code" :label="item.label" :value="item.code" />
        </el-select>
        <span class="kb-filter-spacer" />
        <el-input v-model="keyword" clearable placeholder="搜索关键词" class="kb-filter-keyword" @keyup.enter="search" />
        <div class="kb-filter-actions">
          <el-button type="primary" :loading="loading" @click="search">
            搜索
          </el-button><el-button @click="resetFilters">
            重置
          </el-button>
        </div>
      </div>
    </div>

    <!-- 知识列表：原型卡片布局，保留 listHost 与分页 -->
    <div class="kb-sec kb-sec--list">
      <div class="kb-sec-hd">
        <span class="t">知识列表</span>
        <el-button v-if="clientMode" class="review-refresh" link :loading="loading" @click="loadPage(1, true)">
          刷新审核状态
        </el-button>
      </div>
      <p v-if="queryError" role="alert" class="kb-query-error">
        {{ queryError }}
      </p>
      <div v-if="visibleUnits.length" ref="listHost" class="kb-list">
        <article v-for="unit in visibleUnits" :key="unit.id" class="kb-unit" :data-id="unit.id">
          <span class="kb-ribbon" :style="ribbonStyle(unit)">{{ unit.client?.status || knowledgeStatus(unit) }}</span>
          <div class="kb-uhead">
            <span class="unit-type" :data-type="unit.type">{{ unit.client?.review ? unit.client.review.candidate.knowledge_type || unit.client.review.candidate.effective_category?.path[0] || unit.client.review.candidate.category_path?.[0] || '类型未提供' : typeNames[unit.type] }}<template v-if="unitSubtype(unit)"> · {{ unitSubtype(unit) }}</template></span>
            <strong class="kb-utitle" @click="detailUnit = unit; detailDialog = true">{{ unit.title }}</strong>
            <span class="unit-source" :style="sourceStyle(unit)">{{ unit.client?.source || knowledgeSource(unit) }}</span>
            <span class="unit-library" :data-tone="libraryTone(unit)">{{ libraryName(unit) }}</span>
          </div>
          <div class="kb-umain">
            <template v-if="!unit.locked">
              <el-input v-if="editingId === unit.id" v-model="editDraft" type="textarea" :rows="5" class="kb-uedit" :disabled="revisionBusy" />
              <p v-else class="kb-ucontent">
                {{ unit.content }}
              </p>
              <div class="kb-ubody">
                <div class="kb-ufield">
                  <span class="kb-ufk">出处</span><span class="kb-ufv">{{ unit.src }}</span>
                </div>
                <div class="kb-ufield">
                  <span class="kb-ufk">适用范围</span><span class="kb-ufv">{{ scopeFields(unit).space }}</span>
                </div>
                <div class="kb-ufield">
                  <span class="kb-ufk">分析维度</span><span class="kb-ufv">{{ scopeFields(unit).dimension }}</span>
                </div>
                <div class="kb-ufield">
                  <span class="kb-ufk">行业</span><span class="kb-ufv">{{ unit.industry || '—' }}</span>
                </div>
                <div class="kb-ufield">
                  <span class="kb-ufk">贡献人</span><span class="kb-ufv">{{ unit.by }}</span>
                </div>
                <div class="kb-ufield">
                  <span class="kb-ufk">入库时间</span><span class="kb-ufv">{{ storedAt(unit) }}</span>
                </div>
                <div v-if="unit.returnReason" class="kb-ureturn">
                  退回修改意见：{{ unit.returnReason }}
                </div>
              </div>
            </template>
            <div v-else class="kb-ulock">
              他省本地知识：目录可见，内容需授权。
              <span v-if="unit.accessStatus === 'pending'">授权申请中…</span>
              <span v-else-if="unit.accessStatus === 'denied'">授权未通过</span>
              <el-button v-if="unit.locked && unit.actions.includes('request-access')" link class="kb-lock-btn" @click="doAction(unit, 'request-access')">
                申请查看
              </el-button>
            </div>
          </div>
          <div class="kb-uacts">
            <div class="kb-ucites">
              被引用 <b>{{ unit.cites ?? 0 }}</b> 次
            </div>
            <template v-if="editingId === unit.id">
              <el-button class="kb-list-action kb-list-action--primary" :loading="revisionBusy" @click="saveRevision(unit)">
                {{ isReturnEdit(unit) ? '保存并确认' : '保存并重新提交审核' }}
              </el-button>
              <el-button :disabled="revisionBusy" @click="editingId = ''">
                取消
              </el-button>
            </template>
            <template v-else>
              <el-button v-if="clientMode && unit.revisionTarget" class="kb-list-action kb-list-action--secondary" :loading="revisionBusy" @click="openRevision(unit)">
                修改
              </el-button><el-button v-if="clientMode ? unit.canReview : hasReview(unit)" class="kb-list-action kb-list-action--secondary" @click="emit('openTodos')">
                {{ clientMode ? '审核' : '去审核' }}
              </el-button>
              <el-button v-for="action in cardActions(unit)" :key="action" class="kb-list-action" :class="[action === primaryAction(unit) ? 'kb-list-action--primary' : 'kb-list-action--secondary']" @click="doAction(unit, action)">
                {{ actionLabels[action] }}
              </el-button>
              <el-button v-if="canEditUnit(unit)" class="kb-list-action kb-list-action--secondary" @click="editingId = unit.id; editDraft = unit.content">
                修改
              </el-button>
              <el-button v-if="unit.stage === 'c1' && (role === 'qz' || role === 'cf')" class="kb-list-action kb-list-action--secondary" disabled>
                省级审核中
              </el-button>
              <el-button v-if="unit.stage === 'p' && unit.lv === 1 && (role === 'fj' || role === 'md') && unit.lib === ownLibrary && !unit.actions.includes('request-expert')" class="kb-list-action kb-list-action--secondary" disabled>
                专家认证中
              </el-button>
              <el-button v-if="unit.stage === 's' && (role === 'fj' || role === 'md') && unit.lib === ownLibrary" class="kb-list-action kb-list-action--secondary" disabled>
                总部审核中
              </el-button>
              <el-button v-if="unit.stage === 'g' && unit.origin === ownLibrary" class="kb-list-action kb-list-action--secondary" disabled>
                {{ unit.trial ? '通用库试用中' : '已入通用库' }}
              </el-button>
            </template>
          </div>
          <div class="kb-uflow">
            <span class="kb-uflow-label">流转</span>
            <span v-if="clientMode && !unit.flowNodes?.length" class="unit-flow-step">{{ unit.client?.status || '未提供' }}</span>
            <template v-for="(step, index) in unitFlowSteps(unit)" :key="index">
              <span class="unit-flow-step" :data-state="step.state">{{ step.label }}</span>
              <span v-if="!step.last" class="unit-flow-arrow">›</span>
            </template>
            <el-button v-if="!unit.locked" :disabled="clientMode && !unit.log.length" class="kb-log-toggle" link size="small" @click="toggleLog(unit)">
              {{ clientMode && !unit.log.length ? '流转记录（暂无）' : openLogId === unit.id ? '收起流转记录' : `流转记录（${unit.log.length}）` }}
            </el-button>
          </div>
          <div v-if="openLogId === unit.id && !unit.locked" class="kb-uexpand unit-log">
            <div v-for="(entry, index) in unit.log" :key="index">
              <span>{{ clientMode ? displayStorageTime(entry[0]) : entry[0] }}</span><strong>{{ entry[1] }}</strong><span>{{ historyLabels[entry[2]] || entry[2] }}</span><span>{{ entry[3] }}</span>
            </div>
          </div>
        </article>
      </div>
    </div>
    <el-pagination class="unit-pagination" background :current-page="currentPage" :page-size="pageSize" :page-sizes="[10, 20, 50]" :total="total" layout="total, prev, pager, next, sizes, jumper" @current-change="loadPage" @size-change="changePageSize" />
    <el-empty v-if="enumsError" description="知识枚举加载失败" />
    <el-empty v-else-if="!loading && !visibleUnits.length" :description="queryError ? '请求失败，请检查上方错误信息' : '当前筛选条件下暂无知识单元'" />
    <el-dialog v-model="shareDialog" class="share-dialog" title="申请全网共享" width="min(620px, calc(100vw - 32px))" align-center append-to-body :close-on-click-modal="false">
      <div class="share-dialog-body">
        <strong class="share-target">{{ shareTitle }}</strong>
        <div class="share-scope">
          <span>申请适用范围</span><el-button v-for="item in ['全网', '指定省份']" :key="item" size="small" :type="shareScope === item ? 'primary' : 'default'" @click="shareScope = item; shareProvinces = []">
            {{ item }}
          </el-button>
        </div>
        <template v-if="shareScope === '指定省份'">
          <el-checkbox-group v-model="shareProvinces" class="province-choices">
            <el-checkbox v-for="province in provinces" :key="province" :value="province">
              {{ province }}
            </el-checkbox>
          </el-checkbox-group>
          <div class="selected-provinces">
            {{ shareProvinces.length ? `已选 ${shareProvinces.length} 个省份：${shareProvinces.join('、')}` : '请选择共享省份（可多选）' }}
          </div>
        </template>
        <div class="share-checks">
          <el-checkbox v-model="desensitized">
            已脱敏（去掉企业名称、用户号）
          </el-checkbox><el-checkbox v-model="keepLocal">
            保留本省版本，调用时本省仍优先
          </el-checkbox>
        </div>
      </div>
      <template #footer>
        <el-button @click="shareDialog = false">
          取消
        </el-button><el-button type="primary" @click="submitShare">
          提交总部审核
        </el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="newDialog" class="new-knowledge-dialog" title="新增知识" width="min(1040px, calc(100vw - 32px))" align-center append-to-body :close-on-click-modal="false">
      <div class="new-entry-grid">
        <button class="new-entry-card" type="button" @click="newDialog = false; router.push({ path: '/knowledge-base', query: { tab: 'documents', flow: 'upload', from: 'new' } })">
          <strong>上传文档 <el-tag size="small">推荐</el-tag></strong>
          <span>适用于月报、专题报告、问答记录和常态分析，按模板抽取知识单元。</span>
          <span class="new-entry-icon">⇧</span>
        </button>
        <button class="new-entry-card" type="button" @click="openManualEntry">
          <strong>手动录入</strong>
          <span>没有现成文档时，按知识类型填写内容，直接创建知识单元。</span>
          <span class="new-entry-icon">✎</span>
        </button>
        <button class="new-entry-card" type="button" @click="newDialog = false; router.push({ path: '/knowledge-base', query: { tab: 'documents', source: 'experience' } })">
          <strong>经验成果库抽取</strong>
          <span>从已发布成果中选择，按模板自动抽取知识单元。</span>
          <span class="new-entry-icon">◇</span>
        </button>
      </div>
    </el-dialog>
    <el-dialog v-model="detailDialog" class="unit-detail-dialog" :title="detailUnit?.title || '知识详情'" width="min(860px, calc(100vw - 32px))" align-center append-to-body>
      <template v-if="detailUnit">
        <div class="unit-detail-tags">
          <span class="unit-type" :data-type="detailUnit.type">{{ typeNames[detailUnit.type] }}<template v-if="unitSubtype(detailUnit)"> · {{ unitSubtype(detailUnit) }}</template></span>
          <span class="unit-library" :data-tone="libraryTone(detailUnit)">{{ libraryName(detailUnit) }}</span>
          <span class="unit-quality">{{ qualityLabel(detailUnit.lv) }}</span>
        </div>
        <h4 class="unit-detail-hd">
          知识内容
        </h4>
        <div v-if="!detailUnit.locked" class="unit-detail-content">
          {{ detailUnit.content }}
        </div>
        <div v-else class="kb-ulock">
          他省本地知识：目录可见，内容需授权。
        </div>
        <div class="kb-ubody unit-detail-fields">
          <div class="kb-ufield">
            <span class="kb-ufk">出处</span><span class="kb-ufv">{{ detailUnit.src }}</span>
          </div>
          <div class="kb-ufield">
            <span class="kb-ufk">适用范围</span><span class="kb-ufv">{{ scopeFields(detailUnit).space }}</span>
          </div>
          <div class="kb-ufield">
            <span class="kb-ufk">分析维度</span><span class="kb-ufv">{{ scopeFields(detailUnit).dimension }}</span>
          </div>
          <div class="kb-ufield">
            <span class="kb-ufk">行业</span><span class="kb-ufv">{{ detailUnit.industry || '—' }}</span>
          </div>
          <div class="kb-ufield">
            <span class="kb-ufk">贡献人</span><span class="kb-ufv">{{ detailUnit.by }}</span>
          </div>
          <div class="kb-ufield">
            <span class="kb-ufk">入库时间</span><span class="kb-ufv">{{ storedAt(detailUnit) }}</span>
          </div>
          <div class="kb-ufield">
            <span class="kb-ufk">被引用</span><span class="kb-ufv">{{ detailUnit.cites ?? 0 }} 次</span>
          </div>
        </div>
      </template>
      <template #footer>
        <el-button @click="detailDialog = false">
          关闭
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.units-tab-layout {
  --kb: #2f6fe4;
  --kbd: #2459c7;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
.kb-query-error {
  margin: 0 0 8px;
  color: #b25220;
  font-size: 12px;
  overflow-wrap: anywhere;
}
/* 标题栏：标题居左，操作按钮（因素图谱 / 新增知识）靠右，同一行。 */
.module-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.module-heading h2 {
  margin: 0;
}
.heading-actions,
.kb-filter-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.heading-actions :deep(.kb-button + .kb-button),
.kb-filter-actions :deep(.kb-button + .kb-button) {
  margin-left: 0;
}

/* 区块标题 */
.kb-sec {
  margin-bottom: 12px;
}
.kb-sec--list {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.kb-sec-hd {
  display: flex;
  align-items: center;
  margin-bottom: 8px;
}
.review-refresh {
  margin-left: auto;
}
.new-entry-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 22px;
}
.new-entry-card {
  min-height: 300px;
  padding: 24px;
  border: 1px solid #dce4ef;
  border-radius: 14px;
  background: #fff;
  color: #172b4d;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}
.new-entry-card:hover,
.new-entry-card:focus-visible {
  border-color: #2455c8;
  box-shadow: 0 6px 18px rgb(36 85 200 / 12%);
  outline: none;
}
.new-entry-card strong {
  display: block;
  font-size: 22px;
}
.new-entry-card > span:not(.new-entry-icon) {
  display: block;
  margin-top: 14px;
  color: #7a8ba3;
  font-size: 14px;
  line-height: 1.7;
}
.new-entry-icon {
  display: grid;
  width: 118px;
  height: 118px;
  margin: 28px auto 0;
  place-items: center;
  border-radius: 16px;
  background: #e8f1fe;
  color: #2f6fe4;
  font-size: 54px;
  font-weight: 300;
}
@media (max-width: 820px) {
  .new-entry-grid {
    grid-template-columns: 1fr;
  }
  .new-entry-card {
    min-height: 180px;
  }
  .new-entry-icon {
    margin-top: 18px;
  }
}
.kb-sec-hd .t {
  position: relative;
  padding-left: 9px;
  font-size: 14px;
  font-weight: 700;
  color: #172b4d;
}
.kb-sec-hd .t::before {
  content: "";
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 13px;
  background: var(--kb);
  border-radius: 2px;
}

/* 知识概览：7 列等分撑满整行（≤1360px 4 列 / ≤820px 2 列），卡片内 icon 左、meta 右，与原型一致 */
.kb-stats {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 10px;
}
.typecard {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 76px;
  padding: 11px 12px;
  border: 1px solid var(--kb-line);
  border-radius: 10px;
  background: #fff;
  cursor: pointer;
}
.typecard:hover {
  background: #f2f7ff;
}
.typecard.on {
  background: #e8f1fe;
  border-color: #b6d2f7;
}
.typecard.on .tc-icon {
  background: #2f6fe4;
  color: #fff;
}
.typecard.on .tc-label {
  color: #2f6fe4;
}
.typecard.on .tc-val b {
  color: #2459c7;
}
.tc-icon {
  flex: 0 0 auto;
  display: inline-flex;
  width: 40px;
  height: 40px;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: #e8f1fe;
  color: #2f6fe4;
  font-size: 20px;
}
.tc-meta {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}
.tc-label {
  font-size: 11px;
  font-weight: 600;
  color: #56616f;
  line-height: 1.3;
  text-align: right;
}
.tc-val {
  display: flex;
  align-items: baseline;
  gap: 4px;
}
.tc-val b {
  color: #17212e;
  font-weight: 700;
  font-size: 24px;
  line-height: 1;
}
.tc-val i {
  font-style: normal;
  font-size: 11px;
  color: #a0a9b6;
}
@media (max-width: 900px) {
  .kb-stats {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@media (max-width: 600px) {
  .kb-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

/* 筛选条：库房 / 知识状态 / 知识来源 + 右侧关键词 */
.kb-filter {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border: 1px solid var(--kb-line);
  border-radius: 10px;
  background: #fff;
}
.kb-fl {
  font-size: 12px;
  color: #56616f;
}
.kb-filter-select {
  width: 220px;
}
.kb-filter-spacer {
  flex: 1;
}
.kb-filter-keyword {
  width: 220px;
}

/* 知识列表：卡片，右侧 132px 操作列，与原型一致 */
.kb-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-right: 2px;
}
.kb-list::-webkit-scrollbar {
  width: 6px;
}
.kb-list::-webkit-scrollbar-thumb {
  border-radius: 6px;
  background: #c4cad3;
}
.kb-unit {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 132px;
  gap: 10px 18px;
  padding: 14px 16px 12px;
  border: 1px solid var(--kb-line);
  border-radius: 12px;
  background: #fff;
}
.kb-ribbon {
  position: absolute;
  right: 0;
  top: 0;
  padding: 2px 10px 2px 8px;
  border-radius: 0 12px 0 8px;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
}
.kb-ribbon::before {
  content: "";
  position: absolute;
  left: -8px;
  top: 0;
  width: 8px;
  height: 8px;
  background: var(--fold);
}
.kb-uhead {
  grid-column: 1;
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding-right: 80px;
}
.kb-utitle {
  color: var(--kb);
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}
.kb-utitle:hover {
  text-decoration: underline;
}
.kb-umain {
  grid-column: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.kb-ucontent {
  margin: 0;
  color: #17212e;
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-line;
}
.kb-ubody {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 20px;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid #eef2f7;
  border-radius: 8px;
  background: #f7f9fc;
}
.kb-ufield {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  min-width: 0;
  font-size: 12px;
  line-height: 1.7;
}
.kb-ufield--full {
  grid-column: 1 / -1;
}
.kb-ufk {
  color: #8a94a3;
  text-align: justify;
  text-align-last: justify;
}
.kb-ufv {
  min-width: 0;
  color: #3a4655;
  overflow-wrap: anywhere;
}
.kb-ureturn {
  grid-column: 1 / -1;
  color: #9a3412;
  font-size: 12px;
  font-weight: 600;
}
.kb-ulock {
  padding: 8px 10px;
  border-radius: 8px;
  background: #f4f6f9;
  color: #56616f;
  font-size: 13px;
}
.kb-lock-btn {
  margin-left: 6px;
}
.kb-uacts {
  grid-column: 2;
  grid-row: 1 / span 2;
  display: flex;
  flex-direction: column;
  gap: 8px;
  justify-content: flex-start;
  border-left: 1px dashed var(--kb-line);
  padding-left: 12px;
}
.kb-ucites {
  font-size: 12px;
  color: #56616f;
}
.kb-ucites b {
  color: var(--kb);
  font-weight: 700;
}
.kb-uflow {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 2px;
  flex-wrap: wrap;
  margin-top: 4px;
  padding-top: 8px;
  border-top: 1px dashed var(--kb-line);
  font-size: 11.5px;
}
.kb-uflow-label {
  margin-right: 6px;
  color: #56616f;
}
.kb-log-toggle {
  margin-left: auto;
  padding: 0;
  color: var(--kb);
  font-size: 12px;
  font-weight: 400;
  white-space: nowrap;
}

/* 通用标签：类型 / 来源 / 库房，色值与原型完全一致 */
.unit-type,
.unit-source,
.unit-library {
  flex: 0 0 auto;
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  border-radius: 6px;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
}
.unit-type {
  padding: 2px 8px;
  font-weight: 700;
}
.unit-type[data-type="事实结论"] {
  background: #e4f2eb;
  color: #0a5b46;
}
.unit-type[data-type="因素机理"] {
  background: #fff1e6;
  color: #9a3412;
}
.unit-type[data-type="分析方法"] {
  background: #eaf5f1;
  color: #0f5c44;
}
.unit-type[data-type="流程知识"] {
  background: #e8f1fe;
  color: #2f6fe4;
}
.unit-type[data-type="问答对"] {
  background: #e6f6f1;
  color: #1b9e84;
}
.unit-type[data-type="研判案例"] {
  background: #fdecec;
  color: #a11b1b;
}
.unit-source {
  padding: 1px 8px;
}
.unit-library {
  padding: 1px 8px;
  background: #eef1f5;
  color: #56616f;
}
.unit-library[data-tone="pending"] {
  background: #fff4e5;
  color: #9a3412;
}
.unit-library[data-tone="shared"] {
  background: #0f5138;
  color: #fff;
}
.unit-library[data-tone="mine"] {
  background: #e6f4f1;
  color: #0f5c44;
}
:global(.unit-detail-dialog .kb-dialog__header) {
  margin-bottom: 14px;
  padding-bottom: 14px;
  border-bottom: 1px solid #e3e7ed;
}
:global(.unit-detail-dialog .kb-dialog__title) {
  font-weight: 700;
}
.unit-quality {
  padding: 2px 8px;
  border-radius: 6px;
  background: #fff1e6;
  color: #9a3412;
  font-size: 12px;
  font-weight: 700;
}
.unit-detail-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}
.unit-detail-hd {
  margin: 0 0 8px;
  color: #172b4d;
  font-size: 14px;
}
.unit-detail-content {
  padding: 12px 14px;
  margin-bottom: 12px;
  border-radius: 8px;
  background: #f7f9fc;
  color: #17212e;
  font-size: 13px;
  line-height: 1.8;
  white-space: pre-line;
}
.unit-detail-fields {
  padding: 0;
  border: 0;
  background: transparent;
}

/* 流转步骤色值，与原型一致 */
.unit-flow-step {
  padding: 2px 8px;
  border-radius: 10px;
  background: #f4f6f9;
  color: #a0a9b6;
  white-space: nowrap;
}
.unit-flow-step[data-state="done"] {
  background: #eef1f5;
  color: #3a4655;
}
.unit-flow-step[data-state="current"] {
  background: #0e7a5e;
  color: #fff;
  font-weight: 600;
}
.unit-flow-arrow {
  margin: 0 2px;
  color: #a0a9b6;
}

.unit-pagination {
  flex: 0 0 auto;
  justify-content: flex-end;
  min-height: 46px;
  padding-top: 10px;
}

.unit-log {
  grid-column: 1 / -1;
  padding: 10px 14px;
  border-radius: 8px;
  background: #f6f8fc;
  color: #425570;
  font-size: 12.5px;
  > div {
    display: grid;
    grid-template-columns: 90px 140px 120px 1fr;
    gap: 12px;
    padding: 4px 0;
  }
}
.province-choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(76px, 1fr));
  gap: 4px;
}
.province-choices :deep(.kb-checkbox) {
  margin-right: 0;
}
.selected-provinces {
  color: #2455c8;
  font-size: 12px;
  font-weight: 600;
}

:global(.share-dialog) {
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 32px);
  overflow: hidden;
}
:global(.share-dialog .kb-dialog__body) {
  min-height: 0;
  overflow-y: auto;
}
:global(.share-dialog .kb-dialog__footer) {
  flex-shrink: 0;
}
.share-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  font-size: 13px;
}
.share-target {
  color: #172b4d;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.share-scope {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.share-scope :deep(.kb-button + .kb-button) {
  margin-left: 0;
}
.share-checks {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}
.share-checks :deep(.kb-checkbox) {
  height: auto;
  margin-right: 0;
}
.share-checks :deep(.kb-checkbox__label) {
  line-height: 1.6;
  white-space: normal;
}

@media (max-width: 900px) {
  .knowledge-overview {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .filter-fields {
    width: 100%;
  }
  .filter-field {
    flex: 1 1 220px;
  }
  .filter-field :deep(.kb-select),
  .filter-field :deep(.kb-input) {
    flex: 1;
    width: auto;
  }
  .filter-actions {
    width: 100%;
    justify-content: flex-end;
  }
  .unit-detail {
    grid-template-columns: minmax(0, 1fr);
  }
  .unit-log > div {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
