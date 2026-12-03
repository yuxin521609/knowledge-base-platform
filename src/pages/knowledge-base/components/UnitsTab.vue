<script lang="ts" setup>
import type { RoleCode, UnitAction, UnitFilterOptions, UnitTypeCode, UnitView } from "../types"
import { useRouter } from "vue-router"
import { getKnowledgeUnit, getKnowledgeUnits, getUnitFilterOptions, runKnowledgeAction } from "../api"
import { actionLabels, qualityLabel } from "../constants"
import { getOwnRegion } from "../role"

const props = defineProps<{ role: RoleCode, selectedId?: string }>()
const emit = defineEmits<{ changed: [], openTodos: [] }>()
const router = useRouter()

const typeDescriptions: Record<UnitTypeCode, string> = {
  fact: "月报统计结论 + 基层跟踪信息",
  mechanism: "因素怎么影响对象，可计算、可调用",
  method: "怎么分析、选哪个模型",
  qa: "提问—确认—补充沉淀的标准回答",
  case: "历史异动复盘：会商类比、规则检验样本"
}

const loading = ref(false)
const loadingMore = ref(false)
const pageRoot = ref<HTMLElement>()
const units = ref<UnitView[]>([])
const total = ref(0)
const counts = ref<Partial<Record<UnitTypeCode, number>>>({})
const currentPage = ref(1)
const hasMore = ref(false)
const filterOptions = ref<UnitFilterOptions>({ unitType: [], libraryScope: [], qualityLevel: [], unitSource: [], unitStage: [] })
const enumsError = ref(false)
const type = ref("all")
const lib = ref<"all" | "pub" | "mine" | "other">("all")
const level = ref("all")
const source = ref("all")
const keyword = ref("")
const openLogId = ref("")
const editingId = ref("")
const editDraft = ref("")
const shareId = ref("")
const shareScope = ref("全网")
const shareProvinces = ref<string[]>([])
const scopeDialog = ref(false)
const scopeMode = ref("全网")
const scopeSelection = ref<string[]>([])
const provinces = ["北京", "天津", "河北", "山西", "辽宁", "吉林", "黑龙江", "上海", "江苏", "浙江", "安徽", "福建", "江西", "山东", "河南", "湖北", "湖南", "广东", "广西", "海南", "重庆", "四川", "贵州", "云南", "陕西", "甘肃", "新疆", "蒙东"]
const desensitized = ref(true)
const keepLocal = ref(true)
// 知识列表每次从接口获取 10 条，滚动到底部再请求下一批。
const pageSize = 10
const countOf = (code: string) => code === "all" ? Object.values(counts.value).reduce((sum, count) => sum + (count || 0), 0) : counts.value[code as UnitTypeCode] || 0
const typeLabel = (value: string) => filterOptions.value.unitType.find(option => option.storedValue === value)?.label || value
const sourceLabel = (value: string) => filterOptions.value.unitSource.find(option => option.storedValue === value)?.label || value
// 审核类动作在卡片审核区展示，其余可执行动作在操作区展示。
const reviewActions: UnitAction[] = ["approve-province", "approve-province-expert", "reject-city", "certify", "reject-expert", "accept-expert", "return-expert", "publish", "trial", "reject-share"]
const cardActions = (unit: UnitView) => unit.actions.filter(action => !reviewActions.includes(action) && !["request-access", "discard-city", "reject-draft", "verify", "revise-return"].includes(action))
const hasReview = (unit: UnitView) => unit.actions.some(action => reviewActions.includes(action))
const ownLibrary = computed(() => getOwnRegion()?.provinceName || ({ fj: "福建", qz: "福建", md: "蒙东", cf: "蒙东", hq: "通用库", ex: "" })[props.role])
const libraryOptions = computed(() => filterOptions.value.libraryScope
  .filter(option => option.code !== "mine" || (props.role !== "hq" && props.role !== "ex"))
  .map(option => ({ value: option.code as typeof lib.value, label: option.label })))
