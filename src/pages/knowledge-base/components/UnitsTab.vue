<script lang="ts" setup>
import type { RoleCode, UnitAction, UnitFilterOptions, UnitTypeCode, UnitView } from "../types"
import { useRouter } from "vue-router"
import { getKnowledgeUnit, getKnowledgeUnits, getUnitFilterOptions, runKnowledgeAction } from "../api"
import { confirmAction } from "../confirm"
import { actionLabels, qualityLabel } from "../constants"
import { flowStatus, flowSteps } from "../flow"
import { getOwnRegion } from "../role"

const props = defineProps<{ role: RoleCode, selectedId?: string, shareRequested?: boolean }>()
const emit = defineEmits<{ changed: [], openTodos: [], shareOpened: [] }>()
const router = useRouter()

const loading = ref(false)
const listHost = ref<HTMLElement>()
const units = ref<UnitView[]>([])
const total = ref(0)
const counts = ref<Partial<Record<UnitTypeCode, number>>>({})
const currentPage = ref(1)
const filterOptions = ref<UnitFilterOptions>({ unitType: [], libraryScope: [], qualityLevel: [], unitSource: [], unitStage: [] })
const enumsError = ref(false)
const type = ref("all")
const lib = ref<"all" | "pub" | "mine" | "other">("all")
const level = ref("all")
const source = ref("all")
const keyword = ref("")
const appliedKeyword = ref("")
const expandedId = ref("")
const openLogId = ref("")
const editingId = ref("")
const editDraft = ref("")
const shareId = ref("")
const shareDialog = ref(false)
const shareTitle = computed(() => units.value.find(unit => unit.id === shareId.value)?.title || "")
const shareScope = ref("全网")
const shareProvinces = ref<string[]>([])
const provinces = ["北京", "天津", "河北", "山西", "辽宁", "吉林", "黑龙江", "上海", "江苏", "浙江", "安徽", "福建", "江西", "山东", "河南", "湖北", "湖南", "广东", "广西", "海南", "重庆", "四川", "贵州", "云南", "陕西", "甘肃", "新疆", "蒙东"]
const desensitized = ref(true)
const keepLocal = ref(true)
// 列表按页请求，每页只获取 10 条。
const pageSize = ref(10)
const countOf = (code: string) => code === "all" ? Object.values(counts.value).reduce((sum, count) => sum + (count || 0), 0) : counts.value[code as UnitTypeCode] || 0
const typeLabel = (value: string) => filterOptions.value.unitType.find(option => option.storedValue === value)?.label || value
const sourceLabel = (value: string) => filterOptions.value.unitSource.find(option => option.storedValue === value)?.label || value
// 审核类动作在卡片审核区展示，其余可执行动作在操作区展示。
const reviewActions: UnitAction[] = ["approve-province", "approve-province-expert", "reject-city", "certify", "reject-expert", "accept-expert", "return-expert", "publish", "trial", "reject-share"]
const cardActions = (unit: UnitView) => unit.actions.filter(action => !reviewActions.includes(action) && !["request-access", "discard-city", "reject-draft", "verify", "revise-return"].includes(action))
const primaryAction = (unit: UnitView) => cardActions(unit).find(action => action !== "cite")
const hasReview = (unit: UnitView) => unit.actions.some(action => reviewActions.includes(action))
const ownLibrary = computed(() => getOwnRegion()?.provinceName || ({ fj: "福建", qz: "福建", md: "蒙东", cf: "蒙东", hq: "通用库", ex: "" })[props.role])
const libraryOptions = computed(() => filterOptions.value.libraryScope
  .filter(option => option.code !== "mine" || (props.role !== "hq" && props.role !== "ex"))
  .map(option => ({ value: option.code as typeof lib.value, label: option.label })))
getUnitFilterOptions().then(({ data }) => { filterOptions.value = data }).catch((error) => { enumsError.value = true; ElMessage.error((error as Error).message) })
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

