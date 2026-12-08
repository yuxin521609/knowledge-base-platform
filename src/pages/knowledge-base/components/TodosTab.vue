<script lang="ts" setup>
import type { RoleCode, TodoItem, UnitAction } from "../types"
import { completeSupplement, confirmSupplement, decideDocumentAccess, getOperationList, getTodos, handleAccess, handleExpertMention, manageTaxonomy, resolveTag, runKnowledgeAction } from "../api"
import { useInfinitePage } from "../composables/useInfinitePage"
import { confirmAction } from "../confirm"
import { actionLabels, stageLabel } from "../constants"

const props = defineProps<{ role: RoleCode }>()
const emit = defineEmits<{ changed: [], openUnit: [id: string] }>()
const listRoot = ref<HTMLElement>()
const pageSize = ref(10)
const { items: todos, total, currentPage, loading, loadPage, refresh } = useInfinitePage(listRoot, async page => (await getTodos(props.role, page, pageSize.value)).data)
function changePageSize(size: number) { pageSize.value = size; currentPage.value = 1; void refresh() }
const expandedTodoId = ref("")
const toggleTodo = (id: string) => { expandedTodoId.value = expandedTodoId.value === id ? "" : id }
function onTodoRowClick(todo: TodoItem, event: MouseEvent) {
  if ((event.target as HTMLElement).closest('[class*="table__expand-icon"]')) return
  toggleTodo(todo.id)
}
const supplementDraft = reactive<Record<string, string>>({})
const expertDialog = ref(false)
const scopeDialog = ref(false)
const mergeDialog = ref(false)
const activeTodo = ref<TodoItem>()
const expertAction = ref<"approve-province-expert" | "request-expert">("approve-province-expert")
const expertPurpose = ref<"certify" | "transfer">("certify")
const expertReply = ref("")
const expertNames = [
  { name: "王教授", province: "福建", speciality: "纺织、外贸、出口订单传导", count: 46, hit: "87%" }, { name: "陈研究员", province: "福建", speciality: "电力负荷、气温敏感性", count: 32, hit: "85%" },
  { name: "赵高工", province: "蒙东", speciality: "农业排灌、水量电量换算", count: 28, hit: "88%" }, { name: "孙博士", province: "蒙东", speciality: "沙地井灌、气象灾害", count: 21, hit: "86%" },
  { name: "吴工", province: "江苏", speciality: "高载能、钢铁行业用电", count: 39, hit: "84%" }, { name: "李研究员", province: "通用库", speciality: "预测模型、规则校核", count: 53, hit: "89%" },
  { name: "周教授", province: "通用库", speciality: "产业链传导、因素区间", count: 41, hit: "87%" }
]
const chosenExperts = ref<string[]>([])
const expertGroups = ref<string[]>([])
const expertQuery = ref("")
const filteredExperts = computed(() => expertNames.filter(item => `${item.name}${item.province}${item.speciality}`.includes(expertQuery.value.trim())))
const selectedExpertNames = computed(() => [...new Set([...expertNames.filter(item => expertGroups.value.includes(item.province)).map(item => item.name), ...chosenExperts.value])])
const toggleExpertGroup = (province: string) => { expertGroups.value = expertGroups.value.includes(province) ? expertGroups.value.filter(item => item !== province) : [...expertGroups.value, province] }
const toggleExpert = (name: string) => { chosenExperts.value = chosenExperts.value.includes(name) ? chosenExperts.value.filter(item => item !== name) : [...chosenExperts.value, name] }
const scopeMode = ref("全网")
const chosenProvinces = ref<string[]>([])
const provinces = ["北京", "天津", "河北", "山西", "辽宁", "吉林", "黑龙江", "上海", "江苏", "浙江", "安徽", "福建", "江西", "山东", "河南", "湖北", "湖南", "广东", "广西", "海南", "重庆", "四川", "贵州", "云南", "陕西", "甘肃", "新疆", "蒙东"]
const mergeTargets = ref<string[]>([])
const mergeTarget = ref("")
const mergeTargetPage = ref(1)
const mergeTargetHasMore = ref(false)
const mergeTargetsLoading = ref(false)

