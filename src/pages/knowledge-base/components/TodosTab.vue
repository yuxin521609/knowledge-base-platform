<script lang="ts" setup>
import type { RoleCode, TodoItem, UnitAction, UnitFilterOptions } from "../types"
import { completeSupplement, confirmSupplement, decideDocumentAccess, getOperationList, getTodos, getUnitFilterOptions, handleAccess, handleExpertMention, manageTaxonomy, resolveTag, runKnowledgeAction } from "../api"
import { useInfinitePage } from "../composables/useInfinitePage"
import { actionLabels, stageLabel } from "../constants"

const props = defineProps<{ role: RoleCode }>()
const emit = defineEmits<{ changed: [], openUnit: [id: string] }>()
const pageRoot = ref<HTMLElement>()
const { items: todos, total, loading, loadingMore, refresh } = useInfinitePage(pageRoot, async page => (await getTodos(props.role, page)).data)
const unitStages = ref<UnitFilterOptions["unitStage"]>([])
const enumsLoaded = ref(false)
getUnitFilterOptions().then(({ data }) => { unitStages.value = data.unitStage; enumsLoaded.value = true }).catch(error => ElMessage.error((error as Error).message))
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

async function handle(todo: TodoItem, action: string) {
  // 按待办动作分派到对应业务接口；需要补充信息的动作先打开选择或输入界面。
  if (action === "revise-return") { emit("openUnit", todo.sourceId); return }
  if (action === "transfer-expert" || action === "approve-province-expert" || action === "request-expert") {
    activeTodo.value = todo; expertPurpose.value = action === "transfer-expert" ? "transfer" : "certify"
    if (action !== "transfer-expert") expertAction.value = action
    chosenExperts.value = []; expertGroups.value = []; expertQuery.value = ""; expertDialog.value = true; return
  }
  if (action === "submit-reply") {
    if (!expertReply.value.trim()) { ElMessage.warning("请先填写回复内容"); return }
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
    try { await resolveTag({ role: props.role, name: todo.sourceId, action: "confirm" }); ElMessage.success("已确认为本省标签"); await refresh(); emit("changed") } catch (error) { ElMessage.error((error as Error).message) }
    return
  }
  if (["approve-tag", "keep-tag", "approve-type", "reject-type"].includes(action)) {
    const taxonomyAction = ({ "approve-tag": "include-unified", "keep-tag": "keep-provincial", "approve-type": "approve-type", "reject-type": "reject-type" } as const)[action as "approve-tag" | "keep-tag" | "approve-type" | "reject-type"]
    try { await manageTaxonomy({ role: props.role, action: taxonomyAction, name: todo.sourceId }); ElMessage.success("已处理"); await refresh(); emit("changed") } catch (error) { ElMessage.error((error as Error).message) }
    return
  }
  if (action === "complete-supplement" || action === "confirm-supplement") {
    if (!supplementDraft[todo.id]?.trim()) { ElMessage.warning("请写出答复要点和依据"); return }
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
  <div ref="pageRoot" v-loading="loading">
    <div class="kb-toolbar"><span class="kb-toolbar-title">{{ role === 'ex' ? '专家工作台' : role === 'hq' ? '总部审核' : role === 'fj' || role === 'md' ? '省级审核' : '我的待办' }}</span><span class="kb-muted">{{ role === 'ex' ? '认证推给你的知识、回复被 @ 的研判问题' : '当前身份对应的确认、审核、认证和授权任务' }}</span></div>
    <div v-if="role === 'ex'" class="kb-card expert-profile"><b>专家画像：</b>王教授 · 擅长纺织、外贸、出口订单传导 · 近一年认证 46 条、被 @ 研判 12 次 · 认证知识平均命中率 87%</div>
    <div v-if="todos.length" class="kb-list">
      <div v-for="todo in todos" :key="todo.id" class="kb-card">
        <div class="kb-card-head"><el-tag type="warning" effect="plain">{{ todo.category }}</el-tag><h3>{{ todo.title }}</h3><el-tag v-if="enumsLoaded" type="info">{{ stageLabel(todo.status, unitStages) }}</el-tag></div>
        <div v-if="todo.content && todo.category !== '问答补充'" class="todo-content">{{ todo.content }}</div>
        <div v-else-if="!todo.content" class="kb-muted">来源：{{ todo.owner }}</div>
        <div v-if="todo.note" class="kb-muted supplement-note">{{ todo.category === '问答补充' ? '提问人说明：' : '' }}{{ todo.note }}</div>
        <div v-if="todo.checks?.length" class="todo-checks"><span v-for="check in todo.checks" :key="check">✓ {{ check }}</span></div>
        <el-input v-if="todo.category === '被 @' && todo.actions.length" v-model="expertReply" type="textarea" :rows="4" placeholder="请填写回复内容" class="supplement-input" />
        <el-input v-if="todo.category === '问答补充'" v-model="supplementDraft[todo.id]" type="textarea" :rows="3" :placeholder="todo.content ? '核对补充回答，可修改后确认入库' : '写出答复要点和依据'" class="supplement-input" />
        <div class="kb-actions">
          <el-button v-if="['知识审核', '专家认证复核', '退回修改'].includes(todo.category)" size="small" @click="emit('openUnit', todo.sourceId)">查看知识</el-button>
          <el-button v-if="todo.category === '共享申请' && todo.actions.some(action => action === 'publish')" size="small" @click="openScope(todo)">共享省份</el-button>
          <el-button v-for="action in todo.actions" :key="action" size="small" :type="['discard-city', 'reject-city', 'reject-draft', 'reject-expert', 'return-expert', 'reject-share', 'deny-access', 'deny-document-access', 'trial'].includes(action) ? 'default' : 'primary'" @click="handle(todo, action)">{{ actionName(action) }}</el-button>
          <el-button v-if="todo.actions.some(action => action === 'submit-province')" size="small" @click="holdCity">暂不提交</el-button>
        </div>
      </div>
    </div>
    <el-empty v-else description="当前身份暂无待办" />
    <div v-if="todos.length" class="kb-muted" style="padding: 12px 0; text-align: center">{{ loadingMore ? '正在加载…' : `已加载 ${todos.length} / ${total} 项待办` }}</div>
    <el-dialog v-model="expertDialog" :title="expertPurpose === 'transfer' ? '选择转交专家' : '选择补充专家'" width="560px"><div class="expert-picker-body"><div><div class="expert-section-title">专家组（勾选后发送给全组专家）</div><div class="expert-groups"><button v-for="province in ['福建', '蒙东', '江苏', '通用库']" :key="province" type="button" :class="{ active: expertGroups.includes(province) }" @click="toggleExpertGroup(province)"><span class="expert-check">{{ expertGroups.includes(province) ? '✓' : '' }}</span>{{ province }}（{{ expertNames.filter(item => item.province === province).length }} 位）</button></div></div><div><div class="expert-section-title">搜索专家（指定某位专家）</div><el-input v-model="expertQuery" placeholder="搜索专家姓名或专长" clearable /></div><div><div class="expert-section-title">选择专家（可多选）</div><div class="expert-choices"><button v-for="expert in filteredExperts" :key="expert.name" type="button" :class="{ active: selectedExpertNames.includes(expert.name) }" @click="toggleExpert(expert.name)"><span class="expert-check">{{ selectedExpertNames.includes(expert.name) ? '✓' : '' }}</span><span><b>{{ expert.name }}</b><small>{{ expert.speciality }}</small><em>{{ expert.province }} · 近一年认证 {{ expert.count }} 条 · 命中率 {{ expert.hit }}</em></span></button><span v-if="!filteredExperts.length" class="kb-muted">没有匹配专家，可清空搜索</span></div></div><p class="expert-selected">{{ selectedExpertNames.length ? `已选 ${selectedExpertNames.length} 位：${selectedExpertNames.join('、')}` : '尚未选择专家' }}</p></div><template #footer><el-button @click="expertDialog = false">取消</el-button><el-button type="primary" :disabled="!selectedExpertNames.length" @click="confirmExpert">{{ expertPurpose === 'transfer' ? '确认转交' : '确认选择' }}</el-button></template></el-dialog>
    <el-dialog v-model="scopeDialog" title="选择共享范围" width="620px"><div class="kb-actions"><el-button v-for="mode in ['全网', '指定省份']" :key="mode" :type="scopeMode === mode ? 'primary' : 'default'" @click="scopeMode = mode">{{ mode }}</el-button></div><el-checkbox-group v-if="scopeMode === '指定省份'" v-model="chosenProvinces" class="province-choices"><el-checkbox v-for="province in provinces" :key="province" :value="province">{{ province }}</el-checkbox></el-checkbox-group><template #footer><el-button @click="scopeDialog = false">取消</el-button><el-button type="primary" @click="confirmScope">确认发布</el-button></template></el-dialog>
    <el-dialog v-model="mergeDialog" title="合并到已有标签" width="560px"><p>申请标签：{{ activeTodo?.sourceId }}</p><el-select v-model="mergeTarget" placeholder="选择已有本省标签" style="width: 100%"><el-option v-for="name in mergeTargets" :key="name" :label="name" :value="name" /></el-select><el-button v-if="mergeTargetHasMore" link :loading="mergeTargetsLoading" @click="loadMergeTargets(mergeTargetPage + 1)">加载更多标签</el-button><template #footer><el-button @click="mergeDialog = false">取消</el-button><el-button type="primary" @click="confirmMerge">确认合并</el-button></template></el-dialog>
  </div>
</template>

<style scoped>
.supplement-input { margin-top: 12px; }
.supplement-note { margin-top: 8px; }
.todo-content { margin-top: 6px; color: #3a4655; font-size: 13px; line-height: 1.7; }
.todo-checks { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 8px; color: #1b6b36; font-size: 12px; }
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