function statusTone(status: string) {
  if (status.includes("专家认证")) return "expert"
  if (status === "后验验证") return "verify"
  if (status.includes("共享")) return "share"
  if (status.includes("审核") || status.includes("确认")) return "review"
  if (status.includes("认可") || status.startsWith("入")) return "approved"
  return "draft"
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
    } catch { ElMessage.warning("所选知识暂不可查看") }
  }
  const selected = units.value.find(unit => unit.id === id)
  if (props.shareRequested && selected?.actions.includes("request-share")) {
    await doAction(selected, "request-share")
    emit("shareOpened")
  }
}

function filters(page: number) {
  return { role: props.role, type: type.value, lib: lib.value, level: level.value, source: source.value, keyword: appliedKeyword.value, page, pageSize: pageSize.value }
}

async function loadPage(pageNumber = 1) {
  // 每次仅请求当前页；请求序号避免切换筛选时旧响应覆盖新列表。
  const current = ++requestId
  units.value = []
  expandedId.value = ""
  openLogId.value = ""
  if (listHost.value) listHost.value.scrollTop = 0
  loading.value = true
  try {
    const page = (await getKnowledgeUnits(filters(pageNumber))).data
    if (current !== requestId) return
    units.value = page.items
    total.value = page.total
    counts.value = page.counts
    currentPage.value = page.page
    if (props.selectedId) await revealSelected(props.selectedId)
  } catch (error) {
    if (current === requestId) ElMessage.error((error as Error).message)
  } finally {
    if (current === requestId) loading.value = false
  }
}

function refresh() { return loadPage(1) }
function changePageSize(size: number) { pageSize.value = size; currentPage.value = 1; void refresh() }
function search() { appliedKeyword.value = keyword.value.trim(); void refresh() }
function resetFilters() {
  const resetType = type.value !== "all"
  type.value = "all"
  lib.value = "all"
  level.value = "all"
  source.value = "all"
  keyword.value = ""
  appliedKeyword.value = ""
  if (!resetType) void refresh()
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
    } catch { return }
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