async function loadMergeTargets(page: number) {
  if (!activeTodo.value || mergeTargetsLoading.value) return
  mergeTargetsLoading.value = true
  try {
    const result = (await getOperationList("extensions", props.role, page, { status: "本省可用", exclude: activeTodo.value.sourceId })).data
    mergeTargets.value = page === 1 ? result.items.map(item => item.t) : [...mergeTargets.value, ...result.items.map(item => item.t)]
    mergeTargetPage.value = result.page
    mergeTargetHasMore.value = result.hasMore
  } finally { mergeTargetsLoading.value = false }
}

// 待办由知识审核、授权、问答补充、标签和总部申请等业务汇总。
const todoLabels: Record<string, string> = {
  "confirm-city": "确认", "revise-return": "去修改", "approve-province": "通过，入省级库", "approve-province-expert": "通过并提请专家认证",
  recognize: "认可", certify: "认证通过", "accept-expert": "认可专家认证", "return-expert": "退回专家修改", publish: "通过，发布到通用库",
  trial: "先在 2 个同类省试用", "reject-share": "退回，保留本省",
  "grant-access": "同意授权", "deny-access": "拒绝", "grant-document-access": "同意授权", "deny-document-access": "拒绝", "complete-supplement": "提交给提问人确认", "confirm-supplement": "确认并入库", "confirm-tag": "确认为本省标签", "merge-tag": "合并到已有标签", "submit-reply": "提交回复", "transfer-expert": "转给其他专家", "approve-tag": "纳入统一", "keep-tag": "保留本省", "approve-type": "配置模板后上线", "reject-type": "归入现有类型"
}
const actionName = (action: string) => todoLabels[action] || actionLabels[action as UnitAction]
const holdCity = () => ElMessage.info("已保留在本市，可随时提交")

// 原型按处理阶段标注知识待办，接口仍沿用统一的“知识审核”分类。
function todoKind(todo: TodoItem) {
  if (todo.category !== "知识审核") return todo.category
  const actions: readonly string[] = todo.actions
  if (actions.includes("approve-province")) return "地市提交"
  if (actions.includes("recognize")) return "待认可"
  if (actions.includes("confirm-city")) return "待地市确认"
  if (actions.includes("submit-province")) return "待提交省级"
  if (actions.includes("certify")) return "待认证"
  return todo.category
}

function todoTitle(todo: TodoItem) {
  if (todoKind(todo) !== "地市提交") return todo.title
  const city = todo.owner.split(/\s/)[0].replace(/市$/, "")
  return city && city !== todo.owner ? `${city}市：${todo.title}` : todo.title
}

function todoStatus(todo: TodoItem) {
  if (!["c0", "c1", "p", "s", "g"].includes(todo.status)) return todo.status
  const actions: readonly string[] = todo.actions
  if (actions.includes("recognize")) return "待认可"
  if (actions.includes("approve-province") || actions.includes("approve-province-expert")) return "待省审核"
  if (actions.includes("confirm-city")) return "待地市确认"
  if (actions.includes("submit-province")) return "待提交省级"
  if (actions.includes("certify")) return "待专家认证"
  return stageLabel(todo.status)
}

function todoTone(todo: TodoItem) {
  const kind = todoKind(todo)
  if (kind === "被 @") return "purple"
  if (["标签", "文档类型", "授权申请", "文档授权"].includes(kind)) return "orange"
  if (kind === "工具箱沉淀") return "indigo"
  if (["地市提交", "共享申请"].includes(kind)) return "green"
  return "blue"
}

function todoContent(todo: TodoItem) {
  if (todo.category === "问答补充") return ""
  if (todo.content) return todo.content
  if (todo.category === "授权申请") return "用途：同类问题研判参考。授权后对方可查看和引用，署名保留为本单位。"
  if (todo.category === "文档授权") return "授权后对方可查看文档内容与原文件。"
  if (todo.category === "标签") return (todo.actions as readonly string[]).includes("confirm-tag") ? "确认后全省可选。" : "审核后可纳入统一分类体系。"
  return ""
}

function todoMeta(todo: TodoItem) {
  if (todo.note) return `${todo.category === "问答补充" ? "提问人说明：" : ""}${todo.note}`
  if (todo.category === "授权申请" || todo.category === "文档授权") return "跨省：目录默认可见，内容按条授权"
  if (todo.category === "知识审核") return `贡献：${todo.owner}`
  return ""
}

