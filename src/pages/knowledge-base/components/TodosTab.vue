<script lang="ts" setup>
import type { PageFilters } from "../client/api"
import type { RoleCode, TodoItem, UnitAction } from "../types"
import { useRouter } from "vue-router"
import { clientMode, completeSupplement, confirmSupplement, decideDocumentAccess, getAvailableExperts, getOperationList, getTodos, handleAccess, handleExpertMention, manageTaxonomy, resolveTag, runTodoAction } from "../api"
import { useInfinitePage } from "../composables/useInfinitePage"
import { confirmAction } from "../confirm"
import { actionLabels, stageLabel } from "../constants"

const props = defineProps<{ role: RoleCode }>()
const emit = defineEmits<{ changed: [], openUnit: [id: string] }>()
const router = useRouter()
const listRoot = ref<HTMLElement>()
const pageSize = ref(10)
const backendFilters = ref<PageFilters>({})
const { items: todos, total, currentPage, loading, loadPage, refresh } = useInfinitePage(listRoot, async (page) => {
  const { data } = await getTodos(props.role, page, pageSize.value)
  if ("filters" in data && data.filters) backendFilters.value = data.filters
  return data
})
// 标签类待办当前不展示，统一在列表层过滤，mock 与接口模式行为一致。
const candidateActions = ["recognize", "approve-province", "submit-province", "certify", "confirm-city", "request-expert", "reject-draft"]
function candidateTodoActions(todo: TodoItem): readonly string[] {
  switch (todo.status) {
    case "待认可": return ["recognize", "reject-draft"]
    case "待地市确认": return ["confirm-city", "discard-city"]
    case "待提交省级": return ["submit-province"]
    case "地市提交":
    case "省公司提交":
    case "待省审核": return ["approve-province", "request-expert", "reject-draft"]
    case "待认证":
    case "待专家认证": return ["certify", "reject-draft"]
    case "退回修改":
    case "退回待修改": return ["revise-return"]
    default: return candidateActions
  }
}
const visibleTodos = computed<TodoItem[]>(() => todos.value.filter(todo => todo.category !== "标签").map((todo) => {
  if (!clientMode) return todo
  const category = todo.category
  const actions = todo.actions.filter((action) => {
    if (category === "candidate") return candidateTodoActions(todo).includes(action)
    if (category === "sharing" || category === "共享申请") return ["approve-sharing", "reject-sharing"].includes(action)
    return category === "publish" && action === "publish"
  })
  return { ...todo, actions } as TodoItem
}))
function changePageSize(size: number) {
  pageSize.value = size
  currentPage.value = 1
  void refresh()
}
const expandedTodoId = ref("")
const supplementDraft = reactive<Record<string, string>>({})
const expertDialog = ref(false)
const scopeDialog = ref(false)
const mergeDialog = ref(false)
const activeTodo = ref<TodoItem>()
const expertAction = ref<"approve-province-expert" | "request-expert">("approve-province-expert")
const expertPurpose = ref<"certify" | "transfer">("certify")
const expertReply = ref("")
const expertNames = ref([
  { name: "王教授", province: "福建", speciality: "纺织、外贸、出口订单传导", count: 46, hit: "87%" },
  { name: "陈研究员", province: "福建", speciality: "电力负荷、气温敏感性", count: 32, hit: "85%" },
  { name: "赵高工", province: "蒙东", speciality: "农业排灌、水量电量换算", count: 28, hit: "88%" },
  { name: "孙博士", province: "蒙东", speciality: "沙地井灌、气象灾害", count: 21, hit: "86%" },
  { name: "吴工", province: "江苏", speciality: "高载能、钢铁行业用电", count: 39, hit: "84%" },
  { name: "李研究员", province: "通用库", speciality: "预测模型、规则校核", count: 53, hit: "89%" },
  { name: "周教授", province: "通用库", speciality: "产业链传导、因素区间", count: 41, hit: "87%" }
])
const chosenExperts = ref<string[]>([])
const expertGroups = ref<string[]>([])
const expertQuery = ref("")
void getAvailableExperts().then((result) => {
  expertNames.value = result.data.items.map(item => ({ name: item.name, province: item.region || "", speciality: item.specialty || "", count: item.certification_count_365d || 0, hit: item.hit_rate == null ? "—" : `${item.hit_rate}%`, id: item.id }))
}).catch(() => {
  expertNames.value = []
})
const filteredExperts = computed(() => expertNames.value.filter(item => `${item.name}${item.province}${item.speciality}`.includes(expertQuery.value.trim())))
const selectedExpertNames = computed(() => [...new Set([...expertNames.value.filter(item => expertGroups.value.includes(item.province)).map(item => item.name), ...chosenExperts.value])])
function toggleExpertGroup(province: string) {
  expertGroups.value = expertGroups.value.includes(province) ? expertGroups.value.filter(item => item !== province) : [...expertGroups.value, province]
}
function toggleExpert(name: string) {
  chosenExperts.value = chosenExperts.value.includes(name) ? chosenExperts.value.filter(item => item !== name) : [...chosenExperts.value, name]
}
const scopeMode = ref("全网")
const chosenProvinces = ref<string[]>([])
const localProvinces = ["北京", "天津", "河北", "山西", "辽宁", "吉林", "黑龙江", "上海", "江苏", "浙江", "安徽", "福建", "江西", "山东", "河南", "湖北", "湖南", "广东", "广西", "海南", "重庆", "四川", "贵州", "云南", "陕西", "甘肃", "新疆", "蒙东"]
const provinces = computed(() => clientMode ? (backendFilters.value.regions || []).filter(region => region !== "全网") : localProvinces)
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
  } finally {
    mergeTargetsLoading.value = false
  }
}