getUnitFilterOptions().then(({ data }) => { filterOptions.value = data }).catch((error) => { enumsError.value = true; ElMessage.error((error as Error).message) })
let scrollHost: HTMLElement | null = null
let requestId = 0

function libraryName(unit: UnitView) {
  if (unit.stage === "c0") return `${unit.city}市 · 地市内`
  if (unit.stage === "c1") return `${unit.city}市 · 待${unit.lib}省审核`
  if (unit.lib === "通用库") return `通用库${unit.origin ? `（源自${unit.origin}）` : ""}`
  return `${unit.lib}库${unit.lib === ownLibrary.value ? "（本省）" : ""}`
}

function libraryTone(unit: UnitView) {
  if (unit.stage === "c0" || unit.stage === "c1") return "pending"
  if (unit.lib === "通用库") return "shared"
  return unit.lib === ownLibrary.value ? "mine" : "other"
}

function flowSteps(unit: UnitView) {
  // 根据地市、省级、总部来源及知识等级生成流转节点和当前状态。
  const inProvince = ["p", "s", "g"].includes(unit.stage)
  const headquartersOrigin = unit.lib === "通用库" && !unit.origin
  const steps: [string, boolean][] = unit.city
    ? [["地市录入", true], ["地市确认", unit.lv >= 1 || unit.stage !== "c0"], ["省级审核", inProvince], ["入省级库", inProvince]]
    : headquartersOrigin ? [["总部录入", true], ["总部认可", unit.lv >= 1]]
      : [["省级录入", true], ["省级认可", unit.lv >= 1]]
  steps.push(["专家认证", unit.lv >= 2])
  if (!headquartersOrigin) steps.push(["省级认可专家认证", unit.lv >= 2 && !unit.expertReviewPending])
  steps.push(["后验验证", unit.lv >= 3])
  if (!headquartersOrigin && unit.type !== "事实结论") {
    steps.push(["申请共享", unit.stage === "s" || unit.stage === "g"], ["总部审核", unit.stage === "g"], ["入通用库", unit.stage === "g"])
  }
  const current = steps.findIndex(([, done]) => !done)
  return steps.map(([label, done], index) => ({
    label: unit.trial && index === steps.length - 1 ? `${label}（试用）` : label,
    state: done ? "done" : index === current ? "current" : "upcoming",
    last: index === steps.length - 1
  }))
}

async function revealSelected(id?: string) {
  // 从待办跳转时单独取目标详情，无需逐页加载到目标位置。
  if (!id) return
  openLogId.value = id
  if (units.value.some(unit => unit.id === id)) return
  try {
    const unit = (await getKnowledgeUnit(id, props.role)).data
    if (props.selectedId === id && !units.value.some(item => item.id === id)) units.value.unshift(unit)
  } catch { ElMessage.warning("所选知识暂不可查看") }
}

function loadMoreOnScroll() {
  if (!scrollHost || loading.value || loadingMore.value || !hasMore.value) return
  if (scrollHost.scrollTop + scrollHost.clientHeight >= scrollHost.scrollHeight - 120) {
    void loadMore()
  }
}

function filters(page: number) {
  return { role: props.role, type: type.value, lib: lib.value, level: level.value, source: source.value, keyword: keyword.value, page, pageSize }
}

async function loadMore() {
  if (!hasMore.value || loadingMore.value) return
  const current = requestId
  let loaded = false
  loadingMore.value = true
  try {
    const page = (await getKnowledgeUnits(filters(currentPage.value + 1))).data
    if (current !== requestId) return
    units.value.push(...page.items.filter(item => !units.value.some(unit => unit.id === item.id)))
    currentPage.value = page.page
    hasMore.value = page.hasMore
    loaded = true
  } catch (error) { ElMessage.error((error as Error).message) } finally {
    if (current === requestId) {
      loadingMore.value = false
      if (loaded) nextTick(loadMoreOnScroll)
    }
  }
}