// 原型将辅助和退回操作排在左侧，主要确认操作排在最右侧。
const primaryActions = ["approve-province", "recognize", "confirm-tag", "grant-access", "grant-document-access", "publish", "certify", "submit-reply", "confirm-supplement", "complete-supplement", "approve-tag", "approve-type", "accept-expert", "confirm-city", "submit-province"]
const rejectActions = ["discard-city", "reject-city", "reject-draft", "reject-expert", "return-expert", "reject-share", "deny-access", "deny-document-access"]
function secondaryActions(todo: TodoItem) {
  return todo.actions.filter(action => !primaryActions.includes(action)).sort((left, right) => Number(rejectActions.includes(right)) - Number(rejectActions.includes(left)))
}

const todoDescription = computed(() => ({
  fj: "审核地市提交（通过入省级库 / 退回地市并附意见）、认可本省自动抽取的知识、确认地市新建的标签、处理他省查看申请。后验验证的知识在“知识单元”里申请全网共享。",
  md: "审核地市提交（通过入省级库 / 退回地市并附意见）、认可本省自动抽取的知识、确认地市新建的标签、处理他省查看申请。后验验证的知识在“知识单元”里申请全网共享。",
  qz: "本市上传或报告自动抽取的知识，先由地市确认，再提交省公司审核；省级通过才进入省级库，全省可调用。退回的会带审核意见。",
  cf: "本市上传或报告自动抽取的知识，先由地市确认，再提交省公司审核；省级通过才进入省级库，全省可调用。退回的会带审核意见。",
  hq: "省级知识后验验证后申请升级：总部核查去重、口径、适用范围，可直接发布、按共享省份发布或退回。另处理标签纳入、文档类型新增申请。",
  ex: "柔性专家不用常驻：认证推给你的知识、对不确定的因素给出区间、被 @ 参与研判。你的认证记录和命中率形成专家画像。"
})[props.role])