// 待办由知识审核、授权、问答补充、标签和总部申请等业务汇总。
const todoLabels: Record<string, string> = {
  "confirm-city": "确认",
  "revise-return": "修改并重新提交",
  "submit-province": "提交省级",
  "request-expert": "提交专家认证",
  "approve-province": "通过入库",
  "approve-province-expert": "提交专家认证",
  "recognize": "认可",
  "discard-city": "丢弃",
  "certify": "认证通过",
  "accept-expert": "认可专家认证",
  "return-expert": "退回专家修改",
  "publish": "通过入库",
  "approve-sharing": "通过入库",
  "reject-sharing": "退回，保留本省",
  "trial": "先在 2 个同类省试用",
  "reject-share": "退回，保留本省",
  "grant-access": "同意授权",
  "deny-access": "拒绝",
  "grant-document-access": "同意授权",
  "deny-document-access": "拒绝",
  "complete-supplement": "提交给提问人确认",
  "confirm-supplement": "确认并入库",
  "confirm-tag": "确认为本省标签",
  "merge-tag": "合并到已有标签",
  "submit-reply": "提交回复",
  "transfer-expert": "转给其他专家",
  "approve-tag": "纳入统一",
  "keep-tag": "保留本省",
  "approve-type": "配置模板后上线",
  "reject-type": "归入现有类型"
}
function actionName(action: string, todo?: TodoItem) {
  if (action === "reject-draft") {
    if (todo?.status === "待认可") return "退回修改"
    if (todo?.actions.some(action => action === "certify")) return "提修改意见"
    return "退回"
  }
  return todoLabels[action] || todo?.actionLabels?.[action] || actionLabels[action as UnitAction]
}

const holdRevision = () => ElMessage.info("已保留，可稍后修改并重新提交")
const holdCity = () => ElMessage.info("已保留在本市，可随时提交")

