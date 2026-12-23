<script lang="ts" setup>
import type { PageFilters } from "./client/api"
import type { UnitFilterOptions, UnitTypeCode } from "./types"
import { useRoute, useRouter } from "vue-router"
import { getHostSession } from "@/auth/session"
import { clientMode, createKnowledgeUnit, getPageFilters, getUnitFilterOptions } from "./api"
import { getCategories, manualEntry, upload } from "./client/api"
import { errorText } from "./client/http"
import { confirmAction } from "./confirm"
import { unitFilterOptions } from "./constants"
import { getKnowledgeRole, getOwnRegion } from "./role"

defineOptions({ name: "KnowledgeBaseNew" })

const router = useRouter()
const route = useRoute()
const role = getKnowledgeRole()
const entry = ref(route.query.mode === "manual" ? "manual" : "")
const manualMode = computed(() => entry.value === "manual")
const type = ref<UnitTypeCode | "">(clientMode ? "" : unitFilterOptions.unitType.find(option => option.code === route.query.type || option.label === route.query.type)?.code as UnitTypeCode || "case")
const categoryCode = ref("")
const typeOptions = ref<UnitFilterOptions["unitType"]>([])
const values = ref<string[]>([])
const saving = ref(false)
const attachment = ref<File>()
const clientFields = reactive({ title: "", subject: "", relation: "", object: "", content: "", dimension: "", source: "", industry: "", category_branch: "", scope: "" })
const manualFile = ref<File>()
const manualAttachmentId = ref("")
const manualFileInput = ref<HTMLInputElement>()
const backendFilters = ref<PageFilters>({})
const session = getHostSession()
const contributor = typeof session?.userName === "string" ? session.userName.trim() : ""
const entryTime = ref(new Date())
const displayTime = computed(() => new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  dateStyle: "medium",
  timeStyle: "medium"
}).format(entryTime.value))
const categories = computed(() => backendFilters.value.classifications || [])
const manualCategories = computed(() => categories.value.filter(node => node.level === 1))
const selectedCategory = computed(() => manualCategories.value.find(item => item.code === categoryCode.value))
const manualBranchOptions = computed(() => categories.value.filter(node => node.level === 2 && node.path[0] === selectedCategory.value?.path[0]))

if (clientMode) {
  async function loadManualOptions() {
    const filters = await getPageFilters()
    backendFilters.value = filters
    if (!filters.classifications?.length) backendFilters.value = { ...filters, classifications: (await getCategories()).nodes }
    const requested = manualCategories.value.find(option => option.code === route.query.type || option.path[0] === route.query.type)
    categoryCode.value = (requested || manualCategories.value[0])?.code || ""
    clientFields.scope = filters.regions?.find(region => region === "全网") || filters.regions?.[0] || ""
  }
  loadManualOptions().catch(error => ElMessage.error(errorText(error)))
}
watch(categoryCode, () => {
  clientFields.category_branch = ""
})

// 不同知识类型复用一套录入表单；字段顺序也决定保存时的正文顺序。
const fields: Partial<Record<UnitTypeCode, { label: string, placeholder?: string, multiline?: boolean }[]>> = {
  fact: [
    { label: "时间", placeholder: "如 2026 年 11 月上旬" },
    { label: "地区与对象", placeholder: "如 泉州 · 工业" },
    { label: "指标与数值", placeholder: "如 工业用电同比 −2.5%" },
    { label: "结论（一句话）" },
    { label: "出处", placeholder: "报告、系统或调研" }
  ],
  method: [
    { label: "方法名称" },
    { label: "适用场景与时间尺度", placeholder: "如 月度运行分析 · 月" },
    { label: "步骤（每行一步）", multiline: true },
    { label: "所需数据" },
    { label: "注意事项", multiline: true }
  ],
  qa: [
    { label: "问题", placeholder: "领导原话" },
    { label: "标准回答", multiline: true },
    { label: "所用数据与技能" },
    { label: "出处", placeholder: "最终答复报告" }
  ],
  case: [
    { label: "标题" },
    { label: "现象", multiline: true },
    { label: "原因", multiline: true },
    { label: "证据", multiline: true },
    { label: "数据" },
    { label: "出处" }
  ],
  process: [
    { label: "流程名称" },
    { label: "适用范围", placeholder: "如 月度运行分析 · 省级" },
    { label: "前置条件", multiline: true },
    { label: "执行步骤（每行一步）", multiline: true },
    { label: "产出与出处", multiline: true }
  ]
}

