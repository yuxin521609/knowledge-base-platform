<script lang="ts" setup>
import type { KnowledgeType, LibrarySummary, OperationsData, RoleCode, TaxonomyActionInput } from "../types"
import { getLibraries, getOperationList, getOperations, manageTaxonomy, runOperationTask } from "../api"
import { confirmAction } from "../confirm"
import { knowledgeTypes } from "../constants"
import { getOwnRegion } from "../role"
import PermissionTab from "./PermissionTab.vue"

const props = defineProps<{ role: RoleCode }>()
const emit = defineEmits<{ changed: [], openTodos: [], openUnit: [id: string], openShare: [id: string], openUnits: [] }>()
const router = useRouter()
const active = ref("overview")
const operations = ref<Pick<OperationsData, "kpis" | "taxonomy" | "home">>()
const reminders = ref<OperationsData["reminders"]>([])
const rules = ref<OperationsData["rules"]>([])
const rulesDialog = ref(false)
const rulesLoading = ref(false)
const rulesPage = ref(1)
const rulesTotal = ref(0)
const libraries = ref<LibrarySummary[]>([])
const extensions = ref<OperationsData["extensions"]>([])
const rank = ref<OperationsData["rank"]>([])
const tasks = ref<OperationsData["tasks"]>([])
const taxonomyVersions = ref<string[]>([])
const listPages = reactive({ libraries: 1, extensions: 1, rank: 1, tasks: 1, taxonomyVersions: 1, reminders: 1 })
const listTotals = reactive({ libraries: 0, extensions: 0, rank: 0, tasks: 0, taxonomyVersions: 0, reminders: 0 })
const loading = ref(false)
const taxonomyBusy = ref(false)
// 运营页包含概览任务和分类标签维护；操作能力随身份变化。
const groupNames = ["文档类型", "九大类因素", "场景"]
const groupHints: Record<string, string> = { "文档类型": "决定抽取模板", "九大类因素": "检索与统计口径", "场景": "业务场景" }
const taxonomyDesc: Record<string, { description: string, templates: string[] }> = {
  "常规报告": { description: "月报、周报、快报", templates: ["研判案例", "事实结论"] },
  "专题报告": { description: "专项分析、课题", templates: ["分析方法", "因素机理"] },
  "智能问答": { description: "领导提问与答复记录", templates: ["问答对"] },
  "常态分析": { description: "各省日常分析中的参数测算", templates: ["因素机理"] },
  "气象气候": { description: "—", templates: [] },
  "宏观经济": { description: "—", templates: [] },
  "月度运行分析": { description: "—", templates: [] }
}
const selectedGroup = ref("文档类型")
const selectedItem = ref<{ group: string, name: string }>()
const selectedDetail = computed(() => selectedItem.value ? taxonomyDesc[selectedItem.value.name] || { description: "—", templates: [] } : undefined)
const newName = ref("")
const newDescription = ref("")
const templates = ref<KnowledgeType[]>(["因素机理", "研判案例"])
function toggleTemplate(kind: KnowledgeType) {
  const index = templates.value.indexOf(kind)
  if (index >= 0) templates.value.splice(index, 1)
  else templates.value.push(kind)
}
const renameTo = ref("")
const mergeTo = ref("")
const extensionName = ref("")
const extensionParent = ref("气象气候")
const requestedType = ref("研判后验报告")
const ownLib = computed(() => getOwnRegion()?.provinceName || ({ fj: "福建", qz: "福建", md: "蒙东", cf: "蒙东", hq: "通用库", ex: "" })[props.role])
const parents = computed(() => [...(operations.value?.taxonomy["场景"] || []), ...(operations.value?.taxonomy["九大类因素"] || [])])
const visibleExtensions = computed(() => extensions.value)
const flow = computed(() => ["地市录入", "地市确认", "省级审核", "专家认证", "入省级库", "后验验证", "申请共享", "总部审核", "入通用库"].map((label, index) => ({
  label,
  active: props.role === "qz" || props.role === "cf" ? index < 2 : props.role === "hq" ? index >= 7 : props.role === "ex" ? index === 3 : index >= 2 && index <= 6
})))

function isOwnLibrary(library: LibrarySummary) {
  return library.mine ?? library.name === ownLib.value
}