// 原型按处理阶段标注知识待办，接口仍沿用统一的"知识审核"分类。
function todoKind(todo: TodoItem) {
  if (todo.categoryLabel) return todo.categoryLabel
  if (todo.category === "candidate") return "知识审核"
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

// 灰色标签：优先用结构化 tags（mock 静态数据、接口对接后的字段），无则回退按 note 拆开。
function todoMetaTags(todo: TodoItem) {
  if (todo.tags?.length) return todo.tags
  const meta = todoMeta(todo)
  return meta
    ? meta.split(/\s*[·•|]\s*/).map(part => part.trim()).filter(Boolean).map((part) => {
        const [k, ...rest] = part.split(/[：:]/)
        return rest.length ? { k, v: rest.join("：") } : { k: "", v: part }
      })
    : []
}

// 原型将辅助和退回操作排在左侧，主要确认操作排在最右侧。
const primaryActions = ["revise-return", "approve-province", "recognize", "confirm-tag", "grant-access", "grant-document-access", "publish", "approve-sharing", "certify", "submit-reply", "confirm-supplement", "complete-supplement", "approve-tag", "approve-type", "accept-expert", "confirm-city", "submit-province"]
const rejectActions = ["discard-city", "reject-city", "reject-draft", "reject-expert", "return-expert", "reject-share", "reject-sharing", "deny-access", "deny-document-access"]
function secondaryActions(todo: TodoItem) {
  return todo.actions.filter(action => !primaryActions.includes(action)).sort((left, right) => Number(rejectActions.includes(right)) - Number(rejectActions.includes(left)))
}

async function handle(todo: TodoItem, action: string) {
  // 按待办动作分派到对应业务接口；需要补充信息的动作先打开选择或输入界面。
  if (action === "revise-return") {
    if (clientMode) await router.push({ path: "/knowledge-base", query: { tab: "documents", flow: "upload", documentId: todo.sourceId, from: "todos" } })
    else emit("openUnit", todo.sourceId)
    return
  }
  if (action === "transfer-expert" || action === "approve-province-expert" || action === "request-expert") {
    activeTodo.value = todo
    expertPurpose.value = action === "transfer-expert" ? "transfer" : "certify"
    if (action !== "transfer-expert") expertAction.value = action
    chosenExperts.value = []
    expertGroups.value = []
    expertQuery.value = ""
    expertDialog.value = true
    return
  }
  if (action === "submit-reply") {
    if (!expertReply.value.trim()) {
      expandedTodoId.value = todo.id
      ElMessage.warning("请先填写回复内容")
      return
    }
    if (!await confirmAction(actionName(action, todo), todo.title)) return
    try {
      await handleExpertMention({ role: props.role, reply: expertReply.value })
      ElMessage.success("回复已提交并回填福建会商室")
      await refresh()
      emit("changed")
    } catch (error) {
      ElMessage.error((error as Error).message)
    }
    return
  }
  if (action === "merge-tag") {
    activeTodo.value = todo
    mergeTarget.value = ""
    mergeTargets.value = []
    mergeTargetHasMore.value = false
    try {
      await loadMergeTargets(1)
    } catch {
      mergeTargets.value = []
    }
    mergeDialog.value = true
    return
  }
  if (action === "confirm-tag") {
    if (!await confirmAction(actionName(action, todo), todo.title)) return
    try {
      await resolveTag({ role: props.role, name: todo.sourceId, action: "confirm" })
      ElMessage.success("已确认为本省标签")
      await refresh()
      emit("changed")
    } catch (error) {
      ElMessage.error((error as Error).message)
    }
    return
  }
  if (["approve-tag", "keep-tag", "approve-type", "reject-type"].includes(action)) {
    if (!await confirmAction(actionName(action, todo), todo.title)) return
    const taxonomyAction = ({ "approve-tag": "include-unified", "keep-tag": "keep-provincial", "approve-type": "approve-type", "reject-type": "reject-type" } as const)[action as "approve-tag" | "keep-tag" | "approve-type" | "reject-type"]
    try {
      await manageTaxonomy({ role: props.role, action: taxonomyAction, name: todo.sourceId, ...(todo.province ? { province: todo.province } : {}) })
      ElMessage.success("已处理")
      await refresh()
      emit("changed")
    } catch (error) {
      ElMessage.error((error as Error).message)
    }
    return
  }
  if (action === "complete-supplement" || action === "confirm-supplement") {
    if (!supplementDraft[todo.id]?.trim()) {
      expandedTodoId.value = todo.id
      ElMessage.warning("请写出答复要点和依据")
      return
    }
    if (!await confirmAction(actionName(action, todo), todo.title)) return
    try {
      if (action === "complete-supplement") await completeSupplement({ id: todo.sourceId, role: props.role, content: supplementDraft[todo.id] })
      else await confirmSupplement({ id: todo.sourceId, role: props.role, content: supplementDraft[todo.id] })
      ElMessage.success(action === "complete-supplement" ? "已提交提问人确认" : "补充回答已入库")
      await refresh()
      emit("changed")
    } catch (error) {
      ElMessage.error((error as Error).message)
    }
    return
  }
  let reason = ""
  if (["reject-city", "reject-draft", "reject-share", "reject-sharing", "deny-access", "deny-document-access", "certify", "reject-expert", "return-expert"].includes(action)) {
    try {
      reason = (await ElMessageBox.prompt(action === "certify" ? "请填写认证意见或参数区间" : "请填写处理意见或退回原因", actionName(action, todo), { inputValidator: value => !!value.trim() || "处理意见不能为空" })).value
    } catch {
      return
    }
  } else if (!await confirmAction(actionName(action, todo), todo.title)) {
    return
  }
  try {
    if (action === "grant-access" || action === "deny-access") {
      await handleAccess({ role: props.role, key: todo.sourceId, granted: action === "grant-access", reason })
    } else if (action === "grant-document-access" || action === "deny-document-access") {
      await decideDocumentAccess(todo.sourceId, action === "grant-document-access", reason)
    } else {
      await runTodoAction({ sourceId: todo.sourceId, candidateId: todo.candidateId, version: todo.version, updated: todo.updated, action, reviewDecision: action === "approve-province" ? todo.reviewDecision : undefined, reason })
    }
    ElMessage.success("处理完成，知识状态与流转记录已更新")
    await refresh()
    emit("changed")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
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
  if (!activeTodo.value || !selectedExpertNames.value.length) {
    ElMessage.warning("请选择专家")
    return
  }
  if (!await confirmAction(expertPurpose.value === "transfer" ? "转交专家" : actionName(expertAction.value), `${activeTodo.value.title}；专家：${selectedExpertNames.value.join("、")}`)) return
  try {
    if (expertPurpose.value === "transfer") {
      await handleExpertMention({ role: props.role, transfer: selectedExpertNames.value })
    } else {
      const expertIds = expertNames.value
        .filter(item => selectedExpertNames.value.includes(item.name))
        .map(item => (item as { id?: string }).id)
        .filter((id): id is string => !!id)
      await runTodoAction({ sourceId: activeTodo.value.sourceId, candidateId: activeTodo.value.candidateId, version: activeTodo.value.version, action: expertAction.value, expertIds })
    }
    expertDialog.value = false
    ElMessage.success(expertPurpose.value === "transfer" ? "已转交所选专家" : "已通过并提请所选专家认证")
    await refresh()
    emit("changed")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

async function confirmScope() {
  if (!activeTodo.value || (scopeMode.value === "指定省份" && !chosenProvinces.value.length)) {
    ElMessage.warning("请至少选择一个省份")
    return
  }
  if (!await confirmAction("发布到通用库", `${activeTodo.value.title}；共享范围：${scopeMode.value === "全网" ? "全网" : chosenProvinces.value.join("、")}`)) return
  try {
    const action = activeTodo.value.category === "sharing" || activeTodo.value.category === "共享申请" ? "approve-sharing" : "publish"
    await runTodoAction({ sourceId: activeTodo.value.sourceId, candidateId: activeTodo.value.candidateId, version: activeTodo.value.version, updated: activeTodo.value.updated, action, provinces: scopeMode.value === "指定省份" ? chosenProvinces.value : undefined })
    scopeDialog.value = false
    ElMessage.success("已发布到通用库")
    await refresh()
    emit("changed")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

async function confirmMerge() {
  // 地市新标签合并到已有本省标签后，刷新待办与运营统计。
  if (!activeTodo.value || !mergeTarget.value) {
    ElMessage.warning("请选择已有标签")
    return
  }
  if (!await confirmAction("合并标签", `${activeTodo.value.sourceId} → ${mergeTarget.value}`)) return
  try {
    await resolveTag({ role: props.role, name: activeTodo.value.sourceId, action: "merge", target: mergeTarget.value })
    mergeDialog.value = false
    ElMessage.success(`已合并到「${mergeTarget.value}」`)
    await refresh()
    emit("changed")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

watch(() => props.role, refresh, { immediate: true })
watch(todos, items => items.forEach((item) => {
  if (item.content && supplementDraft[item.id] === undefined) supplementDraft[item.id] = item.content
}), { deep: true })
</script>

<template>
  <!-- 待办卡片根据业务动作展示对应输入项和处理按钮。 -->
  <div class="todos-layout" v-loading="loading">
    <div class="kb-toolbar todo-toolbar">
      <span class="kb-toolbar-title">{{ role === 'ex' ? '专家工作台' : role === 'hq' ? '总部待办' : role === 'fj' || role === 'md' ? '省公司待办' : '地市公司待办' }}</span>
    </div>
    <div v-if="role === 'ex'" class="kb-card expert-profile">
      <b>专家画像：</b>王教授 · 擅长纺织、外贸、出口订单传导 · 近一年认证 46 条、被 @ 研判 12 次 · 认证知识平均命中率 87%
    </div>
    <div ref="listRoot" class="todo-list-scroll">
      <div v-if="!todos.length" class="todo-empty">
        当前身份暂无待办
      </div>
      <div v-for="todo in visibleTodos" :key="todo.id" class="todo-card" :class="{ 'todo-card--active': expandedTodoId === todo.id }">
        <div class="td-head">
          <span class="todo-kind" :class="`todo-kind--${todoTone(todo)}`">{{ todoKind(todo) }}</span>
          <span class="todo-title">{{ todoTitle(todo) }}</span>
          <span class="todo-status">{{ todoStatus(todo) }}</span>
        </div>
        <div class="td-body">
          <p class="td-content">
            {{ todoContent(todo) || '—' }}
          </p>
          <div v-if="todoMetaTags(todo).length" class="td-meta-tags">
            <span v-for="(tag, index) in todoMetaTags(todo)" :key="index">{{ tag.k ? `${tag.k} ${tag.v}` : tag.v }}</span>
          </div>
          <div v-if="['地市提交', '共享申请'].includes(todoKind(todo)) && todo.checks?.length" class="td-checks">
            <span v-for="check in todo.checks" :key="check" :class="{ 'todo-check--warning': check.startsWith('!') }">{{ check.startsWith('✓') || check.startsWith('!') ? '' : '✓ ' }}{{ check }}</span>
          </div>
          <el-input v-if="todo.category === '被 @' && todo.actions.length" v-model="expertReply" type="textarea" :rows="3" placeholder="请填写回复内容" class="supplement-input" />
          <el-input v-if="todo.category === '问答补充'" v-model="supplementDraft[todo.id]" type="textarea" :rows="3" :placeholder="todo.content ? '核对补充回答，可修改后确认入库' : '写出答复要点和依据'" class="supplement-input" />
        </div>
        <div class="td-acts todo-actions">
          <el-button v-if="todo.actions.some((action: string) => action === 'submit-province')" class="kb-list-action kb-list-action--secondary" size="small" @click="holdCity">
            暂不提交
          </el-button>
          <el-button v-if="clientMode && todo.actions.some(action => action === 'revise-return')" class="kb-list-action kb-list-action--secondary" size="small" @click="holdRevision">
            稍后修改
          </el-button>
          <el-button v-for="action in secondaryActions(todo)" :key="action" size="small" class="kb-list-action" :class="rejectActions.includes(action) ? 'kb-list-action--danger' : 'kb-list-action--secondary'" @click="handle(todo, action)">
            {{ actionName(action, todo) }}
          </el-button>
          <el-button v-if="clientMode ? todo.actions.some((action: string) => action === 'approve-sharing') && !!todo.shareProvinces?.length : todo.category === '共享申请' && todo.actions.some((action: string) => action === 'publish')" class="kb-list-action kb-list-action--secondary" size="small" @click="openScope(todo)">
            共享省份
          </el-button>
          <el-button v-for="action in todo.actions.filter((action: string) => primaryActions.includes(action))" :key="action" class="kb-list-action kb-list-action--primary" size="small" @click="handle(todo, action)">
            {{ actionName(action, todo) }}
          </el-button>
        </div>
      </div>
    </div>
    <el-pagination class="todo-pagination" background :hide-on-single-page="false" :current-page="currentPage" :page-size="pageSize" :page-sizes="[10, 20, 50]" :total="total" layout="total, prev, pager, next, sizes, jumper" @current-change="loadPage" @size-change="changePageSize" />
    <el-dialog v-model="expertDialog" :title="expertPurpose === 'transfer' ? '选择转交专家' : '选择补充专家'" width="560px">
      <div class="expert-picker-body">
        <div>
          <div class="expert-section-title">
            专家组（勾选后发送给全组专家）
          </div><div class="expert-groups">
            <button v-for="province in ['福建', '蒙东', '江苏', '通用库']" :key="province" type="button" :class="{ active: expertGroups.includes(province) }" @click="toggleExpertGroup(province)">
              <span class="expert-check">{{ expertGroups.includes(province) ? '✓' : '' }}</span>{{ province }}（{{ expertNames.filter(item => item.province === province).length }} 位）
            </button>
          </div>
        </div><div>
          <div class="expert-section-title">
            搜索专家（指定某位专家）
          </div><el-input v-model="expertQuery" placeholder="搜索专家姓名或专长" clearable />
        </div><div>
          <div class="expert-section-title">
            选择专家（可多选）
          </div><div class="expert-choices">
            <button v-for="expert in filteredExperts" :key="expert.name" type="button" :class="{ active: selectedExpertNames.includes(expert.name) }" @click="toggleExpert(expert.name)">
              <span class="expert-check">{{ selectedExpertNames.includes(expert.name) ? '✓' : '' }}</span><span><b>{{ expert.name }}</b><small>{{ expert.speciality }}</small><em>{{ expert.province }} · 近一年认证 {{ expert.count }} 条 · 命中率 {{ expert.hit }}</em></span>
            </button><span v-if="!filteredExperts.length" class="kb-muted">没有匹配专家，可清空搜索</span>
          </div>
        </div><p class="expert-selected">
          {{ selectedExpertNames.length ? `已选 ${selectedExpertNames.length} 位：${selectedExpertNames.join('、')}` : '尚未选择专家' }}
        </p>
      </div><template #footer>
        <el-button @click="expertDialog = false">
          取消
        </el-button><el-button type="primary" :disabled="!selectedExpertNames.length" @click="confirmExpert">
          {{ expertPurpose === 'transfer' ? '确认转交' : '确认选择' }}
        </el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="scopeDialog" title="选择共享范围" width="620px">
      <div class="kb-actions">
        <el-button v-for="mode in clientMode ? ['指定省份'] : ['全网', '指定省份']" :key="mode" :type="scopeMode === mode ? 'primary' : 'default'" @click="scopeMode = mode">
          {{ mode }}
        </el-button>
      </div><el-checkbox-group v-if="scopeMode === '指定省份'" v-model="chosenProvinces" class="province-choices">
        <el-checkbox v-for="province in clientMode ? activeTodo?.shareProvinces || [] : provinces" :key="province" :value="province">
          {{ province }}
        </el-checkbox>
      </el-checkbox-group><template #footer>
        <el-button @click="scopeDialog = false">
          取消
        </el-button><el-button type="primary" @click="confirmScope">
          确认发布
        </el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="mergeDialog" title="合并到已有标签" width="560px">
      <p>申请标签：{{ activeTodo?.sourceId }}</p><el-select v-model="mergeTarget" placeholder="选择已有本省标签" style="width: 100%">
        <el-option v-for="name in mergeTargets" :key="name" :label="name" :value="name" />
      </el-select><el-button v-if="mergeTargetHasMore" link :loading="mergeTargetsLoading" @click="loadMergeTargets(mergeTargetPage + 1)">
        加载更多标签
      </el-button><template #footer>
        <el-button @click="mergeDialog = false">
          取消
        </el-button><el-button type="primary" @click="confirmMerge">
          确认合并
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.todos-layout {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
.todo-list-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  border: 1px solid #dce4ef;
  border-radius: 10px;
  padding: 12px;
  background: #f7f9fc;
}
.todo-pagination {
  flex: 0 0 auto;
  justify-content: flex-end;
  min-height: 46px;
  padding-top: 10px;
}
.todo-toolbar {
  margin-bottom: 2px;
}
.todo-card {
  background: #fff;
  border: 1px solid #e3e7ed;
  border-radius: 12px;
  padding: 14px 16px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 150px;
  gap: 10px 18px;
  margin-bottom: 12px;
}
.todo-card:last-child {
  margin-bottom: 0;
}
.todo-card--active {
  border-color: #1f4fc4;
  box-shadow: 0 0 0 2px rgba(31, 79, 196, 0.08);
}
.td-head {
  grid-column: 1 / -1;
  display: flex;
  gap: 10px;
  align-items: center;
  min-width: 0;
}
.td-body {
  background: #f7f9fc;
  border: 1px solid #eef2f7;
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.td-content {
  margin: 0;
  color: #3a4655;
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-line;
  overflow-wrap: anywhere;
}
.td-meta-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.td-meta-tags span {
  padding: 2px 8px;
  border-radius: 6px;
  background: #eef1f5;
  color: #7a8ba3;
  font-size: 12px;
  line-height: 1.7;
}
.td-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  color: #1b6b36;
  font-size: 12px;
}
.td-acts {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
}
.td-acts :deep(.kb-button) {
  margin: 0;
  width: 100%;
}
.todo-empty {
  padding: 40px;
  text-align: center;
  color: #8a94a3;
  font-size: 13px;
}
.todo-kind {
  flex: none;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
}
.todo-kind--blue {
  background: #e8eef9;
  color: #163b94;
}
.todo-kind--green {
  background: #e6f4f1;
  color: #0f5c44;
}
.todo-kind--orange {
  background: #fff4e5;
  color: #9a3412;
}
.todo-kind--indigo {
  background: #eaf0ff;
  color: #3b3f9e;
}
.todo-kind--purple {
  background: #f3eefb;
  color: #5b2e9c;
}
.todo-title {
  color: #17365d;
  font-size: 14px;
  font-weight: 600;
  min-width: 0;
}
.todo-status {
  margin-left: auto;
  color: #2455c8;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.todo-check--warning {
  color: #9a3412;
}
.supplement-input {
  grid-column: 1 / -1;
}
.expert-profile {
  margin-bottom: 12px;
  font-size: 13px;
  line-height: 1.7;
}
.expert-picker-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 64vh;
  overflow-y: auto;
}
.expert-section-title {
  margin-bottom: 8px;
  color: #56616f;
  font-size: 13px;
}
.expert-groups {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.expert-groups button,
.expert-choices button {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid #e3e7ed;
  background: #fff;
  color: #3a4655;
  cursor: pointer;
}
.expert-groups button {
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 12px;
}
.expert-check {
  flex: none;
  width: 16px;
  height: 16px;
  border: 1px solid #a0a9b6;
  border-radius: 4px;
  color: #fff;
  line-height: 14px;
  text-align: center;
}
.expert-groups button.active,
.expert-choices button.active {
  border-color: #1f4fc4;
  background: #eef3ff;
  color: #1f4fc4;
}
.expert-groups button.active .expert-check,
.expert-choices button.active .expert-check {
  border-color: #1f4fc4;
  background: #1f4fc4;
}
.expert-choices {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.expert-choices button {
  width: 100%;
  padding: 10px 12px;
  border-radius: 10px;
  text-align: left;
}
.expert-choices button > span:last-child {
  flex: 1;
}
.expert-choices small {
  margin-left: 8px;
  color: #56616f;
  font-size: 12px;
}
.expert-choices em {
  display: block;
  margin-top: 3px;
  color: #8e99a8;
  font-size: 11px;
  font-style: normal;
}
.expert-selected {
  color: #1f4fc4;
  font-size: 12px;
  font-weight: 600;
}
.province-choices {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
  margin-top: 14px;
}
</style>