async function handle(todo: TodoItem, action: string) {
  // 按待办动作分派到对应业务接口；需要补充信息的动作先打开选择或输入界面。
  if (action === "revise-return") { emit("openUnit", todo.sourceId); return }
  if (action === "transfer-expert" || action === "approve-province-expert" || action === "request-expert") {
    activeTodo.value = todo; expertPurpose.value = action === "transfer-expert" ? "transfer" : "certify"
    if (action !== "transfer-expert") expertAction.value = action
    chosenExperts.value = []; expertGroups.value = []; expertQuery.value = ""; expertDialog.value = true; return
  }
  if (action === "submit-reply") {
    if (!expertReply.value.trim()) { expandedTodoId.value = todo.id; ElMessage.warning("请先填写回复内容"); return }
    if (!await confirmAction(actionName(action), todo.title)) return
    try { await handleExpertMention({ role: props.role, reply: expertReply.value }); ElMessage.success("回复已提交并回填福建会商室"); await refresh(); emit("changed") } catch (error) { ElMessage.error((error as Error).message) }
    return
  }
  if (action === "merge-tag") {
    activeTodo.value = todo; mergeTarget.value = ""; mergeTargets.value = []; mergeTargetHasMore.value = false
    try { await loadMergeTargets(1) } catch { mergeTargets.value = [] }
    mergeDialog.value = true
    return
  }
  if (action === "confirm-tag") {
    if (!await confirmAction(actionName(action), todo.title)) return
    try { await resolveTag({ role: props.role, name: todo.sourceId, action: "confirm" }); ElMessage.success("已确认为本省标签"); await refresh(); emit("changed") } catch (error) { ElMessage.error((error as Error).message) }
    return
  }
  if (["approve-tag", "keep-tag", "approve-type", "reject-type"].includes(action)) {
    if (!await confirmAction(actionName(action), todo.title)) return
    const taxonomyAction = ({ "approve-tag": "include-unified", "keep-tag": "keep-provincial", "approve-type": "approve-type", "reject-type": "reject-type" } as const)[action as "approve-tag" | "keep-tag" | "approve-type" | "reject-type"]
    try { await manageTaxonomy({ role: props.role, action: taxonomyAction, name: todo.sourceId, ...(todo.province ? { province: todo.province } : {}) }); ElMessage.success("已处理"); await refresh(); emit("changed") } catch (error) { ElMessage.error((error as Error).message) }
    return
  }
  if (action === "complete-supplement" || action === "confirm-supplement") {
    if (!supplementDraft[todo.id]?.trim()) { expandedTodoId.value = todo.id; ElMessage.warning("请写出答复要点和依据"); return }
    if (!await confirmAction(actionName(action), todo.title)) return
    try {
      if (action === "complete-supplement") await completeSupplement({ id: todo.sourceId, role: props.role, content: supplementDraft[todo.id] })
      else await confirmSupplement({ id: todo.sourceId, role: props.role, content: supplementDraft[todo.id] })
      ElMessage.success(action === "complete-supplement" ? "已提交提问人确认" : "补充回答已入库")
      await refresh()
      emit("changed")
    } catch (error) { ElMessage.error((error as Error).message) }
    return
  }
  let reason = ""
  if (["reject-city", "reject-draft", "reject-share", "deny-access", "deny-document-access", "certify", "reject-expert", "return-expert"].includes(action)) {
    try {
      reason = (await ElMessageBox.prompt(action === "certify" ? "请填写认证意见或参数区间" : "请填写处理意见或退回原因", actionName(action), { inputValidator: value => !!value.trim() || "处理意见不能为空" })).value
    } catch { return }
  } else if (!await confirmAction(actionName(action), todo.title)) {
    return
  }
  try {
    if (action === "grant-access" || action === "deny-access") {
      await handleAccess({ role: props.role, key: todo.sourceId, granted: action === "grant-access", reason })
    } else if (action === "grant-document-access" || action === "deny-document-access") {
      await decideDocumentAccess(todo.sourceId, action === "grant-document-access", reason)
    } else {
      await runKnowledgeAction({ id: todo.sourceId, role: props.role, action: action as UnitAction, reason })
    }
    ElMessage.success("处理完成，知识状态与流转记录已更新")
    await refresh()
    emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

function openScope(todo: TodoItem) {
  // 共享范围从待办侧打开时，保留当前待办，供确认后提交发布动作。
  activeTodo.value = todo
  scopeMode.value = "指定省份"
  chosenProvinces.value = []
  scopeDialog.value = true
}

async function confirmExpert() {
  // 专家转交与知识提请认证共用选择界面，但提交到各自的业务接口。
  if (!activeTodo.value || !selectedExpertNames.value.length) { ElMessage.warning("请选择专家"); return }
  if (!await confirmAction(expertPurpose.value === "transfer" ? "转交专家" : actionName(expertAction.value), `${activeTodo.value.title}；专家：${selectedExpertNames.value.join("、")}`)) return
  try {
    if (expertPurpose.value === "transfer") await handleExpertMention({ role: props.role, transfer: selectedExpertNames.value })
    else await runKnowledgeAction({ id: activeTodo.value.sourceId, role: props.role, action: expertAction.value, experts: selectedExpertNames.value })
    expertDialog.value = false
    ElMessage.success(expertPurpose.value === "transfer" ? "已转交所选专家" : "已通过并提请所选专家认证")
    await refresh(); emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

async function confirmScope() {
  if (!activeTodo.value || (scopeMode.value === "指定省份" && !chosenProvinces.value.length)) { ElMessage.warning("请至少选择一个省份"); return }
  if (!await confirmAction("发布到通用库", `${activeTodo.value.title}；共享范围：${scopeMode.value === "全网" ? "全网" : chosenProvinces.value.join("、")}`)) return
  try {
    const shareScope = scopeMode.value === "全网" ? "全网" : `指定省份：${chosenProvinces.value.join("、")}`
    await runKnowledgeAction({ id: activeTodo.value.sourceId, role: props.role, action: "publish", shareScope })
    scopeDialog.value = false
    ElMessage.success("已发布到通用库")
    await refresh(); emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

async function confirmMerge() {
  // 地市新标签合并到已有本省标签后，刷新待办与运营统计。
  if (!activeTodo.value || !mergeTarget.value) { ElMessage.warning("请选择已有标签"); return }
  if (!await confirmAction("合并标签", `${activeTodo.value.sourceId} → ${mergeTarget.value}`)) return
  try {
    await resolveTag({ role: props.role, name: activeTodo.value.sourceId, action: "merge", target: mergeTarget.value })
    mergeDialog.value = false
    ElMessage.success(`已合并到「${mergeTarget.value}」`)
    await refresh(); emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

watch(() => props.role, refresh, { immediate: true })
watch(todos, items => items.forEach(item => { if (item.content && supplementDraft[item.id] === undefined) supplementDraft[item.id] = item.content }), { deep: true })
</script>

<template>
  <!-- 待办卡片根据业务动作展示对应输入项和处理按钮。 -->
  <div class="todos-layout" v-loading="loading">
    <div class="kb-toolbar todo-toolbar"><span class="kb-toolbar-title">{{ role === 'ex' ? '专家工作台' : role === 'hq' ? '总部审核' : role === 'fj' || role === 'md' ? '省级审核' : '地市确认与提交' }}</span></div>
    <p class="todo-description">{{ todoDescription }}</p>
    <div v-if="role === 'ex'" class="kb-card expert-profile"><b>专家画像：</b>王教授 · 擅长纺织、外贸、出口订单传导 · 近一年认证 46 条、被 @ 研判 12 次 · 认证知识平均命中率 87%</div>
    <div ref="listRoot" class="todo-list-scroll">
      <el-table :data="todos" class="todo-table" height="100%" row-key="id" :expand-row-keys="expandedTodoId ? [expandedTodoId] : []" empty-text="当前身份暂无待办" @row-click="(todo, _column, event) => onTodoRowClick(todo as TodoItem, event)" @expand-change="(todo, expandedRows) => expandedTodoId = Array.isArray(expandedRows) && expandedRows.some((row: TodoItem) => row.id === (todo as TodoItem).id) ? (todo as TodoItem).id : ''">
        <el-table-column type="expand" width="48">
          <template #default="scope">
            <div class="todo-detail">
              <div class="todo-detail-title">{{ todoTitle(scope.row as TodoItem) }}</div>
              <div v-if="todoContent(scope.row as TodoItem)" class="todo-content">{{ todoContent(scope.row as TodoItem) }}</div>
              <div v-if="todoMeta(scope.row as TodoItem)" class="todo-meta">{{ todoMeta(scope.row as TodoItem) }}</div>
              <div class="todo-detail-meta">状态：{{ todoStatus(scope.row as TodoItem) }} · 提交人：{{ scope.row.owner }}</div>
              <div v-if="scope.row.checks?.length" class="todo-checks"><span v-for="check in scope.row.checks" :key="check" :class="{ 'todo-check--warning': check.startsWith('!') }">{{ check.startsWith('✓') || check.startsWith('!') ? '' : '✓ ' }}{{ check }}</span></div>
              <el-input v-if="scope.row.category === '被 @' && scope.row.actions.length" v-model="expertReply" type="textarea" :rows="4" placeholder="请填写回复内容" class="supplement-input" @click.stop />
              <el-input v-if="scope.row.category === '问答补充'" v-model="supplementDraft[scope.row.id]" type="textarea" :rows="3" :placeholder="scope.row.content ? '核对补充回答，可修改后确认入库' : '写出答复要点和依据'" class="supplement-input" @click.stop />
            </div>
          </template>
        </el-table-column>
        <el-table-column label="类型" width="118"><template #default="scope"><span class="todo-kind" :class="`todo-kind--${todoTone(scope.row as TodoItem)}`">{{ todoKind(scope.row as TodoItem) }}</span></template></el-table-column>
        <el-table-column label="待办事项" min-width="260" show-overflow-tooltip><template #default="scope"><span class="todo-title">{{ todoTitle(scope.row as TodoItem) }}</span></template></el-table-column>
        <el-table-column label="内容摘要" min-width="300" show-overflow-tooltip><template #default="scope"><span class="todo-summary">{{ todoContent(scope.row as TodoItem) || '—' }}</span></template></el-table-column>
        <el-table-column label="出处 / 说明" min-width="240" show-overflow-tooltip><template #default="scope"><span class="todo-meta">{{ todoMeta(scope.row as TodoItem) || '—' }}</span></template></el-table-column>
        <el-table-column label="状态" width="110"><template #default="scope"><span class="todo-status">{{ todoStatus(scope.row as TodoItem) }}</span></template></el-table-column>
        <el-table-column label="操作" min-width="370" align="left"><template #default="scope"><div class="todo-actions" @click.stop>
          <el-button v-if="scope.row.actions.some((action: string) => action === 'submit-province')" class="kb-list-action kb-list-action--secondary" size="small" @click="holdCity">暂不提交</el-button>
          <el-button v-for="action in secondaryActions(scope.row as TodoItem)" :key="action" size="small" :class="['kb-list-action', rejectActions.includes(action) ? 'kb-list-action--danger' : 'kb-list-action--secondary']" @click="handle(scope.row as TodoItem, action)">{{ actionName(action) }}</el-button>
          <el-button v-if="scope.row.category === '共享申请' && scope.row.actions.some((action: string) => action === 'publish')" class="kb-list-action kb-list-action--secondary" size="small" @click="openScope(scope.row as TodoItem)">共享省份</el-button>
          <el-button v-for="action in scope.row.actions.filter((action: string) => primaryActions.includes(action))" :key="action" class="kb-list-action kb-list-action--primary" size="small" @click="handle(scope.row as TodoItem, action)">{{ actionName(action) }}</el-button>
        </div></template></el-table-column>
      </el-table>
    </div>
    <el-pagination class="todo-pagination" background :hide-on-single-page="false" :current-page="currentPage" :page-size="pageSize" :page-sizes="[10, 20, 50]" :total="total" layout="total, prev, pager, next, sizes, jumper" @current-change="loadPage" @size-change="changePageSize" />
    <el-dialog v-model="expertDialog" :title="expertPurpose === 'transfer' ? '选择转交专家' : '选择补充专家'" width="560px"><div class="expert-picker-body"><div><div class="expert-section-title">专家组（勾选后发送给全组专家）</div><div class="expert-groups"><button v-for="province in ['福建', '蒙东', '江苏', '通用库']" :key="province" type="button" :class="{ active: expertGroups.includes(province) }" @click="toggleExpertGroup(province)"><span class="expert-check">{{ expertGroups.includes(province) ? '✓' : '' }}</span>{{ province }}（{{ expertNames.filter(item => item.province === province).length }} 位）</button></div></div><div><div class="expert-section-title">搜索专家（指定某位专家）</div><el-input v-model="expertQuery" placeholder="搜索专家姓名或专长" clearable /></div><div><div class="expert-section-title">选择专家（可多选）</div><div class="expert-choices"><button v-for="expert in filteredExperts" :key="expert.name" type="button" :class="{ active: selectedExpertNames.includes(expert.name) }" @click="toggleExpert(expert.name)"><span class="expert-check">{{ selectedExpertNames.includes(expert.name) ? '✓' : '' }}</span><span><b>{{ expert.name }}</b><small>{{ expert.speciality }}</small><em>{{ expert.province }} · 近一年认证 {{ expert.count }} 条 · 命中率 {{ expert.hit }}</em></span></button><span v-if="!filteredExperts.length" class="kb-muted">没有匹配专家，可清空搜索</span></div></div><p class="expert-selected">{{ selectedExpertNames.length ? `已选 ${selectedExpertNames.length} 位：${selectedExpertNames.join('、')}` : '尚未选择专家' }}</p></div><template #footer><el-button @click="expertDialog = false">取消</el-button><el-button type="primary" :disabled="!selectedExpertNames.length" @click="confirmExpert">{{ expertPurpose === 'transfer' ? '确认转交' : '确认选择' }}</el-button></template></el-dialog>
    <el-dialog v-model="scopeDialog" title="选择共享范围" width="620px"><div class="kb-actions"><el-button v-for="mode in ['全网', '指定省份']" :key="mode" :type="scopeMode === mode ? 'primary' : 'default'" @click="scopeMode = mode">{{ mode }}</el-button></div><el-checkbox-group v-if="scopeMode === '指定省份'" v-model="chosenProvinces" class="province-choices"><el-checkbox v-for="province in provinces" :key="province" :value="province">{{ province }}</el-checkbox></el-checkbox-group><template #footer><el-button @click="scopeDialog = false">取消</el-button><el-button type="primary" @click="confirmScope">确认发布</el-button></template></el-dialog>
    <el-dialog v-model="mergeDialog" title="合并到已有标签" width="560px"><p>申请标签：{{ activeTodo?.sourceId }}</p><el-select v-model="mergeTarget" placeholder="选择已有本省标签" style="width: 100%"><el-option v-for="name in mergeTargets" :key="name" :label="name" :value="name" /></el-select><el-button v-if="mergeTargetHasMore" link :loading="mergeTargetsLoading" @click="loadMergeTargets(mergeTargetPage + 1)">加载更多标签</el-button><template #footer><el-button @click="mergeDialog = false">取消</el-button><el-button type="primary" @click="confirmMerge">确认合并</el-button></template></el-dialog>
  </div>
</template>

<style scoped>
.todos-layout { display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; }
.todo-list-scroll { flex: 1 1 auto; min-height: 0; overflow: hidden; border: 1px solid #dce4ef; border-radius: 10px; }
.todo-pagination { flex: 0 0 auto; justify-content: flex-end; min-height: 46px; padding-top: 10px; }
.todo-toolbar { margin-bottom: 2px; }
.todo-description { margin: 0 0 18px; color: #56616f; font-size: 13px; line-height: 1.7; }
.todo-table { width: 100%; }
.todo-table :deep(.kb-table__header th) { background: #f7f9fc; color: #53627a; font-size: 13px; font-weight: 600; }
.todo-table :deep(.kb-table__body td) { font-size: 13px; }
.todo-table :deep(.kb-table__body tr.kb-table__row) { height: 66px; }
.todo-table :deep(.kb-table__body tr) { cursor: pointer; }
.todo-table :deep(.kb-table__body tr:hover > td) { background: #f8fbff; }
.todo-table :deep(.kb-table__expanded-cell) { background: #fbfcff; }
.todo-kind { flex: none; padding: 2px 8px; border-radius: 6px; font-size: 13px; font-weight: 700; white-space: nowrap; }
.todo-kind--blue { background: #e8eef9; color: #163b94; }
.todo-kind--green { background: #e6f4f1; color: #0f5c44; }
.todo-kind--orange { background: #fff4e5; color: #9a3412; }
.todo-kind--indigo { background: #eaf0ff; color: #3b3f9e; }
.todo-kind--purple { background: #f3eefb; color: #5b2e9c; }
.todo-title { color: #17365d; font-size: 13px; font-weight: 600; }
.todo-summary { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #3a4655; font-size: 13px; }
.todo-detail { padding: 6px 16px 12px 32px; max-width: 900px; }
.todo-detail-title { color: #17365d; font-size: 14px; font-weight: 700; }
.todo-content { margin-top: 8px; color: #3a4655; font-size: 13px; line-height: 1.7; white-space: pre-line; }
.todo-meta { margin-top: 4px; color: #56616f; font-size: 13px; line-height: 1.6; }
.todo-detail-meta { margin-top: 8px; padding-top: 8px; border-top: 1px solid #e8edf5; color: #56616f; font-size: 12px; }
.todo-checks { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 8px; color: #1b6b36; font-size: 12px; }
.todo-check--warning { color: #9a3412; }
.todo-status { color: #2455c8; font-size: 13px; font-weight: 600; }
.todo-actions { display: flex; align-items: center; justify-content: flex-start; flex-wrap: wrap; gap: 6px; }
.todo-actions :deep(.kb-button) { margin: 0; }
.supplement-input { margin-top: 8px; }
.expert-profile { margin-bottom: 12px; font-size: 13px; line-height: 1.7; }
.expert-picker-body { display: flex; flex-direction: column; gap: 12px; max-height: 64vh; overflow-y: auto; }
.expert-section-title { margin-bottom: 8px; color: #56616f; font-size: 13px; }
.expert-groups { display: flex; flex-wrap: wrap; gap: 8px; }
.expert-groups button, .expert-choices button { display: flex; align-items: center; gap: 8px; border: 1px solid #e3e7ed; background: #fff; color: #3a4655; cursor: pointer; }
.expert-groups button { padding: 6px 10px; border-radius: 8px; font-size: 12px; }
.expert-check { flex: none; width: 16px; height: 16px; border: 1px solid #a0a9b6; border-radius: 4px; color: #fff; line-height: 14px; text-align: center; }
.expert-groups button.active, .expert-choices button.active { border-color: #1f4fc4; background: #eef3ff; color: #1f4fc4; }
.expert-groups button.active .expert-check, .expert-choices button.active .expert-check { border-color: #1f4fc4; background: #1f4fc4; }
.expert-choices { display: flex; flex-direction: column; gap: 8px; }
.expert-choices button { width: 100%; padding: 10px 12px; border-radius: 10px; text-align: left; }
.expert-choices button > span:last-child { flex: 1; }
.expert-choices small { margin-left: 8px; color: #56616f; font-size: 12px; }
.expert-choices em { display: block; margin-top: 3px; color: #8e99a8; font-size: 11px; font-style: normal; }
.expert-selected { color: #1f4fc4; font-size: 12px; font-weight: 600; }
.province-choices { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; margin-top: 14px; }
</style>
