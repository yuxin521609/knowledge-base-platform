<script lang="ts" setup>
import type { KnowledgeType, LibrarySummary, OperationsData, RoleCode, TaxonomyActionInput } from "../types"
import { getLibraries, getOperationList, getOperations, manageTaxonomy, runOperationTask } from "../api"
import { knowledgeTypes } from "../constants"
import { getOwnRegion } from "../role"

const props = defineProps<{ role: RoleCode }>()
const emit = defineEmits<{ changed: [], openTodos: [] }>()
const active = ref("overview")
const operations = ref<Pick<OperationsData, "kpis" | "taxonomy">>()
const libraries = ref<LibrarySummary[]>([])
const extensions = ref<OperationsData["extensions"]>([])
const rank = ref<OperationsData["rank"]>([])
const tasks = ref<OperationsData["tasks"]>([])
const taxonomyVersions = ref<string[]>([])
const listPages = reactive({ libraries: 1, extensions: 1, rank: 1, tasks: 1, taxonomyVersions: 1 })
const listTotals = reactive({ libraries: 0, extensions: 0, rank: 0, tasks: 0, taxonomyVersions: 0 })
const loading = ref(false)
// 运营页包含概览任务和分类标签维护；操作能力随身份变化。
const groupNames = ["文档类型", "九大类因素", "场景"]
const groupHints: Record<string, string> = { "文档类型": "决定抽取模板", "九大类因素": "检索与统计口径", "场景": "业务场景" }
const selectedGroup = ref("文档类型")
const selectedItem = ref<{ group: string, name: string }>()
const newName = ref("")
const newDescription = ref("")
const templates = ref<KnowledgeType[]>([])
const renameTo = ref("")
const mergeTo = ref("")
const extensionName = ref("")
const extensionParent = ref("气象气候")
const requestedType = ref("研判后验报告")
const ownLib = computed(() => getOwnRegion()?.provinceName || ({ fj: "福建", qz: "福建", md: "蒙东", cf: "蒙东", hq: "通用库", ex: "" })[props.role])
const parents = computed(() => [...(operations.value?.taxonomy["场景"] || []), ...(operations.value?.taxonomy["九大类因素"] || [])])
const visibleExtensions = computed(() => extensions.value)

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
  } catch (error) { ElMessage.error((error as Error).message) } finally { loading.value = false }
}

async function refresh() {
  // 运营概览和各记录表独立请求第 1 页，服务端不返回整张列表。
  loading.value = true
  try {
    const [ops, libraryPage, extensionPage, rankPage, taskPage, versionPage] = await Promise.all([
      getOperations(props.role), getLibraries(props.role), getOperationList("extensions", props.role),
      getOperationList("rank", props.role), getOperationList("tasks", props.role), getOperationList("taxonomyVersions", props.role)
    ])
    operations.value = ops.data
    libraries.value = libraryPage.data.items
    extensions.value = extensionPage.data.items
    rank.value = rankPage.data.items
    tasks.value = taskPage.data.items
    taxonomyVersions.value = versionPage.data.items
    for (const name of Object.keys(listPages) as (keyof typeof listPages)[]) listPages[name] = 1
    Object.assign(listTotals, { libraries: libraryPage.data.total, extensions: extensionPage.data.total, rank: rankPage.data.total, tasks: taskPage.data.total, taxonomyVersions: versionPage.data.total })
  } catch (error) { ElMessage.error((error as Error).message) } finally { loading.value = false }
}