async function refresh() {
  // 所有筛选由接口处理；新筛选清空旧列表并从第一页重新请求。
  const current = ++requestId
  units.value = []
  total.value = 0
  counts.value = {}
  currentPage.value = 1
  hasMore.value = false
  loadingMore.value = false
  if (scrollHost) scrollHost.scrollTop = 0
  loading.value = true
  try {
    const page = (await getKnowledgeUnits(filters(1))).data
    if (current !== requestId) return
    units.value = page.items
    total.value = page.total
    counts.value = page.counts
    currentPage.value = page.page
    hasMore.value = page.hasMore
    if (props.selectedId) await revealSelected(props.selectedId)
  } catch (error) {
    if (current === requestId) ElMessage.error((error as Error).message)
  } finally {
    if (current === requestId) {
      loading.value = false
      nextTick(loadMoreOnScroll)
    }
  }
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
    } catch { ElMessage.error("复制引用失败") }
    return
  }
  if (action === "request-share") {
    shareId.value = shareId.value === unit.id ? "" : unit.id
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
    } catch { return }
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

async function saveRevision(unit: UnitView) {
  if (!editDraft.value.trim()) { ElMessage.warning("修改内容不能为空"); return }
  try {
    await runKnowledgeAction({ id: unit.id, role: props.role, action: "revise-return", reason: editDraft.value })
    editingId.value = ""
    ElMessage.success(unit.stage === "c0" ? "已保存修改并确认，可提交省级" : "已保存修改，可重新提请专家认证")
    await refresh()
    emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

async function submitShare() {
  // 共享申请要求确认脱敏和保留本省版本，并提交选定的可见范围。
  if (shareScope.value === "指定省份" && !shareProvinces.value.length) { ElMessage.warning("请至少选择一个省份"); return }
  if (!desensitized.value || !keepLocal.value) {
    ElMessage.warning("请先确认已脱敏并保留本省版本")
    return
  }
  try {
    await runKnowledgeAction({ id: shareId.value, role: props.role, action: "request-share", shareScope: shareScope.value === "全网" ? "全网" : `指定省份：${shareProvinces.value.join("、")}` })
    shareId.value = ""
    ElMessage.success("已提交总部审核")
    await refresh()
    emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

function confirmScope() {
  if (scopeMode.value === "指定省份" && !scopeSelection.value.length) {
    ElMessage.warning("请至少选择一个省份")
    return
  }
  shareScope.value = scopeMode.value
  shareProvinces.value = scopeSelection.value.slice()
  scopeDialog.value = false
}

function openScope() {
  scopeMode.value = shareScope.value
  scopeSelection.value = shareProvinces.value.slice()
  scopeDialog.value = true
}

function showUnconfigured(menu = "因素图谱") {
  ElMessage.info(`暂未配置其他菜单：${menu}`)
}

watch([type, lib, level, source, keyword, () => props.role], refresh, { immediate: true })
watch(() => props.selectedId, id => { void revealSelected(id) })
onMounted(() => {
  // 外层页面不滚动，监听 Tab 内容容器以触发渐进加载。
  scrollHost = pageRoot.value?.closest<HTMLElement>(".kb-tabs__content") ?? null
  scrollHost?.addEventListener("scroll", loadMoreOnScroll, { passive: true })
  nextTick(loadMoreOnScroll)
})
onBeforeUnmount(() => scrollHost?.removeEventListener("scroll", loadMoreOnScroll))
</script>

<template>
  <!-- 筛选区、单列知识卡片和共享范围选择由当前 Tab 自行维护。 -->
  <div ref="pageRoot" v-loading="loading || (!filterOptions.unitType.length && !enumsError)">
    <div class="kb-toolbar">
      <span class="kb-toolbar-title">知识单元</span>
      <span class="kb-muted">通用库与本省库叠加调用，本地优先 · 当前 {{ total }} 条</span>
      <el-button @click="showUnconfigured()">因素图谱</el-button>
      <el-button type="primary" :disabled="role === 'ex'" @click="router.push('/knowledge-base/new')">＋ 新增知识</el-button>
    </div>

    <div class="kb-grid">
      <button v-for="option in filterOptions.unitType" :key="option.code" class="type-card" :class="{ selected: type === option.code }" @click="type = option.code">
        <span class="type-card-head"><span class="type-card-name" :data-type="option.code === 'all' ? 'all' : option.label">{{ option.label }}</span></span><strong>{{ countOf(option.code) }}</strong>
        <small>{{ option.code === "all" ? "五类知识单元" : typeDescriptions[option.code as UnitTypeCode] }}</small>
      </button>
    </div>

    <div class="kb-filter unit-filter">
      <span class="filter-label">库房</span><button v-for="option in libraryOptions" :key="option.value" type="button" class="filter-chip" :class="{ active: lib === option.value }" @click="lib = option.value">{{ option.label }}</button>
      <span class="filter-label">质量</span><button v-for="option in filterOptions.qualityLevel" :key="option.code" type="button" class="filter-chip" :class="{ active: level === option.code }" @click="level = option.code">{{ option.label }}</button>
      <span class="filter-label">来源</span><button v-for="option in filterOptions.unitSource" :key="option.code" type="button" class="filter-chip" :class="{ active: source === option.code }" @click="source = option.code">{{ option.label }}</button>
      <el-input v-model="keyword" class="unit-search" clearable placeholder="搜索" />
    </div>

    <div v-if="units.length && filterOptions.unitType.length" class="kb-list unit-list">
      <article v-for="unit in units" :key="unit.id" class="kb-card unit-card">
        <div class="unit-main">
          <div class="unit-heading">
            <span class="unit-type" :data-type="unit.type">{{ typeLabel(unit.type) }}</span>
            <h3>{{ unit.title }}</h3>
            <span class="unit-source" :data-source="unit.how || '文档抽取'">{{ sourceLabel(unit.how || '文档抽取') }}</span>
            <span class="unit-library" :data-tone="libraryTone(unit)">{{ libraryName(unit) }}</span>
          </div>
          <template v-if="!unit.locked">
            <el-input v-if="editingId === unit.id" v-model="editDraft" type="textarea" :rows="5" /><p v-else class="unit-content">{{ unit.content }}</p>
            <div class="unit-meta">出处：{{ unit.src }} · 适用：{{ unit.scope }} · 有效期至 {{ unit.until }} · 贡献：{{ unit.by }}</div>
            <div v-if="unit.use" class="unit-usage">调用方：{{ unit.use }}</div>
            <div v-if="unit.returnReason" class="unit-return">退回修改意见：{{ unit.returnReason }}</div>
          </template>
          <div v-else class="unit-locked">
            他省本地知识：目录可见，内容需授权。
            <el-button v-if="unit.actions.includes('request-access')" link size="small" @click="doAction(unit, 'request-access')">申请查看</el-button>
            <span v-else-if="unit.accessStatus === 'pending'">授权申请中…</span>
            <span v-else-if="unit.accessStatus === 'denied'">授权未通过</span>
          </div>
        </div>
        <div class="unit-side">
          <div class="unit-quality" :data-level="unit.lv">
            <span v-for="option in filterOptions.qualityLevel.filter(item => item.code !== 'all')" :key="option.code" :class="{ complete: Number(option.code) <= unit.lv }">{{ option.label }}</span>
          </div>
          <div class="unit-metrics">被引用 <b>{{ unit.cites }}</b> 次 · 命中率 <b>{{ unit.hit }}</b></div>
          <div class="unit-actions">
            <template v-if="editingId === unit.id"><el-button size="small" type="primary" @click="saveRevision(unit)">保存并确认</el-button></template>
            <template v-else>
              <el-button v-if="hasReview(unit)" size="small" type="primary" @click="emit('openTodos')">去审核</el-button>
              <el-button v-for="action in cardActions(unit)" :key="action" size="small" :type="action === 'request-share' || action === 'confirm-city' || action === 'submit-province' || action === 'recognize' ? 'primary' : 'default'" @click="doAction(unit, action)">{{ actionLabels[action] }}</el-button>
              <el-button v-if="unit.actions.includes('revise-return')" size="small" @click="editingId = unit.id; editDraft = unit.content">修改</el-button>
              <el-button v-if="unit.rule && !unit.locked" size="small" @click="showUnconfigured('知识规则')">规则 {{ unit.rule.split(' ')[0] }}</el-button>
              <el-button v-if="unit.stage === 'c1' && (role === 'qz' || role === 'cf')" size="small" disabled>省级审核中</el-button>
              <el-button v-if="unit.stage === 'p' && unit.lv === 1 && (role === 'fj' || role === 'md') && unit.lib === ownLibrary && !unit.actions.includes('request-expert')" size="small" disabled>专家认证中</el-button>
              <el-button v-if="unit.stage === 's' && (role === 'fj' || role === 'md') && unit.lib === ownLibrary" size="small" disabled>总部审核中</el-button>
              <el-button v-if="unit.stage === 'g' && unit.origin === ownLibrary" size="small" disabled>{{ unit.trial ? '通用库试用中' : '已入通用库' }}</el-button>
            </template>
          </div>
        </div>
        <div class="unit-flow">
          <span class="unit-flow-label">流转</span>
          <template v-for="(step, index) in flowSteps(unit)" :key="index">
            <span class="unit-flow-step" :data-state="step.state">{{ step.label }}</span>
            <span v-if="!step.last" class="unit-flow-arrow">›</span>
          </template>
          <el-button v-if="!unit.locked" class="unit-log-toggle" link size="small" @click="toggleLog(unit)">{{ openLogId === unit.id ? '收起流转记录' : `流转记录（${unit.log.length}）` }}</el-button>
        </div>
        <div v-if="openLogId === unit.id && !unit.locked" class="unit-log">
          <div v-for="(entry, index) in unit.log" :key="index"><span>{{ entry[0] }}</span><strong>{{ entry[1] }}</strong><span>{{ entry[2] }}</span><span>{{ entry[3] }}</span></div>
        </div>
        <div v-if="shareId === unit.id" class="share-panel">
          <strong>申请全网共享</strong>
          <div class="kb-actions"><span>申请适用范围</span><el-button v-for="item in ['全网', '指定省份']" :key="item" size="small" :type="shareScope === item ? 'primary' : 'default'" @click="item === '全网' ? (shareScope = '全网', shareProvinces = []) : openScope()">{{ item }}</el-button><span v-if="shareScope === '指定省份'" class="selected-provinces">已选省份：{{ shareProvinces.join('、') }}</span></div>
          <div>后验证据（自动带出）：命中 {{ unit.hit }} · 被引用 {{ unit.cites }} 次 · 质量 {{ qualityLabel(unit.lv, filterOptions.qualityLevel) }}</div>
          <div><el-checkbox v-model="desensitized">已脱敏（去掉企业名称、用户号）</el-checkbox><el-checkbox v-model="keepLocal">保留本省版本，调用时本省仍优先</el-checkbox></div>
          <div class="kb-actions"><el-button size="small" @click="shareId = ''">取消</el-button><el-button size="small" type="primary" @click="submitShare">提交总部审核</el-button></div>
        </div>
      </article>
    </div>
    <div v-if="total > pageSize" class="load-more-hint">{{ loadingMore ? '正在加载…' : hasMore ? '向下滚动加载更多' : '已加载全部' }} · 第 {{ currentPage }} 页 · 已显示 {{ units.length }} / {{ total }} 条</div>
    <el-empty v-if="enumsError" description="知识枚举加载失败" />
    <el-empty v-else-if="!loading && !units.length" description="当前筛选条件下暂无知识单元" />
    <el-dialog v-model="scopeDialog" title="选择共享范围" width="620px"><div class="scope-dialog-body"><span>共享范围</span><div class="kb-actions"><el-button :type="scopeMode === '全网' ? 'primary' : 'default'" @click="scopeMode = '全网'">全网</el-button><el-button :type="scopeMode === '指定省份' ? 'primary' : 'default'" @click="scopeMode = '指定省份'">指定省份</el-button></div><template v-if="scopeMode === '指定省份'"><span>选择省份（可多选）</span><el-checkbox-group v-model="scopeSelection" class="province-choices"><el-checkbox v-for="province in provinces" :key="province" :value="province">{{ province }}</el-checkbox></el-checkbox-group></template><div class="selected-provinces">{{ scopeMode === '全网' ? '全网共享' : scopeSelection.length ? `已选 ${scopeSelection.length} 个省份：${scopeSelection.join('、')}` : '尚未选择省份' }}</div></div><template #footer><el-button @click="scopeDialog = false">取消</el-button><el-button type="primary" @click="confirmScope">确认范围</el-button></template></el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.kb-filter.unit-filter { align-items: center; gap: 8px; padding: 12px 16px; border-color: var(--kb-line); border-radius: 12px; background: #fff; }
.filter-label { color: var(--kb-muted); font-size: 13px; }
.filter-label:not(:first-child) { margin-left: 16px; }
.filter-chip { min-height: 32px; padding: 4px 12px; border: 1px solid #ccd6e5; border-radius: 18px; background: #fff; color: #425570; font-size: 13px; cursor: pointer; }
.filter-chip:hover { border-color: #8eaae4; color: #2455c8; }
.filter-chip.active { border-color: #2455c8; background: #2455c8; color: #fff; }
.unit-search { width: 160px; margin-left: auto; }

.load-more-hint {
  padding: 18px 0 4px;
  color: var(--kb-muted);
  font-size: 13px;
  text-align: center;
}

.unit-list .unit-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 250px;
  gap: 8px 18px;
  align-items: start;
  padding: 14px 16px;
}

.unit-main,
.unit-side { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.unit-side { gap: 8px; }

.unit-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.unit-card .unit-heading h3 { min-width: 0; flex: none; font-size: 14px; }
.unit-type,
.unit-source,
.unit-library { display: inline-block; border-radius: 6px; white-space: nowrap; }
.unit-type { padding: 2px 8px; font-size: 12px; font-weight: 700; }
.unit-type[data-type="事实结论"] { background: #e8eef9; color: #163b94; }
.unit-type[data-type="因素机理"] { background: #fff1e6; color: #9a3412; }
.unit-type[data-type="分析方法"] { background: #eaf5f1; color: #0f5c44; }
.unit-type[data-type="问答对"] { background: #f3eefb; color: #5b2e9c; }
.unit-type[data-type="研判案例"] { background: #fdecec; color: #a11b1b; }
.unit-source { padding: 1px 6px; font-size: 11px; background: #eef1f5; color: #3a4655; }
.unit-source[data-source="人工录入"] { background: #e6f4f1; color: #0f5c44; }
.unit-source[data-source="流程沉淀"] { background: #f3eefb; color: #5b2e9c; }
.unit-library { padding: 1px 8px; font-size: 12px; background: #eef1f5; color: #56616f; }
.unit-library[data-tone="pending"] { background: #fff4e5; color: #9a3412; }
.unit-library[data-tone="shared"] { background: #14325e; color: #fff; }
.unit-library[data-tone="mine"] { background: #e6f4f1; color: #0f5c44; }
.unit-content { margin: 0; color: #17212e; font-size: 13px; line-height: 1.7; white-space: pre-line; }
.unit-meta { color: #56616f; font-size: 12px; line-height: 1.6; }
.unit-usage { color: #3b3f9e; font-size: 12px; line-height: 1.6; }
.unit-locked { padding: 8px 10px; border-radius: 8px; background: #f4f6f9; color: #56616f; font-size: 13px; }
.unit-locked :deep(.kb-button) { margin-left: 6px; }

.unit-quality { display: flex; gap: 4px; }
.unit-quality span { flex: 1; padding: 3px 0; border-radius: 4px; background: #f4f6f9; color: #a0a9b6; font-size: 11px; text-align: center; white-space: nowrap; }
.unit-quality[data-level="0"] .complete { background: #eef1f5; color: #3a4655; font-weight: 600; }
.unit-quality[data-level="1"] .complete { background: #e8eef9; color: #163b94; font-weight: 600; }
.unit-quality[data-level="2"] .complete { background: #fff4e5; color: #9a3412; font-weight: 600; }
.unit-quality[data-level="3"] .complete { background: #e7f6ec; color: #1b6b36; font-weight: 600; }
.unit-metrics { color: #56616f; font-size: 12px; }
.unit-metrics b { color: #17212e; }
.unit-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.unit-actions :deep(.kb-button + .kb-button) { margin-left: 0; }
.unit-flow .unit-log-toggle { margin-left: auto; padding: 0; color: #2455c8; font-size: 12px; font-weight: 400; white-space: nowrap; }

.unit-flow {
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
.unit-flow-label { margin-right: 6px; color: #56616f; }
.unit-return { color: #9a3412; font-size: 12px; font-weight: 600; }
.province-choices { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.province-choices :deep(.kb-checkbox) { margin-right: 0; }
.scope-dialog-body { display: flex; flex-direction: column; gap: 12px; }
.selected-provinces { color: #2455c8; font-size: 12px; font-weight: 600; }
.unit-flow-step { padding: 2px 8px; border-radius: 10px; background: #f4f6f9; color: #a0a9b6; white-space: nowrap; }
.unit-flow-step[data-state="done"] { background: #e7f6ec; color: #1b6b36; }
.unit-flow-step[data-state="current"] { background: #1f4fc4; color: #fff; font-weight: 600; }
.unit-flow-arrow { margin: 0 2px; color: #a0a9b6; }

.unit-log {
  grid-column: 1 / -1;
  padding: 10px 14px;
  border-radius: 8px;
  background: #f6f8fc;
  color: #425570;
  font-size: 12.5px;
  > div { display: grid; grid-template-columns: 90px 140px 120px 1fr; gap: 12px; padding: 4px 0; }
}

.share-panel {
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 14px;
  padding: 16px;
  border: 1px solid #c7d7f5;
  border-radius: 10px;
  background: #f6f9ff;
  font-size: 13px;
}

.type-card {
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  gap: 2px;
  min-height: 96px;
  text-align: left;
  padding: 10px 16px;
  border: 1px solid var(--kb-line);
  border-radius: 10px;
  background: #fff;
  color: var(--kb-ink);
  font-size: 14px;
  cursor: pointer;
  transition: border-color .2s, background .2s;
  .type-card-head { display: flex; align-items: center; width: 100%; min-height: 28px; font-size: 15px; font-weight: 600; }
  .type-card-name:not([data-type="all"]) { padding: 2px 8px; border-radius: 6px; font-size: 13px; font-weight: 700; }
  .type-card-name[data-type="事实结论"] { background: #e8eef9; color: #163b94; }
  .type-card-name[data-type="因素机理"] { background: #fff1e6; color: #9a3412; }
  .type-card-name[data-type="分析方法"] { background: #eaf5f1; color: #0f5c44; }
  .type-card-name[data-type="问答对"] { background: #f3eefb; color: #5b2e9c; }
  .type-card-name[data-type="研判案例"] { background: #fdecec; color: #a11b1b; }
  strong { color: #2455c8; font-size: 23px; line-height: 1; }
  small { display: block; color: var(--kb-muted); font-size: 12.5px; line-height: 1.4; }
  &:hover { border-color: #8eaae4; }
  &.selected { border-color: #2455c8; background: #f7faff; box-shadow: inset 0 0 0 1px #2455c8; }
}

@media (max-width: 900px) {
  .filter-label:not(:first-child) { margin-left: 0; }
  .unit-search { width: 100%; margin-left: 0; }
  .unit-list .unit-card { grid-template-columns: minmax(0, 1fr); }
  .unit-log > div { grid-template-columns: 1fr 1fr; }
}
</style>