function libraryPermission(library: LibrarySummary) {
  if (library.permission) return library.permission
  if (props.role === "hq") return library.name === "通用库" ? "维护" : "运营查看"
  if (props.role === "ex") return "认证范围内可见"
  if (library.name === "通用库") return "只读调用"
  if (isOwnLibrary(library)) return props.role === "qz" || props.role === "cf" ? "本市上传 · 全省可读" : "维护"
  return library.name.startsWith("其余") ? "目录可见" : "目录可见 · 内容需授权"
}

function openReminder(item: OperationsData["reminders"][number]) {
  if (item.action === "share") emit("openShare", item.sourceId)
  else if (item.action === "unit") emit("openUnit", item.sourceId)
  else if (item.action === "contribution") emit("openTodos")
  else emit("openTodos")
}

async function loadRules(page = 1) {
  rulesDialog.value = true
  rulesLoading.value = true
  try {
    const { data } = await getOperationList("rules", props.role, page)
    rules.value = data.items
    rulesPage.value = data.page
    rulesTotal.value = data.total
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    rulesLoading.value = false
  }
}

/** 运营页每个记录表独立翻页，不触发其他表的重复请求。 */
async function changePage(list: keyof typeof listPages, page: number) {
  loading.value = true
  try {
    const response = list === "libraries" ? await getLibraries(props.role, page) : await getOperationList(list, props.role, page)
    listPages[list] = response.data.page
    listTotals[list] = response.data.total
    if (list === "libraries") libraries.value = response.data.items as LibrarySummary[]
    if (list === "extensions") extensions.value = response.data.items as OperationsData["extensions"]
    if (list === "rank") rank.value = response.data.items as OperationsData["rank"]
    if (list === "tasks") tasks.value = response.data.items as OperationsData["tasks"]
    if (list === "taxonomyVersions") taxonomyVersions.value = response.data.items as string[]
    if (list === "reminders") reminders.value = response.data.items as OperationsData["reminders"]
  } catch (error) { 
    ElMessage.error((error as Error).message) 
  } finally { 
    loading.value = false 
  }
}

async function refresh() {
  // 运营概览和各记录表独立请求第 1 页，服务端不返回整张列表。
  loading.value = true
  try {
    const [ops, libraryPage, extensionPage, rankPage, taskPage, versionPage, reminderPage] = await Promise.all([
      getOperations(props.role),
      getLibraries(props.role),
      getOperationList("extensions", props.role),
      getOperationList("rank", props.role),
      getOperationList("tasks", props.role),
      getOperationList("taxonomyVersions", props.role),
      getOperationList("reminders", props.role)
    ])
    operations.value = ops.data
    libraries.value = libraryPage.data.items
    extensions.value = extensionPage.data.items
    rank.value = rankPage.data.items
    tasks.value = taskPage.data.items
    taxonomyVersions.value = versionPage.data.items
    reminders.value = reminderPage.data.items
    for (const name of Object.keys(listPages) as (keyof typeof listPages)[]) listPages[name] = 1
    Object.assign(listTotals, { libraries: libraryPage.data.total, extensions: extensionPage.data.total, rank: rankPage.data.total, tasks: taskPage.data.total, taxonomyVersions: versionPage.data.total, reminders: reminderPage.data.total })
  } catch (error) { 
    ElMessage.error((error as Error).message) 
  } finally { 
    loading.value = false 
  }
}

// async function runTask(id: string) {
//   const task = tasks.value.find(item => item.id === id)
//   if (!await confirmAction(task?.action || "执行运营任务", task?.title || id)) return
//   try {
//     await runOperationTask(id, props.role)
//     ElMessage.success("运营任务已处理")
//     await refresh()
//     emit("changed")
//   } catch (error) { ElMessage.error((error as Error).message) }
// }

async function runTaxonomy(input: Omit<TaxonomyActionInput, "role">) {
  // 分类维护的增、改、合并和申请共用提交与刷新流程。
  if (taxonomyBusy.value) return false
  if (!input.name.trim()) {
    ElMessage.warning("请填写名称")
    return false
  }
  const labels: Record<TaxonomyActionInput["action"], string> = {
    "add-unified": "发布到统一体系",
    "rename-unified": "重命名分类",
    "merge-unified": "合并并停用分类",
    "add-extension": "添加扩展标签",
    "request-type": "申请新增文档类型",
    "request-unified": "申请纳入统一",
    "confirm-extension": "确认为本省标签",
    "include-unified": "纳入统一体系",
    "keep-provincial": "保留本省",
    "approve-type": "上线文档类型",
    "reject-type": "归入现有类型"
  }
  taxonomyBusy.value = true
  try {
    if (!await confirmAction(labels[input.action], input.target ? `${input.name} → ${input.target}` : input.name)) return false
    await manageTaxonomy({ ...input, name: input.name.trim(), role: props.role })
    ElMessage.success("分类与标签已更新")
    await refresh()
    emit("changed")
    return true
  } catch (error) {
    ElMessage.error((error as Error).message)
    return false
  } finally {
    taxonomyBusy.value = false
  }
}