async function runTask(id: string) {
  try {
    await runOperationTask(id, props.role)
    ElMessage.success("运营任务已处理")
    await refresh()
    emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

async function runTaxonomy(input: Omit<TaxonomyActionInput, "role">) {
  // 分类维护的增、改、合并和申请共用提交与刷新流程。
  try {
    await manageTaxonomy({ ...input, role: props.role })
    ElMessage.success("分类与标签已更新")
    await refresh()
    emit("changed")
    return true
  } catch (error) { ElMessage.error((error as Error).message); return false }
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
  if (await runTaxonomy({ action: "add-extension", group: extensionParent.value, name: extensionName.value })) extensionName.value = ""
}

async function requestType() {
  if (await runTaxonomy({ action: "request-type", name: requestedType.value })) requestedType.value = ""
}

watch(() => props.role, refresh, { immediate: true })
</script>

<template>
  <!-- 概览任务与分类标签维护由 active 切换。 -->
  <div v-loading="loading">
    <div class="kb-toolbar"><span class="kb-toolbar-title">知识运营</span><span class="kb-muted">资产规模、分类体系、贡献与治理</span></div>
    <el-radio-group v-model="active" style="margin-bottom: 20px">
      <el-radio-button label="概览" value="overview" /><el-radio-button label="分类与标签" value="taxonomy" /><el-radio-button label="贡献与运营" value="contribution" />
    </el-radio-group>

    <template v-if="operations && active === 'overview'">
      <div class="kb-grid"><div v-for="item in operations.kpis" :key="item.label" class="kb-metric"><span>{{ item.label }}</span><strong>{{ item.value }}</strong><span class="kb-muted">{{ item.note }}</span></div></div>
      <div class="kb-toolbar"><span class="kb-toolbar-title">库房分布</span><span class="kb-muted">总部统一平台 · 1 个通用库 + 27 个省级库</span></div>
      <el-table :data="libraries" border><el-table-column prop="name" label="库房" min-width="120" /><el-table-column prop="description" label="说明" min-width="170" /><el-table-column prop="documents" label="文档" width="100" /><el-table-column prop="units" label="知识单元" width="120" /><el-table-column prop="verified" label="后验验证" width="120" /></el-table>
      <el-pagination v-if="listTotals.libraries > 10" :current-page="listPages.libraries" :page-size="10" :total="listTotals.libraries" layout="total, prev, pager, next" @current-change="page => changePage('libraries', page)" />
    </template>

    <template v-if="operations && active === 'taxonomy'">
      <h3 class="taxonomy-title">分类与标签</h3>
      <p class="taxonomy-intro">一级体系由总部统一（文档类型决定抽取模板，九大类因素决定检索和统计口径，不能各省自改）；省、市可以在统一体系下自定义二级标签，本省立即可用。用得多的标签可申请纳入统一体系，全网共用。</p>
      <div class="taxonomy-columns">
        <section class="kb-card taxonomy-section">
          <h3>总部统一 <small>{{ role === 'hq' ? '总部可维护' : '各省只读' }}</small></h3>
          <div v-for="group in groupNames" :key="group" class="taxonomy-group"><strong>{{ group }} <small>{{ groupHints[group] }}</small></strong><div class="kb-tags"><button v-for="item in operations.taxonomy[group] || []" :key="item" class="taxonomy-tag" :class="{ selectable: role === 'hq', selected: selectedItem?.name === item && selectedItem.group === group }" @click="selectItem(group, item)">{{ item }}</button></div></div>
          <div v-if="role === 'hq'" class="taxonomy-editor"><strong>总部维护 <small>点上面任一项可改名、合并；或在下面新增</small></strong><div class="kb-actions"><span>新增到</span><el-button v-for="group in groupNames" :key="group" size="small" :type="selectedGroup === group ? 'primary' : 'default'" @click="selectedGroup = group">{{ group }}</el-button></div><div class="kb-actions"><el-input v-model="newName" placeholder="名称" style="width: 180px" /><el-input v-model="newDescription" placeholder="说明（口径、包含什么）" style="flex: 1" /></div><div v-if="selectedGroup === '文档类型'" class="kb-actions"><span>抽取模板：抽成</span><el-checkbox-group v-model="templates"><el-checkbox v-for="kind in knowledgeTypes" :key="kind" :value="kind">{{ kind }}</el-checkbox></el-checkbox-group></div><div class="kb-actions"><el-button type="primary" size="small" @click="addUnified">发布到统一体系</el-button><small>发布即生成新版本；新增九大类因素会触发存量知识自动重打标 + 抽查</small></div></div>
          <div v-if="selectedItem && role === 'hq'" class="taxonomy-editor"><div><b>{{ selectedItem.name }}</b><small> · {{ selectedItem.group }}</small></div><div v-if="selectedItem.group === '文档类型'" class="kb-muted">抽取模板由该类型对应的配置决定</div><div class="kb-actions"><span>改名为</span><el-input v-model="renameTo" style="width: 150px" /><el-button size="small" @click="changeUnified('rename-unified')">改名</el-button><span>合并到</span><el-select v-model="mergeTo" placeholder="选择" style="width: 150px"><el-option v-for="item in operations.taxonomy[selectedItem.group].filter(item => item !== selectedItem?.name)" :key="item" :label="item" :value="item" /></el-select><el-button size="small" @click="changeUnified('merge-unified')">合并并停用</el-button><el-button size="small" @click="selectedItem = undefined">关闭</el-button></div></div>
          <div class="taxonomy-versions"><b>版本记录</b><div v-for="version in taxonomyVersions" :key="version">{{ version }}</div><el-pagination v-if="listTotals.taxonomyVersions > 10" :current-page="listPages.taxonomyVersions" :page-size="10" :total="listTotals.taxonomyVersions" layout="total, prev, pager, next" @current-change="page => changePage('taxonomyVersions', page)" /></div>
          <div v-if="role === 'fj' || role === 'md'" class="taxonomy-editor kb-actions"><span>现有文档类型不合适？</span><el-input v-model="requestedType" style="width: 170px" /><el-button size="small" @click="requestType">申请新增文档类型</el-button><small>总部配好抽取模板后全网生效</small></div>
        </section>
        <section class="kb-card taxonomy-section"><h3>各单位扩展标签</h3><div v-if="role !== 'hq' && role !== 'ex'" class="kb-actions"><el-select v-model="extensionParent" style="width: 150px"><el-option v-for="parent in parents" :key="parent" :label="parent" :value="parent" /></el-select><el-input v-model="extensionName" placeholder="二级标签名称" style="width: 165px" /><el-button type="primary" size="small" @click="addExtension">添加</el-button></div><el-table :data="visibleExtensions" border><el-table-column prop="t" label="标签" min-width="100" /><el-table-column prop="parent" label="挂在" min-width="100" /><el-table-column prop="unit" label="单位" width="80" /><el-table-column prop="n" label="使用" width="65" /><el-table-column prop="st" label="状态" min-width="110" /><el-table-column label="操作" min-width="120"><template #default="scope"><el-button v-if="(role === 'fj' || role === 'md') && scope.row.prov === ownLib && scope.row.st === '本省可用'" size="small" @click="runTaxonomy({ action: 'request-unified', name: scope.row.t })">申请纳入统一</el-button><el-button v-else-if="(role === 'fj' || role === 'md') && scope.row.prov === ownLib && scope.row.st === '待省确认'" size="small" @click="runTaxonomy({ action: 'confirm-extension', name: scope.row.t })">确认为本省标签</el-button><el-button v-else-if="role === 'hq' && scope.row.st === '申请纳入统一'" size="small" @click="emit('openTodos')">去审核</el-button><el-button v-else-if="role === 'hq' && scope.row.st === '本省可用' && scope.row.n >= 20" size="small" @click="runTaxonomy({ action: 'include-unified', name: scope.row.t })">主动纳入统一</el-button></template></el-table-column></el-table><el-pagination v-if="listTotals.extensions > 10" :current-page="listPages.extensions" :page-size="10" :total="listTotals.extensions" layout="total, prev, pager, next" @current-change="page => changePage('extensions', page)" /></section>
      </div>
    </template>

    <template v-if="operations && active === 'contribution'">
      <div class="kb-grid"><div v-for="item in operations.kpis" :key="item.label" class="kb-metric"><span>{{ item.label }}</span><strong>{{ item.value }}</strong><span class="kb-muted">{{ item.note }}</span></div></div>
      <div class="operations-columns">
        <section class="kb-card"><h3>贡献排行（按被引用 × 命中率）</h3><el-table :data="rank" border><el-table-column type="index" label="序号" width="65" align="left" :index="index => (listPages.rank - 1) * 10 + index + 1" /><el-table-column prop="name" label="贡献者" min-width="160" /><el-table-column prop="unit" label="单位" min-width="135" /><el-table-column prop="count" label="知识单元" width="110" /><el-table-column prop="cites" label="被引用" width="100" /><el-table-column prop="hit" label="平均命中率" width="120" /></el-table><el-pagination v-if="listTotals.rank > 10" :current-page="listPages.rank" :page-size="10" :total="listTotals.rank" layout="total, prev, pager, next" @current-change="page => changePage('rank', page)" /></section>
        <section class="kb-card"><h3>本月运营</h3><div v-for="task in tasks" :key="task.id" class="task-row"><span>{{ task.title }}</span><el-button v-if="!task.done && role === 'hq'" size="small" @click="runTask(task.id)">{{ task.action }}</el-button><span v-else class="task-result">{{ task.done || '待处理' }}</span></div><el-pagination v-if="listTotals.tasks > 10" :current-page="listPages.tasks" :page-size="10" :total="listTotals.tasks" layout="total, prev, pager, next" @current-change="page => changePage('tasks', page)" /></section>
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.section-heading { margin-top: 24px; }
.task-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.operations-columns { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 16px; }
.operations-columns > section:first-child { flex: 1 1 520px; min-width: 0; }
.operations-columns > section:last-child { flex: 1 1 320px; min-width: 0; }
.operations-columns h3 { margin: 0 0 10px; font-size: 16px; }
.operations-columns .task-row { padding: 9px 0; border-bottom: 1px solid #edf0f4; font-size: 13px; }
.task-result { color: #1b6b36; font-size: 12px; }
.taxonomy-title { margin: 0 0 6px; font-size: 17px; }
.taxonomy-intro { margin: 0 0 14px; color: #56616f; font-size: 13px; line-height: 1.7; }
.taxonomy-columns { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 16px; }
.taxonomy-columns > section:first-child { flex: 1 1 420px; }
.taxonomy-columns > section:last-child { flex: 1 1 380px; }
.taxonomy-section { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.taxonomy-section h3 { margin: 0; font-size: 16px; }
.taxonomy-section small { color: #56616f; font-size: 12px; font-weight: 400; }
.taxonomy-group strong { display: block; margin-bottom: 6px; font-size: 13px; }
.taxonomy-tag { padding: 3px 10px; border: 0; border-radius: 12px; background: #14325e; color: #fff; font-size: 12px; }
.taxonomy-tag.selectable { cursor: pointer; }
.taxonomy-tag.selected { outline: 2px solid #f0a040; }
.taxonomy-editor { display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; border: 1px solid #a9bce6; border-radius: 10px; background: #fafcff; font-size: 13px; }
.taxonomy-editor :deep(.kb-button + .kb-button) { margin-left: 0; }
.taxonomy-versions { padding-top: 8px; border-top: 1px dashed #e3e7ed; color: #56616f; font-size: 12px; line-height: 1.8; }
.taxonomy-versions b { color: #17212e; }
</style>