const hints: Partial<Record<UnitTypeCode, string>> = {
  fact: "某时某地发生了什么。写清时间、地区、指标和数值，便于问答引用。",
  method: "一类问题怎么分析。写成步骤，按场景调用。",
  qa: "领导常问的问题和标准回答。入库后进入问题库和评测集。",
  case: "按“现象—原因—证据—数据”四段写，会商时作为相似案例推送。",
  process: "把可复用的业务流程拆成前置条件、执行步骤和产出，便于后续调用。",
  mechanism: "按“场景 → 因素 → 指标 → 作用关系”结构化录入。"
}

const currentFields = computed(() => type.value ? fields[type.value] || [] : [])
const backToUnits = () => router.push({ path: "/knowledge-base", query: { tab: "units" } })
const flowNote = role === "qz" || role === "cf"
  ? `保存后：地市确认 → 提交${getOwnRegion()?.provinceName || (role === "qz" ? "福建" : "蒙东")}省审核`
  : role === "hq" ? "保存后进入通用库" : `保存后入${getOwnRegion()?.provinceName || (role === "fj" ? "福建" : "蒙东")}省级库（本单位认可）`

if (!clientMode) {
  getUnitFilterOptions().then(({ data }) => {
    typeOptions.value = data.unitType.filter(option => option.code !== "all")
    const requested = data.unitType.find(option => option.code === route.query.type || option.label === route.query.type)
    if (requested) type.value = requested.code as UnitTypeCode
  }).catch(error => ElMessage.error(errorText(error)))
}

function selectType(value: UnitTypeCode) {
  // 切换类型时清空旧表单，避免把上一类型的字段保存进新类型。
  type.value = value
  values.value = []
  attachment.value = undefined
}

function pickAttachment(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (!/\.(xlsx|docx|pdf)$/i.test(file.name)) {
    ElMessage.warning("仅支持 .xlsx、.docx、.pdf")
    return
  }
  attachment.value = file
}

function pickManualFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ""
  if (!file || saving.value) return
  if (!/\.(docx|pdf|xlsx)$/i.test(file.name) || file.size > 15 * 1024 * 1024) {
    ElMessage.warning("请选择 15 MiB 以内的 DOCX、PDF 或 XLSX 文件")
    return
  }
  manualFile.value = file
  manualAttachmentId.value = ""
}

function openManualFilePicker() {
  manualFileInput.value?.click()
}

function showUnconfigured() {
  ElMessage.info("暂未配置其他菜单：因素图谱")
}