function selectItem(group: string, name: string) {
  // 统一分类只允许总部维护，选中项后可重命名或合并。
  if (props.role !== "hq") return
  selectedItem.value = { group, name }
  renameTo.value = name
  mergeTo.value = ""
}

async function addUnified() {
  if (await runTaxonomy({ action: "add-unified", group: selectedGroup.value, name: newName.value, description: newDescription.value, templates: templates.value })) {
    newName.value = ""
    newDescription.value = ""
  }
}

async function changeUnified(action: "rename-unified" | "merge-unified") {
  if (!selectedItem.value) return
  if (await runTaxonomy({ action, group: selectedItem.value.group, name: selectedItem.value.name, target: action === "rename-unified" ? renameTo.value : mergeTo.value })) selectedItem.value = undefined
}

async function addExtension() {
  const name = extensionName.value.trim()
  if (!name) {
    ElMessage.warning("请填写二级标签名称")
    return
  }
  if (!parents.value.includes(extensionParent.value)) {
    ElMessage.warning("请选择有效的场景或因素分类")
    return
  }
  if (await runTaxonomy({ action: "add-extension", group: extensionParent.value, name })) extensionName.value = ""
}

async function requestType() {
  if (await runTaxonomy({ action: "request-type", name: requestedType.value })) requestedType.value = ""
}

watch(() => props.role, refresh, { immediate: true })
</script>