async function saveRevision(unit: UnitView) {
  if (!editDraft.value.trim()) { ElMessage.warning("修改内容不能为空"); return }
  if (!await confirmAction("保存修改并重新确认", unit.title)) return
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
    if (!await confirmAction("提交共享申请", shareTitle.value || shareId.value)) return
    await runKnowledgeAction({ id: shareId.value, role: props.role, action: "request-share", shareScope: shareScope.value === "全网" ? "全网" : `指定省份：${shareProvinces.value.join("、")}` })
    shareDialog.value = false
    ElMessage.success("已提交总部审核")
    await refresh()
    emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

function showUnconfigured(menu = "因素图谱") {
  ElMessage.info(`暂未配置其他菜单：${menu}`)
}

watch([type, () => props.role], refresh, { immediate: true })
watch(() => props.selectedId, id => { void revealSelected(id) })
</script>

<template>
  <!-- 筛选区、分页知识列表和共享范围选择由当前 Tab 自行维护。 -->
  <div v-loading="loading || (!filterOptions.unitType.length && !enumsError)" class="units-tab-layout">
    <div class="kb-filter unit-filter">
      <div class="filter-fields">
        <label class="filter-field"><span>库房</span><el-select v-model="lib"><el-option v-for="option in libraryOptions" :key="option.value" :label="option.label" :value="option.value" /></el-select></label>
        <label class="filter-field"><span>质量</span><el-select v-model="level"><el-option v-for="option in filterOptions.qualityLevel" :key="option.code" :label="option.label" :value="option.code" /></el-select></label>
        <label class="filter-field"><span>来源</span><el-select v-model="source"><el-option v-for="option in filterOptions.unitSource" :key="option.code" :label="option.label" :value="option.code" /></el-select></label>
        <label class="filter-field"><span>名称</span><el-input v-model="keyword" clearable placeholder="请输入知识名称" @keyup.enter="search" /></label>
      </div>
      <div class="filter-actions"><el-button type="primary" @click="search">搜索</el-button><el-button @click="resetFilters">重置</el-button></div>
    </div>

    <div class="unit-type-toolbar">
      <div class="unit-types" role="tablist" aria-label="知识类型">
        <button v-for="option in filterOptions.unitType" :key="option.code" type="button" role="tab" class="type-tab" :class="{ selected: type === option.code }" :aria-selected="type === option.code" @click="type = option.code">
          {{ option.label }} <span class="type-count">{{ countOf(option.code) }}</span>
        </button>
      </div>
      <div class="unit-type-actions"><el-button @click="showUnconfigured()">因素图谱</el-button><el-button type="primary" :disabled="role === 'ex'" @click="router.push('/knowledge-base/new')">＋ 新增知识</el-button></div>
    </div>

    <div v-if="units.length && filterOptions.unitType.length" ref="listHost" class="unit-list-wrap">
      <div class="unit-list-head"><span aria-hidden="true"></span><span>知识名称</span><span>类型</span><span>库房</span><span>来源</span><span>质量</span><span>流转状态</span><span>操作</span></div>
      <div class="unit-list">
      <article v-for="unit in units" :key="unit.id" class="unit-row" :data-id="unit.id">
        <div class="unit-summary" @click="expandedId = expandedId === unit.id ? '' : unit.id">
          <button type="button" class="unit-expand" :class="{ 'unit-expand--open': expandedId === unit.id }" :aria-label="expandedId === unit.id ? '收起详情' : '展开详情'" :aria-expanded="expandedId === unit.id" @click.stop="expandedId = expandedId === unit.id ? '' : unit.id"></button>
          <button type="button" class="unit-title" :aria-expanded="expandedId === unit.id" @click.stop="expandedId = expandedId === unit.id ? '' : unit.id">{{ unit.title }}</button>
          <span class="unit-type" :data-type="unit.type">{{ typeLabel(unit.type) }}</span>
          <span class="unit-library" :data-tone="libraryTone(unit)">{{ libraryName(unit) }}</span>
          <span class="unit-source" :data-source="unit.how || '文档抽取'">{{ sourceLabel(unit.how || '文档抽取') }}</span>
          <span class="unit-level">{{ qualityLabel(unit.lv, filterOptions.qualityLevel) }}</span>
          <span class="unit-flow-status" :data-tone="statusTone(unit.flowStatus || flowStatus(unit))">{{ unit.flowStatus || flowStatus(unit) }}</span>
          <div class="unit-actions" @click.stop>
            <el-button v-if="hasReview(unit)" class="kb-list-action kb-list-action--secondary" size="small" @click="emit('openTodos')">去审核</el-button>
            <el-button v-else-if="primaryAction(unit)" class="kb-list-action kb-list-action--primary" size="small" @click="doAction(unit, primaryAction(unit)!)">{{ actionLabels[primaryAction(unit)!] }}</el-button>
            <el-button v-else-if="unit.actions.includes('cite')" class="kb-list-action kb-list-action--secondary" size="small" @click="doAction(unit, 'cite')">复制引用</el-button>
            <el-button v-if="unit.locked && unit.actions.includes('request-access')" class="kb-list-action kb-list-action--secondary" size="small" @click="doAction(unit, 'request-access')">申请查看</el-button>
          </div>
        </div>
        <div v-if="expandedId === unit.id" class="unit-detail">
        <div class="unit-main">
          <template v-if="!unit.locked">
            <el-input v-if="editingId === unit.id" v-model="editDraft" type="textarea" :rows="5" /><p v-else class="unit-content">{{ unit.content }}</p>
            <div class="unit-meta">出处：{{ unit.src }} · 适用：{{ unit.scope }} · 有效期至 {{ unit.until }} · 贡献：{{ unit.by }}</div>
            <div v-if="unit.use" class="unit-usage">调用方：{{ unit.use }}</div>
            <div v-if="unit.returnReason" class="unit-return">退回修改意见：{{ unit.returnReason }}</div>
          </template>
          <div v-else class="unit-locked">
            他省本地知识：目录可见，内容需授权。
            <span v-if="unit.accessStatus === 'pending'">授权申请中…</span>
            <span v-else-if="unit.accessStatus === 'denied'">授权未通过</span>
          </div>
        </div>
        <div class="unit-side">
          <div class="unit-quality" :data-level="unit.lv">
            <span v-for="option in filterOptions.qualityLevel.filter(item => item.code !== 'all')" :key="option.code" :class="{ complete: Number(option.code) <= unit.lv }">{{ option.label }}</span>
          </div>
          <div class="unit-actions">
            <template v-if="editingId === unit.id"><el-button class="kb-list-action kb-list-action--primary" size="small" @click="saveRevision(unit)">保存并确认</el-button></template>
            <template v-else>
              <el-button v-if="hasReview(unit)" class="kb-list-action kb-list-action--secondary" size="small" @click="emit('openTodos')">去审核</el-button>
              <el-button v-for="action in cardActions(unit)" :key="action" size="small" :class="['kb-list-action', action === primaryAction(unit) ? 'kb-list-action--primary' : 'kb-list-action--secondary']" @click="doAction(unit, action)">{{ actionLabels[action] }}</el-button>
              <el-button v-if="unit.actions.includes('revise-return')" class="kb-list-action kb-list-action--secondary" size="small" @click="editingId = unit.id; editDraft = unit.content">修改</el-button>
              <el-button v-if="unit.rule && !unit.locked" class="kb-list-action kb-list-action--secondary" size="small" @click="showUnconfigured('知识规则')">规则 {{ unit.rule.split(' ')[0] }}</el-button>
              <el-button v-if="unit.stage === 'c1' && (role === 'qz' || role === 'cf')" class="kb-list-action kb-list-action--secondary" size="small" disabled>省级审核中</el-button>
              <el-button v-if="unit.stage === 'p' && unit.lv === 1 && (role === 'fj' || role === 'md') && unit.lib === ownLibrary && !unit.actions.includes('request-expert')" class="kb-list-action kb-list-action--secondary" size="small" disabled>专家认证中</el-button>
              <el-button v-if="unit.stage === 's' && (role === 'fj' || role === 'md') && unit.lib === ownLibrary" class="kb-list-action kb-list-action--secondary" size="small" disabled>总部审核中</el-button>
              <el-button v-if="unit.stage === 'g' && unit.origin === ownLibrary" class="kb-list-action kb-list-action--secondary" size="small" disabled>{{ unit.trial ? '通用库试用中' : '已入通用库' }}</el-button>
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
        </div>
      </article>
      </div>
    </div>
    <el-pagination class="unit-pagination" background :current-page="currentPage" :page-size="pageSize" :page-sizes="[10, 20, 50]" :total="total" layout="total, prev, pager, next, sizes, jumper" @current-change="loadPage" @size-change="changePageSize" />
    <el-empty v-if="enumsError" description="知识枚举加载失败" />
    <el-empty v-else-if="!loading && !units.length" description="当前筛选条件下暂无知识单元" />
    <el-dialog v-model="shareDialog" class="share-dialog" title="申请全网共享" width="min(620px, calc(100vw - 32px))" align-center append-to-body :close-on-click-modal="false">
      <div class="share-dialog-body">
        <strong class="share-target">{{ shareTitle }}</strong>
        <div class="share-scope"><span>申请适用范围</span><el-button v-for="item in ['全网', '指定省份']" :key="item" size="small" :type="shareScope === item ? 'primary' : 'default'" @click="shareScope = item; shareProvinces = []">{{ item }}</el-button></div>
        <template v-if="shareScope === '指定省份'">
          <el-checkbox-group v-model="shareProvinces" class="province-choices"><el-checkbox v-for="province in provinces" :key="province" :value="province">{{ province }}</el-checkbox></el-checkbox-group>
          <div class="selected-provinces">{{ shareProvinces.length ? `已选 ${shareProvinces.length} 个省份：${shareProvinces.join('、')}` : '请选择共享省份（可多选）' }}</div>
        </template>
        <div class="share-checks"><el-checkbox v-model="desensitized">已脱敏（去掉企业名称、用户号）</el-checkbox><el-checkbox v-model="keepLocal">保留本省版本，调用时本省仍优先</el-checkbox></div>
      </div>
      <template #footer><el-button @click="shareDialog = false">取消</el-button><el-button type="primary" @click="submitShare">提交总部审核</el-button></template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.units-tab-layout { display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; }
.unit-type-toolbar { display: flex; align-items: center; gap: 12px; flex: 0 0 auto; min-width: 0; padding: 8px 12px; border: 1px solid var(--kb-line); border-bottom: 0; border-radius: 10px 10px 0 0; background: #fff; }
.unit-types { display: flex; gap: 4px; flex: 0 1 auto; min-width: 0; padding: 3px 0; overflow-x: auto; scrollbar-color: #c4cad3 transparent; scrollbar-width: thin; }
.unit-types::-webkit-scrollbar { height: 4px; }
.unit-types::-webkit-scrollbar-thumb { border-radius: 4px; background: #c4cad3; }
.unit-type-actions { display: flex; flex: 0 0 auto; gap: 8px; margin-left: auto; }
.unit-type-actions :deep(.kb-button + .kb-button) { margin-left: 0; }
.type-tab { display: inline-flex; flex: 0 0 auto; align-items: center; gap: 7px; min-height: 34px; padding: 5px 12px; border: 1px solid transparent; border-radius: 5px; background: transparent; color: #627087; font-size: 13px; white-space: nowrap; cursor: pointer; }
.type-tab:hover { background: #f3f6fb; color: #2455c8; }
.type-tab.selected { border-color: #c8d9fa; background: #edf3ff; color: #2455c8; font-weight: 600; }
.type-count { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-width: 22px; height: 22px; padding: 0 5px; border-radius: 11px; background: #eef1f5; color: #56616f; font-size: inherit; line-height: 1; }
.type-tab.selected .type-count { background: #fff; color: #2455c8; }
.kb-filter.unit-filter { align-items: center; justify-content: space-between; gap: 12px 18px; flex: 0 0 auto; padding: 14px 16px; border-color: var(--kb-line); border-radius: 10px; background: #fff; }
.filter-fields { display: flex; align-items: center; gap: 12px 18px; flex-wrap: wrap; }
.filter-field { display: flex; align-items: center; gap: 8px; color: #56616f; font-size: 12px; white-space: nowrap; }
.filter-field :deep(.kb-select), .filter-field :deep(.kb-input) { width: 240px; }
.filter-actions { display: flex; flex: 0 0 auto; gap: 8px; margin-left: auto; }
.filter-actions :deep(.kb-button + .kb-button) { margin-left: 0; }
.unit-list-wrap { flex: 1 1 auto; min-height: 0; overflow: auto; border: 1px solid var(--kb-line); border-radius: 0 0 10px 10px; background: #fff; }
.unit-list-head, .unit-summary { display: grid; grid-template-columns: 48px minmax(190px, 2fr) 120px minmax(125px, 1fr) 120px 130px 150px 190px; gap: 12px; align-items: center; min-width: 1200px; padding: 12px 16px; text-align: left; }
.unit-list-head { position: sticky; top: 0; z-index: 1; background: #f5f8fc; color: #50617a; font-size: 12px; font-weight: 600; }
.unit-row + .unit-row { border-top: 1px solid #edf1f6; }
.unit-summary { min-height: 66px; color: #263b59; font-size: 13px; cursor: pointer; }
.unit-row:hover .unit-summary { background: #f8fbff; }
.unit-expand { display: grid; justify-self: center; width: 26px; height: 26px; place-items: center; padding: 0; border: 0; border-radius: 5px; background: transparent; color: #7b8798; cursor: pointer; }
.unit-expand:hover { background: #eef3ff; color: #2455c8; }
.unit-expand::before { width: 7px; height: 7px; border-right: 1.5px solid currentcolor; border-bottom: 1.5px solid currentcolor; content: ""; transform: rotate(-45deg); transition: transform 0.2s; }
.unit-expand--open::before { transform: rotate(45deg); }
.unit-title { overflow: hidden; padding: 0; border: 0; background: none; color: #254876; font-size: 13px; font-weight: 600; text-align: left; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.unit-title:hover { color: #2455c8; text-decoration: underline; }
.unit-level { color: #425570; }
.unit-flow-status { justify-self: start; padding: 3px 8px; border-radius: 10px; background: #eef1f5; color: #56616f; font-size: 12px; font-weight: 600; white-space: nowrap; }
.unit-flow-status[data-tone="review"] { background: #fff4e5; color: #9a3412; }
.unit-flow-status[data-tone="expert"] { background: #f3eefb; color: #5b2e9c; }
.unit-flow-status[data-tone="verify"] { background: #e6f4f1; color: #0f5c44; }
.unit-flow-status[data-tone="share"] { background: #edf3ff; color: #2455c8; }
.unit-flow-status[data-tone="approved"] { background: #e7f6ec; color: #1b6b36; }
.unit-summary .unit-actions { align-items: center; flex-wrap: nowrap; gap: 8px; white-space: nowrap; }
.unit-detail { display: grid; grid-template-columns: minmax(0, 1fr) 250px; gap: 8px 18px; padding: 16px 20px; border-top: 1px solid #e6edf5; background: #fbfcff; }
.unit-pagination { flex: 0 0 auto; justify-content: flex-end; min-height: 46px; padding-top: 10px; }

.unit-main,
.unit-side { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.unit-side { gap: 8px; }

.unit-type,
.unit-source,
.unit-library { display: inline-block; justify-self: start; max-width: 100%; overflow: hidden; border-radius: 6px; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.unit-type { padding: 2px 8px; font-weight: 700; }
.unit-type[data-type="事实结论"] { background: #e8eef9; color: #163b94; }
.unit-type[data-type="因素机理"] { background: #fff1e6; color: #9a3412; }
.unit-type[data-type="分析方法"] { background: #eaf5f1; color: #0f5c44; }
.unit-type[data-type="问答对"] { background: #f3eefb; color: #5b2e9c; }
.unit-type[data-type="研判案例"] { background: #fdecec; color: #a11b1b; }
.unit-source { padding: 1px 6px; background: #eef1f5; color: #3a4655; }
.unit-source[data-source="人工录入"] { background: #e6f4f1; color: #0f5c44; }
.unit-source[data-source="流程沉淀"] { background: #f3eefb; color: #5b2e9c; }
.unit-library { padding: 1px 8px; background: #eef1f5; color: #56616f; }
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
.province-choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(76px, 1fr)); gap: 4px; }
.province-choices :deep(.kb-checkbox) { margin-right: 0; }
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
  .filter-fields { width: 100%; }
  .filter-field { flex: 1 1 220px; }
  .filter-field :deep(.kb-select), .filter-field :deep(.kb-input) { flex: 1; width: auto; }
  .filter-actions { width: 100%; justify-content: flex-end; }
  .unit-detail { grid-template-columns: minmax(0, 1fr); }
  .unit-log > div { grid-template-columns: 1fr 1fr; }
}
</style>