async function save() {
  if (saving.value) return
  if (clientMode) {
    const categoryName = selectedCategory.value?.path[0]
    if (!categoryName) {
      ElMessage.warning("请从后端分类字典选择知识类型")
      return
    }
    if (![clientFields.title, clientFields.content].every(value => value.trim())) {
      ElMessage.warning("请填写知识单元标题和内容")
      return
    }
    const file = manualFile.value
    const kinds = backendFilters.value.document_types || []
    const kind = kinds.find(item => item === "常规报告") || kinds[0]
    if (file && !manualAttachmentId.value && !kind) {
      ElMessage.warning("后端未返回可用的附件文档类型")
      return
    }
    saving.value = true
    try {
      if (!await confirmAction("保存手动录入", clientFields.title)) return
      if (file && !manualAttachmentId.value && kind) manualAttachmentId.value = (await upload(file, kind)).id
      const { scope, dimension, industry } = clientFields
      entryTime.value = new Date()
      const entryDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", dateStyle: "short" }).format(entryTime.value)
      const result = await manualEntry({
        type: categoryName,
        title: clientFields.title.trim(),
        content: clientFields.content.trim(),
        source: clientFields.source.trim() || undefined,
        category_branch: clientFields.category_branch || undefined,
        attachment_id: manualAttachmentId.value || undefined,
        manual_meta: { scope: scope || undefined, dimension: dimension || undefined, industry: industry || undefined, entry_date: entryDate }
      })
      if (result.id && (result.review_warning || result.candidate?.held)) {
        if (result.review_warning) ElMessage.warning(result.review_warning)
        await router.push({ path: "/knowledge-base", query: { tab: "documents", flow: "upload", documentId: result.id, from: "manual" } })
      } else {
        ElMessage.success("手动录入已保存")
        await router.push({ path: "/knowledge-base", query: { tab: result.next_view === "todos" ? "todos" : "units" } })
      }
    } catch (error) {
      ElMessage.error(errorText(error))
    } finally {
      saving.value = false
    }
    return
  }
  // 将动态字段整理为“字段名：内容”，提交后返回知识单元列表。
  if (!type.value || !typeOptions.value.some(option => option.code === type.value)) {
    ElMessage.warning("知识类型选项尚未加载")
    return
  }
  const title = type.value === "fact" ? (values.value[3] || values.value[2]) : values.value[0]
  if (!title?.trim()) {
    ElMessage.warning("请至少填写标题或结论")
    return
  }
  const content = currentFields.value.map((field, index) => values.value[index]?.trim() ? `${field.label}：${values.value[index].trim()}` : "").filter(Boolean).join("\n")
  const sourceIndex = currentFields.value.findIndex(field => field.label === "出处")
  const src = sourceIndex >= 0 ? values.value[sourceIndex] || "人工录入" : "人工录入"
  if (!await confirmAction("保存知识", title)) return
  saving.value = true
  try {
    await createKnowledgeUnit({ role, type: type.value, title, content, src, scope: "", attachmentName: type.value === "case" ? attachment.value?.name : undefined })
    ElMessage.success("知识已录入")
    await backToUnits()
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <!-- 先选择录入方式，再按知识类型展示字段和保存入口。 -->
  <div class="app-container knowledge-flow-page">
    <div class="flow-topbar">
      <div class="flow-breadcrumb">
        <el-button link @click="backToUnits">
          知识单元
        </el-button><span>/</span><span>{{ manualMode ? '手动录入' : '新增知识' }}</span>
      </div><el-button class="flow-back" @click="backToUnits">
        ← 返回知识列表
      </el-button>
    </div>
    <h2>{{ manualMode ? '手动录入' : '新增知识：选一种方式' }}</h2>
    <div v-if="!manualMode" class="entry-grid">
      <button class="entry-card" @click="router.push({ path: '/knowledge-base', query: { tab: 'documents', flow: 'upload', from: 'new' } })">
        <strong>上传文档 <el-tag size="small">推荐</el-tag></strong><span>主入口。月报、专题、智能问答记录、常态分析；按模板抽成知识单元，逐条确认</span>
      </button>
      <button class="entry-card" :class="{ selected: entry === 'manual' }" @click="entry = 'manual'">
        <strong>直接录入</strong><span>没有现成文档时用，比如基层刚跟踪到的情况、一条经验；按类目表单填</span>
      </button>
      <button class="entry-card" :disabled="clientMode" title="后端暂无成果同步接口" @click="router.push({ path: '/knowledge-base', query: { tab: 'documents', source: 'experience' } })">
        <strong>从经验成果库选</strong><span>已发布成果不重复上传，选中后按模板抽取</span>
      </button>
    </div>

    <template v-if="entry === 'manual'">
      <div v-if="!clientMode" class="type-options">
        <el-button v-for="item in typeOptions" :key="item.code" :type="type === item.code ? 'primary' : 'default'" @click="selectType(item.code as UnitTypeCode)">
          {{ item.label }}
        </el-button>
      </div>
      <section class="manual-card">
        <p v-if="!clientMode" class="flow-hint">
          {{ type ? hints[type] : '请先加载后端知识分类' }}
        </p>
        <el-button v-if="!clientMode && type === 'mechanism'" type="primary" @click="showUnconfigured">
          打开因素机理录入（场景 → 因素 → 指标）
        </el-button>
        <template v-else>
          <el-form v-if="clientMode" label-position="top">
            <div class="manual-category-row">
              <el-form-item label="一级分类">
                <el-select v-model="categoryCode" style="width: 100%">
                  <el-option v-for="item in manualCategories" :key="item.code" :label="item.path[0]" :value="item.code" />
                </el-select>
              </el-form-item>
              <el-form-item label="二级分类">
                <el-select v-model="clientFields.category_branch" style="width: 100%">
                  <el-option v-for="item in manualBranchOptions" :key="item.code" :label="item.path[1]" :value="item.code" />
                </el-select>
              </el-form-item>
            </div>
            <el-form-item label="知识单元标题">
              <el-input v-model="clientFields.title" maxlength="200" placeholder="请输入知识单元标题" />
            </el-form-item>
            <el-form-item label="知识单元内容">
              <el-input v-model="clientFields.content" type="textarea" :rows="7" maxlength="2800" placeholder="请输入知识单元内容" />
            </el-form-item>
            <section class="manual-meta-panel">
              <h3>标签选项</h3>
              <el-form-item label="出处">
                <div class="manual-source-row">
                  <el-input v-model="clientFields.source" maxlength="160" placeholder="未上传文件时，可在此填写文档来源信息" /><el-button class="manual-upload-button" :disabled="saving" @click="openManualFilePicker">
                    上传文件
                  </el-button><input ref="manualFileInput" type="file" accept=".docx,.pdf,.xlsx" hidden @change="pickManualFile">
                </div>
                <span v-if="manualFile" class="manual-file-name">已选择：{{ manualFile.name }}</span>
              </el-form-item>
              <div class="manual-meta-row">
                <el-form-item label="适用范围">
                  <el-select v-model="clientFields.scope" style="width: 100%">
                    <el-option v-for="item in backendFilters.regions || []" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
                <el-form-item label="分析维度">
                  <el-select v-model="clientFields.dimension" style="width: 100%">
                    <el-option v-for="item in backendFilters.dimensions || []" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
                <el-form-item label="行业">
                  <el-select v-model="clientFields.industry" filterable clearable style="width: 100%" placeholder="请选择行业">
                    <el-option v-for="item in backendFilters.industries || []" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </div>
              <div class="manual-meta-row manual-meta-row--short">
                <el-form-item label="贡献人">
                  <el-input :model-value="contributor" placeholder="暂未取得登录人" disabled />
                </el-form-item>
                <el-form-item label="入库时间">
                  <el-input :model-value="displayTime" disabled />
                </el-form-item>
              </div>
            </section>
          </el-form>
          <el-form v-else label-position="top">
            <el-form-item v-for="(field, index) in currentFields" :key="field.label" :label="field.label">
              <el-input v-model="values[index]" :type="field.multiline ? 'textarea' : 'text'" :rows="field.multiline ? 3 : undefined" :placeholder="field.placeholder" />
              <div v-if="type === 'case' && field.label === '数据'" class="attachment-picker">
                <label>↑ 上传<input type="file" accept=".xlsx,.docx,.pdf" @change="pickAttachment"></label><span>选填 · 补充上传材料，支持 .xlsx、.docx、.pdf</span><div v-if="attachment">
                  已选材料：{{ attachment.name }} <el-button link @click="attachment = undefined">
                    移除
                  </el-button>
                </div>
              </div>
            </el-form-item>
          </el-form>
          <div class="form-actions">
            <el-button @click="backToUnits">
              取消
            </el-button><el-button type="primary" :loading="saving" @click="save">
              保存
            </el-button><span v-if="!clientMode" class="flow-hint">{{ flowNote }}</span>
          </div>
        </template>
      </section>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.knowledge-flow-page {
  --kb-ink: #172b4d;
  --kb-muted: #5f718b;
  --kb-line: #dce4ef;
  --kb-color-primary: #2455c8;
  --kb-color-primary-light-9: #eef3ff;
  width: 100%;
  padding: 0 0 18px;
  color: var(--kb-ink);
}

.flow-topbar,
.flow-breadcrumb,
.type-options,
.tag-options,
.form-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.flow-topbar {
  justify-content: space-between;
  min-height: 36px;
}

.flow-breadcrumb,
.flow-hint {
  color: var(--kb-muted);
  font-size: 13px;
  line-height: 1.6;
}

.flow-breadcrumb :deep(.kb-button) {
  font-size: 13px;
}
.flow-back {
  border-color: #b8c9e9;
  color: #2455c8;
  background: #fff;
  font-weight: 600;
}
.flow-back:hover {
  background: #eef3ff;
}
h2 {
  margin: 12px 0 16px;
  font-size: 18px;
  line-height: 1.35;
}

.entry-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.entry-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 138px;
  padding: 22px 24px;
  text-align: left;
  color: var(--kb-ink);
  border: 1px solid var(--kb-line);
  border-radius: 14px;
  background: #fff;
  cursor: pointer;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.entry-card:hover,
.entry-card:focus-visible {
  border-color: #8eaae4;
  box-shadow: 0 5px 18px rgb(31 79 196 / 9%);
}
.entry-card.selected {
  border: 2px solid #2455c8;
  padding: 21px 23px;
}
.entry-card strong {
  font-size: 17px;
  line-height: 1.4;
}
.entry-card span {
  color: #425570;
  font-size: 14px;
  line-height: 1.65;
}
.entry-card :deep(.kb-tag) {
  --kb-tag-bg-color: #eef3ff;
  --kb-tag-border-color: #d2dff8;
  --kb-tag-text-color: #2455c8;
  margin-left: 4px;
  color: #2455c8;
}
.entry-grid + .flow-hint {
  margin: 16px 0 22px;
}

.type-options {
  margin: 0 0 18px;
}
.type-options :deep(.kb-button) {
  min-width: 88px;
  height: 38px;
  margin: 0;
  border-radius: 22px;
}
.manual-card {
  width: min(100%, 920px);
  padding: 20px;
  border: 1px solid var(--kb-line);
  border-radius: 14px;
  background: #fff;
}

.manual-card > .flow-hint {
  margin: 0 0 18px;
  color: #425570;
}
.manual-card :deep(.kb-form-item) {
  margin-bottom: 14px;
}
.manual-card :deep(.kb-form-item__label) {
  margin-bottom: 6px;
  color: var(--kb-ink);
  font-size: 14px;
  font-weight: 600;
}
.manual-card :deep(.kb-input__wrapper) {
  min-height: 35px;
}
.manual-card :deep(.kb-textarea__inner) {
  min-height: 160px;
}
.manual-category-row,
.manual-meta-row {
  display: grid;
  grid-template-columns: minmax(0, 200px) minmax(0, 220px);
  gap: 16px;
}
.manual-meta-panel {
  margin-top: 8px;
  padding: 16px;
  border: 1px solid var(--kb-line);
  border-radius: 12px;
}
.manual-meta-panel h3 {
  margin: 0 0 18px;
  font-size: 16px;
}
.manual-meta-row {
  grid-template-columns: minmax(0, 160px) minmax(0, 120px) minmax(0, 236px);
  gap: 16px;
}
.manual-meta-row--short {
  grid-template-columns: repeat(2, minmax(0, 180px));
}
.manual-source-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.manual-source-row :deep(.kb-input) {
  flex: 0 0 600px;
  width: 600px;
}
.manual-upload-button {
  flex: 0 0 auto;
}
.manual-file-name {
  display: block;
  margin-top: 6px;
  color: var(--kb-muted);
  font-size: 12px;
}
.attachment-picker {
  width: 100%;
  margin-top: 8px;
  color: var(--kb-muted);
  font-size: 12px;
}
.attachment-picker label {
  position: relative;
  display: inline-block;
  margin-right: 8px;
  padding: 5px 12px;
  border: 1px solid var(--kb-line);
  border-radius: 6px;
  color: #2455c8;
  cursor: pointer;
}
.attachment-picker label input {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  cursor: pointer;
}
.tag-options {
  margin: 6px 0 0;
  color: var(--kb-ink);
  font-size: 14px;
  font-weight: 600;
}
.tag-options :deep(.kb-button) {
  margin: 0;
  border-radius: 20px;
}
.form-actions {
  margin-top: 14px;
}
.form-actions :deep(.kb-button) {
  min-width: 76px;
  margin: 0;
}
.form-actions .flow-hint {
  margin-left: 2px;
}

@media (max-width: 900px) {
  .entry-grid {
    grid-template-columns: 1fr;
  }
  .entry-card {
    min-height: 0;
  }
  .manual-card {
    padding: 18px;
  }
  .manual-category-row,
  .manual-meta-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