<template>
  <!-- 概览任务与分类标签维护由 active 切换。 -->
  <div v-loading="loading" class="operations-page">
    <el-radio-group v-model="active" class="operations-nav">
      <el-radio-button label="概览" value="overview" /><el-radio-button label="分类与标签" value="taxonomy" />
      <!-- 贡献与运营入口已注释： <el-radio-button label="贡献与运营" value="contribution" /> -->
      <el-radio-button label="权限管理" value="permission" />
    </el-radio-group>

    <template v-if="operations && active === 'overview'">
      <h2 class="overview-title">{{ operations.home.title }}</h2>
      <section class="kb-card overview-flow"><h3>知识怎么流转</h3><div class="flow-steps"><template v-for="(item, index) in flow" :key="item.label"><span :class="{ active: item.active }">{{ item.label }}</span><b v-if="index < flow.length - 1">→</b></template></div></section>
      <div class="overview-columns">
        <div class="overview-main">
          <div class="overview-layers">
            <section class="kb-card asset-card"><h3><span>①</span>文档库</h3><strong class="asset-count">{{ operations.home.documentCount }} 份</strong><p>业务人员上传月报、专题、智能问答、常态分析；原样保存，检索时可引用出处。</p><el-button :disabled="role === 'ex'" @click="router.push('/knowledge-base/upload')">上传文档</el-button></section>
            <section class="kb-card asset-card"><h3><span>②</span>知识单元</h3><strong class="asset-count">{{ operations.home.unitCount }} 条</strong><p>事实知识 · 方法知识 · 流程知识 · 推理知识 · 案例与经验 · 常见问答；地市确认 → 省级审核 → 总部审核，逐级流转。</p><el-button @click="emit('openUnits')">查看知识单元</el-button></section>
            <section class="kb-card asset-card"><h3><span>③</span>规则库</h3><strong class="asset-count">{{ operations.home.ruleCount }} 条规则</strong><p>因素机理、方法里能算的部分结构化成规则，按 县→市→省→全网 就近取值，供八步法 1.2 和动态图研判调用。</p><el-button @click="loadRules()">查看规则</el-button></section>
          </div>
          <section class="kb-card library-card">
            <h3>库房</h3><p class="overview-description">同一平台，按单位隔离；调用时通用库与本省库叠加，本地优先。他省库目录可见，内容需授权。</p>
            <el-table :data="libraries" class="library-table" :row-class-name="({ row }) => isOwnLibrary(row as LibrarySummary) ? 'own-library' : ''"><el-table-column label="库房" min-width="150"><template #default="{ row }"><strong>{{ row.name }}{{ isOwnLibrary(row as LibrarySummary) ? '（我的）' : '' }}</strong></template></el-table-column><el-table-column prop="documents" label="文档" min-width="90" align="left" /><el-table-column prop="units" label="知识单元" min-width="110" align="left" /><el-table-column prop="verified" label="后验验证" min-width="110" align="left" /><el-table-column label="我的权限" min-width="200"><template #default="{ row }"><span class="library-permission" :class="{ own: isOwnLibrary(row as LibrarySummary), restricted: libraryPermission(row as LibrarySummary).includes('授权') }">{{ libraryPermission(row as LibrarySummary) }}</span></template></el-table-column></el-table>
            <el-pagination v-if="listTotals.libraries > 10" :current-page="listPages.libraries" :page-size="10" :total="listTotals.libraries" layout="total, prev, pager, next" @current-change="page => changePage('libraries', page)" />
          </section>
        </div>
        <aside class="kb-card overview-todos"><h3>我的待办</h3><div v-for="item in reminders" :key="item.id" class="reminder-row"><span>{{ item.title }}</span><el-button size="small" @click="openReminder(item)">{{ item.label }}</el-button></div><p v-if="!reminders.length" class="overview-description">暂无待办</p><el-pagination v-if="listTotals.reminders > 10" :current-page="listPages.reminders" :page-size="10" :total="listTotals.reminders" layout="prev, pager, next" @current-change="page => changePage('reminders', page)" /></aside>
      </div>
    </template>

    <template v-if="operations && active === 'taxonomy'">
      <div class="taxonomy-columns">
        <section class="kb-card taxonomy-section">
          <h3>总部统一 <small>{{ role === 'hq' ? '总部可维护' : '各省只读' }}</small></h3>
          <div v-for="group in groupNames" :key="group" class="taxonomy-group"><strong>{{ group }} <small>{{ groupHints[group] }}</small></strong><div class="kb-tags"><button v-for="item in operations.taxonomy[group] || []" :key="item" class="taxonomy-tag" :class="{ selectable: role === 'hq', selected: selectedItem?.name === item && selectedItem.group === group }" @click="selectItem(group, item)">{{ item }}</button></div></div>
          <div v-if="role === 'hq'" class="taxonomy-editor"><strong>总部维护 <small>点上面任一项可改名、合并、停用；或在下面新增</small></strong><div class="kb-actions"><span>新增到</span><el-button v-for="group in groupNames" :key="group" size="small" :type="selectedGroup === group ? 'primary' : 'default'" @click="selectedGroup = group">{{ group }}</el-button></div><div class="kb-actions"><el-input v-model="newName" placeholder="名称" style="width: 180px" /><el-input v-model="newDescription" placeholder="说明（口径、包含什么）" style="flex: 1" /></div><div v-if="selectedGroup === '文档类型'" class="kb-actions"><span>抽取模板：抽成</span><div class="kb-tags template-tags"><button v-for="kind in knowledgeTypes" :key="kind" type="button" class="template-tag" :class="{ on: templates.includes(kind) }" @click="toggleTemplate(kind)">{{ kind }}</button></div></div><div class="kb-actions"><el-button type="primary" size="small" @click="addUnified">发布到统一体系</el-button><small>发布即生成新版本；新增九大类因素会触发存量知识自动重打标 + 抽查</small></div></div>
          <div v-if="selectedItem && role === 'hq'" class="taxonomy-editor taxonomy-editor--plain">
            <div>
              <b>{{ selectedItem.name }}</b>
              <small> · {{ selectedItem.group }} · 已使用 268 次</small>
            </div>
            <div class="taxonomy-detail-line">说明：{{ selectedDetail?.description || '—' }}</div>
            <div v-if="selectedDetail?.templates.length" class="taxonomy-detail-line">抽取模板：{{ selectedDetail.templates.join('、') }}</div>
            <div class="kb-actions">
              <span>改名为</span><el-input v-model="renameTo" style="width: 140px" />
              <el-button size="small" @click="changeUnified('rename-unified')">改名</el-button>
              <span>合并到</span>
              <el-select v-model="mergeTo" placeholder="选择" style="width: 140px">
                <el-option v-for="item in operations.taxonomy[selectedItem.group].filter(item => item !== selectedItem?.name)" :key="item" :label="item" :value="item" />
              </el-select>
              <el-button size="small" @click="changeUnified('merge-unified')">合并并停用</el-button>
              <el-button size="small" @click="selectedItem = undefined">关闭</el-button>
            </div>
          </div>
          <div class="taxonomy-versions"><b>版本记录</b><div v-for="version in taxonomyVersions" :key="version">{{ version }}</div><el-pagination v-if="listTotals.taxonomyVersions > 10" :current-page="listPages.taxonomyVersions" :page-size="10" :total="listTotals.taxonomyVersions" layout="total, prev, pager, next" @current-change="page => changePage('taxonomyVersions', page)" /></div>
          <div v-if="role === 'fj' || role === 'md'" class="type-request-box">
            <div class="type-request-row"><strong>现有文档类型不合适？</strong><el-input v-model="requestedType" style="width: 170px" /><el-button size="small" @click="requestType">申请新增文档类型</el-button></div>
            <small>总部配好抽取模板后全网生效</small>
          </div>
        </section>
        <section class="kb-card taxonomy-section extension-section">
          <h3>各单位扩展标签</h3>
          <div v-if="role !== 'hq' && role !== 'ex'" class="kb-actions">
            <el-select v-model="extensionParent" :disabled="taxonomyBusy" style="width: 150px">
              <el-option v-for="parent in parents" :key="parent" :label="parent" :value="parent" /></el-select>
            <el-input v-model="extensionName" :disabled="taxonomyBusy" placeholder="二级标签名称" style="width: 165px" @keyup.enter="addExtension" />
            <el-button type="primary" size="small" :disabled="taxonomyBusy" @click="addExtension">添加</el-button>
          </div>
          <el-table :data="visibleExtensions" border>
            <el-table-column prop="t" label="标签" min-width="100" />
            <el-table-column prop="parent" label="挂在" min-width="100" />
            <el-table-column prop="unit" label="单位" width="80" />
            <el-table-column prop="n" label="使用" width="65" />
            <el-table-column label="状态" min-width="140"><template #default="{ row }"><span class="ext-status" :class="row.st === '本省可用' ? 'ext-status--ok' : row.st === '待省确认' ? 'ext-status--warn' : ''">{{ row.st === '已合并' && row.mergedInto ? `已合并至「${row.mergedInto}」` : row.st }}</span></template></el-table-column>
            <el-table-column label="操作" min-width="150"><template #default="scope">
              <el-button v-if="(role === 'fj' || role === 'md') && scope.row.prov === ownLib && scope.row.st === '本省可用'" size="small" :disabled="taxonomyBusy" @click="runTaxonomy({ action: 'request-unified', name: scope.row.t, province: scope.row.prov })">申请纳入统一</el-button>
              <el-button v-else-if="(role === 'fj' || role === 'md') && scope.row.prov === ownLib && scope.row.st === '待省确认'" size="small" :disabled="taxonomyBusy" @click="runTaxonomy({ action: 'confirm-extension', name: scope.row.t, province: scope.row.prov })">确认为本省标签</el-button>
              <el-button v-else-if="role === 'hq' && scope.row.st === '申请纳入统一'" size="small" @click="emit('openTodos')">去审核</el-button>
              <el-button v-else-if="role === 'hq' && scope.row.st === '本省可用' && scope.row.n >= 20" size="small" :disabled="taxonomyBusy" @click="runTaxonomy({ action: 'include-unified', name: scope.row.t, province: scope.row.prov })">主动纳入统一</el-button>
            </template></el-table-column>
          </el-table>
          <el-pagination v-if="listTotals.extensions > 10" :current-page="listPages.extensions" :page-size="10" :total="listTotals.extensions" layout="total, prev, pager, next" @current-change="page => changePage('extensions', page)" />
        </section>
      </div>
    </template>

    <!-- 贡献与运营页面已注释：
    <template v-if="operations && active === 'contribution'">
      <h2 class="overview-title">贡献与运营</h2>
      <div class="kb-grid"><div v-for="item in operations.kpis" :key="item.label" class="kb-metric"><span>{{ item.label }}</span><strong>{{ item.value }}</strong><span class="kb-muted">{{ item.note }}</span></div></div>
      <div class="operations-columns">
        <section class="kb-card"><h3>贡献排行（按被引用 × 命中率）</h3><el-table :data="rank" :row-class-name="({ row }) => row.unit === ownLib ? 'own-library' : ''"><el-table-column type="index" label="序号" width="65" align="left" :index="index => (listPages.rank - 1) * 10 + index + 1" /><el-table-column prop="name" label="贡献者" min-width="160" /><el-table-column prop="unit" label="单位" min-width="135" /><el-table-column prop="count" label="知识单元" width="110" align="left" /><el-table-column prop="cites" label="被引用" width="100" align="left" /><el-table-column prop="hit" label="平均命中率" width="120" align="left" /></el-table><el-pagination v-if="listTotals.rank > 10" :current-page="listPages.rank" :page-size="10" :total="listTotals.rank" layout="total, prev, pager, next" @current-change="page => changePage('rank', page)" /></section>
        <section class="kb-card"><h3>本月运营</h3><div v-for="task in tasks" :key="task.id" class="task-row"><span>{{ task.title }}</span><el-button v-if="!task.done && role === 'hq'" size="small" @click="runTask(task.id)">{{ task.action }}</el-button><span v-else class="task-result">{{ task.done || '待处理' }}</span></div><el-pagination v-if="listTotals.tasks > 10" :current-page="listPages.tasks" :page-size="10" :total="listTotals.tasks" layout="total, prev, pager, next" @current-change="page => changePage('tasks', page)" /></section>
      </div>
    </template>
    -->

    <template v-if="active === 'permission'">
      <PermissionTab :role="role" />
    </template>
    <el-dialog v-model="rulesDialog" title="规则目录" width="min(1000px, calc(100vw - 32px))" append-to-body align-center class="operations-rules-dialog">
      <el-table v-loading="rulesLoading" :data="rules" row-key="id" max-height="60vh"><el-table-column type="expand"><template #default="{ row }"><div class="rule-detail"><p>{{ row.description }}</p><pre>{{ row.expression }}</pre><p>适用：{{ row.scope }} · 版本：{{ row.version }}</p><p>来源：{{ row.source }}</p><el-table v-if="row.parameters.length" :data="row.parameters"><el-table-column label="参数" min-width="130"><template #default="{ row: parameter }">{{ parameter[0] }}</template></el-table-column><el-table-column label="取值" min-width="100"><template #default="{ row: parameter }">{{ parameter[1] }} {{ parameter[2] }}</template></el-table-column><el-table-column label="参考区间" min-width="120"><template #default="{ row: parameter }">{{ parameter[3] }}</template></el-table-column></el-table></div></template></el-table-column><el-table-column prop="id" label="规则编号" min-width="140" /><el-table-column prop="name" label="规则名称" min-width="210" /><el-table-column prop="category" label="分类" min-width="130" /><el-table-column prop="object" label="对象" min-width="140" /><el-table-column prop="status" label="状态" width="90" /></el-table>
      <template #footer><el-pagination :current-page="rulesPage" :page-size="10" :total="rulesTotal" layout="total, prev, pager, next" @current-change="loadRules" /><el-button @click="rulesDialog = false">关闭</el-button></template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.section-heading { margin-top: 24px; }
.operations-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
  border-radius: 12px;
  background: #f4f6f9;
}
.operations-nav {
  display: flex;
  gap: 8px;
  align-self: flex-start;
}
.operations-nav :deep(.kb-radio-button .kb-radio-button__inner) {
  padding: 8px 12px;
  border: 1px solid #cbd2dc;
  border-radius: 20px;
  box-shadow: none;
  font-size: 13px;
}
.operations-page .kb-card {
  padding: 16px 18px;
  border-radius: 12px;
  box-shadow: none;
}
.overview-title {
  margin: 0;
  font-size: 17px;
}
.overview-description {
  margin: 0;
  color: #56616f;
  font-size: 13px;
  line-height: 1.7;
}
.overview-flow h3,
.library-card h3,
.overview-todos h3 {
  margin-bottom: 6px;
}
.flow-steps {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  font-size: 12px;
}
.flow-steps span {
  padding: 2px 8px;
  border-radius: 10px;
  background: #f4f6f9;
  color: #56616f;
}
.flow-steps span.active {
  background: #1f4fc4;
  color: #fff;
  font-weight: 600;
}
.flow-steps b {
  color: #a0a9b6;
  font-weight: 400;
}
.overview-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  align-items: start;
  gap: 16px;
}
.overview-main {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.overview-layers {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.operations-page .asset-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 14px 16px;
}
.asset-card h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}
.asset-card h3 span {
  padding: 2px 8px;
  border-radius: 6px;
  background: #1f4fc4;
  color: #fff;
  font-size: 12px;
}
.asset-count {
  font-size: 26px;
  line-height: 1.4;
}
.asset-card p {
  flex: 1;
  margin: 0;
  color: #56616f;
  font-size: 12px;
  line-height: 1.6;
}
.asset-card :deep(.kb-button) {
  margin-top: 2px;
}
.library-card > p {
  margin-bottom: 10px;
}
.operations-page :deep(.kb-table th.kb-table__cell) {
  background: #f7f8fa;
  color: #56616f;
  font-size: 13px;
}
.operations-page :deep(.own-library td.kb-table__cell) {
  background: #f5faf8;
}
.library-permission {
  color: #3a4655;
  font-size: 12px;
  font-weight: 600;
}
.library-permission.own {
  color: #0f5c44;
}
.library-permission.restricted {
  color: #9a3412;
}
.reminder-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid #edf0f4;
  font-size: 13px;
  line-height: 1.6;
}
.reminder-row > span {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.reminder-row :deep(.kb-button) {
  flex-shrink: 0;
}
.rule-detail {
  padding: 0 20px 12px;
  color: #425570;
  font-size: 13px;
}
.rule-detail pre {
  padding: 12px;
  border-radius: 8px;
  background: #f6f8fc;
  font-family: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
:global(.operations-rules-dialog .kb-dialog__footer) {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.task-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.operations-columns { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 16px; }
.operations-columns > section:first-child { flex: 1 1 520px; min-width: 0; }
.operations-columns > section:last-child { flex: 1 1 320px; min-width: 0; }
.operations-columns h3 { margin: 0 0 10px; font-size: 16px; }
.operations-columns .task-row { padding: 9px 0; border-bottom: 1px solid #edf0f4; font-size: 13px; }
.task-result { color: #1b6b36; font-size: 12px; }
.taxonomy-columns { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 16px; }
.taxonomy-columns > section:first-child { flex: 1 1 420px; }
.taxonomy-columns > section:last-child { flex: 1 1 380px; }
.taxonomy-section { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.taxonomy-section h3 { margin: 0; font-size: 16px; }
.taxonomy-section small { color: #56616f; font-size: 12px; font-weight: 400; }
.taxonomy-group strong { display: block; margin-bottom: 6px; font-size: 13px; }
.taxonomy-tag { padding: 3px 10px; border: 0; border-radius: 12px; background: #0f5138; color: #fff; font-size: 12px; }
.taxonomy-tag.selectable { cursor: pointer; }
.taxonomy-tag.selected { outline: 2px solid #f0a040; }
.taxonomy-editor { display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; border: 1px solid #a6d4c1; border-radius: 10px; background: #f5fbf8; font-size: 13px; }
.taxonomy-editor :deep(.kb-button + .kb-button) { margin-left: 0; }
.taxonomy-editor--plain { background: transparent; border: 1px solid #e3e7ed; }
.taxonomy-detail-line { color: #56616f; font-size: 13px; line-height: 1.7; }
.template-tags { gap: 10px 16px; }
.template-tag { padding: 5px 14px; border: 1px solid #cbd2dc; border-radius: 16px; background: #fff; color: #3a4655; font-size: 13px; cursor: pointer; }
.template-tag.on { background: #2F6FE4; border-color: #2F6FE4; color: #fff; }
.taxonomy-versions { padding-top: 8px; border-top: 1px dashed #e3e7ed; color: #56616f; font-size: 12px; line-height: 1.8; }
.taxonomy-versions b { color: #17212e; }
.type-request-box { display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border: 1px solid #e3e7ed; border-radius: 10px; background: #f7f9fc; font-size: 13px; }
.type-request-row { display: flex; align-items: center; gap: 12px; }
.type-request-row strong { color: #17212e; font-size: 14px; white-space: nowrap; }
.type-request-box small { color: #8a94a3; font-size: 12px; }
.ext-status { display: inline-block; padding: 2px 8px; border-radius: 6px; font-size: 12px; font-weight: 600; white-space: nowrap; background: #eef2f7; color: #56616f; }
.ext-status--ok { background: #e7f6ec; color: #1b6b36; }
.ext-status--warn { background: #fff4e5; color: #9a3412; }

@media (max-width: 1200px) {
  .overview-columns {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 700px) {
  .overview-layers {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
