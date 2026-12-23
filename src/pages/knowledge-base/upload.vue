<script lang="ts" setup>
import type { DocumentRecord, Library } from "./client/types"
import type { Candidate, KnowledgeDocument } from "./types"
import { useRoute, useRouter } from "vue-router"
import { clientMode, completeExtraction, getDocument, getPageFilters, mockDocuments, reviewCandidate, startExtraction, uploadDocument } from "./api"
import { documentView } from "./client/adapter"
import { extract, getDocument as getClientDocument, getLibrary, upload as uploadClient } from "./client/api"
import DocumentReview from "./client/DocumentReview.vue"
import { errorText } from "./client/http"
import { confirmAction } from "./confirm"
import { getKnowledgeRole } from "./role"

defineOptions({ name: "KnowledgeBaseUpload" })

const route = useRoute()
const router = useRouter()
const role = getKnowledgeRole()
const isMock = mockDocuments
// step：0 选择文档与模板，1 展示抽取进度，2 逐条校核候选知识。
const step = ref(0)
const doc = ref<KnowledgeDocument>()
const selectedFile = ref<File>()
const fileName = ref("")
const fileSize = ref("")
const type = ref(clientMode ? "" : "常规报告")
const scenes = ref<string[]>(clientMode ? [] : ["月度运行分析"])
const editingId = ref("")
const editText = ref("")
const busy = ref(false)
const progressIndex = ref(0)
const clientLibrary = ref<Library>()
const documentTypes = ref<string[]>([])
const existingDocumentId = typeof route.query.documentId === "string" ? route.query.documentId : ""
const fromDocument = !!existingDocumentId
const restartExtraction = route.query.mode === "reextract"
const directExtract = clientMode && fromDocument && (route.query.mode === "extract" || restartExtraction)
const fromNew = route.query.from === "new"
const fromTodo = route.query.from === "todos"
const fromManual = route.query.from === "manual"
const fromUnits = route.query.from === "units"
const backendDocument = ref<DocumentRecord>()
const extractionStages = ["上传文档", "解析原文并生成候选知识"]

if (clientMode) {
  if (!fromDocument) {
    getPageFilters().then(({ document_types: kinds = [] }) => {
      documentTypes.value = kinds
    }).catch(error => ElMessage.error(errorText(error)))
  } else if (directExtract) {
    getClientDocument(existingDocumentId).then((data) => {
      backendDocument.value = data
      doc.value = documentView(data)
      fileName.value = data.filename
    }).catch(error => ElMessage.error(errorText(error)))
  } else {
    step.value = 2
    getLibrary().then((library) => {
      clientLibrary.value = library
    }).catch(error => ElMessage.error(errorText(error)))
  }
}
const backLabel = fromNew ? "返回选择方式" : fromTodo ? "返回待办" : fromManual || fromUnits ? "返回知识列表" : "返回文档库"

function goBack() {
  return router.push({ path: "/knowledge-base", query: { tab: fromNew || fromManual || fromUnits ? "units" : fromTodo ? "todos" : "documents" } })
}

const confirmedCount = computed(() => doc.value?.candidates.filter(item => item.status === "confirmed").length || 0)
const pendingCount = computed(() => doc.value?.candidates.filter(item => item.status === "pending").length || 0)

if (!clientMode && typeof route.query.documentId === "string") {
  getDocument(route.query.documentId, role).then(({ data }) => {
    doc.value = data
    fileName.value = data.name
    fileSize.value = data.size
    type.value = data.type
    scenes.value = [data.scene]
    if (data.status === "待逐条校核") step.value = 2
  }).catch(error => ElMessage.error(errorText(error)))
}

function pickFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (busy.value) return
  if (clientMode) {
    backendDocument.value = undefined
    doc.value = undefined
  }
  selectedFile.value = file
  fileName.value = file.name
  fileSize.value = `${(file.size / 1024 / 1024).toFixed(1)} MB`
}

async function start() {
  // 首次进入先上传文档，再直接抽取文件；已有文档直接重新抽取。
  if (busy.value) return
  if (!fileName.value.trim()) {
    ElMessage.warning("请选择文件")
    return
  }
  if (!clientMode && !scenes.value.length) {
    ElMessage.warning("请至少选一个场景")
    return
  }
  if (!isMock && !doc.value && !selectedFile.value) {
    ElMessage.warning("请选择要上传的文件")
    return
  }
  if (clientMode && !fromDocument && !backendDocument.value && !documentTypes.value.includes(type.value)) {
    ElMessage.warning("请选择文档类型")
    return
  }
  busy.value = true
  try {
    if (!await confirmAction(restartExtraction ? "重新抽取" : fromDocument ? "直接抽取" : "上传并智能抽取", fileName.value)) return
    if (clientMode) {
      const library = clientLibrary.value ?? await getLibrary()
      clientLibrary.value = library
      const current = backendDocument.value
      const file = selectedFile.value
      if (!current && !file) return
      const provider = current?.restart_provider || current?.provider || library.extract_provider
      if (!provider || !["intranet", "deepseek", "ollama"].includes(provider)) {
        ElMessage.warning("后端未提供有效抽取服务配置")
        return
      }
      step.value = 1
      progressIndex.value = current ? 1 : 0
      const uploaded = file && !current ? await uploadClient(file, type.value) : current
      if (!uploaded) return
      backendDocument.value = uploaded
      progressIndex.value = 1
      const keepPublished = restartExtraction && (uploaded.state === "published" || !!uploaded.review_counts?.published || !!uploaded.receipts?.length)
      const extracted = restartExtraction ? await extract(uploaded.id, provider, true, keepPublished) : await extract(uploaded.id, provider)
      backendDocument.value = extracted
      doc.value = documentView(extracted)
      if (extracted.state !== "extracting") step.value = 2
      await router.replace({
        path: "/knowledge-base",
        query: { tab: "documents", flow: "upload", documentId: uploaded.id, ...(fromNew ? { from: "new" } : {}) }
      })
      return
    }
    step.value = 1
    progressIndex.value = doc.value ? 1 : 0
    if (!doc.value) {
      doc.value = (await uploadDocument({ role, name: fileName.value, size: fileSize.value, type: type.value, scene: scenes.value[0], tags: [...scenes.value] }, selectedFile.value)).data
    }
    progressIndex.value = 1
    const extracted = await startExtraction(doc.value.id, role)
    doc.value = extracted.data
    step.value = 2
  } catch (error) {
    step.value = 0
    ElMessage.error(errorText(error))
  } finally {
    busy.value = false
  }
}

async function decide(candidate: Candidate, action: "confirm" | "discard" | "undo", content?: string) {
  if (busy.value) return
  if (action === "confirm" && !(content ?? candidate.content).trim()) {
    ElMessage.warning("候选知识正文不能为空")
    return
  }
  const label = action === "confirm" ? content === undefined ? "确认候选知识" : "保存修改并确认" : action === "discard" ? "丢弃候选知识" : "撤销校核"
  busy.value = true
  try {
    if (!await confirmAction(label, candidate.title)) return
    await applyDecision(candidate, action, content)
  } finally {
    busy.value = false
  }
}

async function applyDecision(candidate: Candidate, action: "confirm" | "discard" | "undo", content?: string) {
  // 每条候选知识独立确认、丢弃或撤销，返回的文档覆盖当前校核状态。
  if (!doc.value) return false
  try {
    doc.value = (await reviewCandidate({ documentId: doc.value.id, candidateId: candidate.id, role, action, content, reason: action === "discard" ? "人工丢弃" : undefined })).data
    editingId.value = ""
    return true
  } catch (error) {
    ElMessage.error(errorText(error))
    return false
  }
}

async function confirmRemaining() {
  if (busy.value) return
  const pending = doc.value?.candidates.filter(item => item.status === "pending") || []
  if (!pending.length) return
  busy.value = true
  try {
    if (!await confirmAction("其余全部确认", `${doc.value?.name}的 ${pending.length} 条待处理知识`)) return
    for (const candidate of pending) {
      if (!await applyDecision(candidate, "confirm")) break
    }
  } finally {
    busy.value = false
  }
}

async function finish() {
  // 只有已确认的候选知识会生成知识单元并计入文档抽取数量。
  if (busy.value) return
  if (!doc.value || !confirmedCount.value) {
    ElMessage.warning("请至少确认一条知识")
    return
  }
  busy.value = true
  try {
    if (!await confirmAction("完成入库", `${doc.value.name}的 ${confirmedCount.value} 条已确认知识`)) return
    const count = (await completeExtraction(doc.value.id, role)).data
    ElMessage.success(`已入库 ${count} 条知识单元`)
    await router.push({ path: "/knowledge-base", query: { tab: fromDocument ? "documents" : "units" } })
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <!-- 文档上传、抽取进度、候选知识校核由 step 控制展示。 -->
  <div class="app-container knowledge-upload-page">
    <div class="flow-topbar">
      <div class="flow-breadcrumb">
        <el-button link @click="goBack">
          {{ fromNew ? '新增知识' : '文档库' }}
        </el-button><span>/</span><span>上传文档</span>
      </div><el-button class="flow-back" @click="goBack">
        ← {{ backLabel }}
      </el-button>
    </div>
    <h2>上传文档 → 智能抽取 → 校核入库</h2>
    <div class="step-list">
      <span v-for="(label, index) in [fromDocument ? '确认抽取模板' : '选择文件', '智能抽取', role === 'qz' || role === 'cf' ? '地市逐条确认' : '逐条校核入库']" :key="label" :class="{ active: step === index, done: step > index }">{{ index + 1 }} {{ label }}</span>
    </div>

    <section v-if="clientMode && ((step === 2 && (doc || route.query.documentId)) || (step === 1 && doc && route.query.documentId))" v-show="step === 2" class="flow-card">
      <DocumentReview :id="doc?.id || String(route.query.documentId)" :library="clientLibrary" :upload-flow="!fromTodo" :revision-candidate-id="fromUnits && typeof route.query.candidateId === 'string' ? route.query.candidateId : undefined" @finished="goBack" @loaded="state => { if (step === 1 && state !== 'extracting') step = 2 }" />
    </section>
    <section v-if="step === 0" class="flow-card">
      <div v-if="doc" class="document-summary">
        <strong>{{ doc.name }}</strong>
        <p class="flow-hint">
          来源：{{ doc.source }}<template v-if="doc.by">
            （{{ doc.by }}）
          </template> · 库房 {{ doc.lib }} · 场景 {{ doc.scene }}
        </p>
      </div>
      <div v-else class="file-picker">
        <label class="file-plus" title="选择文件">＋<input type="file" accept=".pdf,.docx,.xlsx" @change="pickFile"></label>
        <strong>选择文件（Word、PDF、Excel，或智能问答记录）</strong>
        <label class="file-input">从本地选择文件<input type="file" accept=".pdf,.docx,.xlsx" @change="pickFile"></label>
        <span v-if="selectedFile" class="selected-file">已选择：{{ fileName }}</span>
      </div>
      <div v-if="clientMode && !fromDocument" class="form-section">
        <label>文档类型 <el-select v-model="type" placeholder="请选择文档类型">
          <el-option v-for="kind in documentTypes" :key="kind" :label="kind" :value="kind" />
        </el-select></label>
      </div>
      <el-button type="primary" :loading="busy" @click="start">
        {{ fromDocument ? '直接抽取' : '上传并智能抽取' }}
      </el-button>
    </section>

    <section v-else-if="step === 1" class="flow-card extract-card">
      <strong>{{ fileName }}</strong>
      <p class="flow-hint">
        {{ progressIndex === 0 ? '正在上传文档…' : '正在解析原文并生成待校核候选知识…' }}
      </p>
      <div v-for="(stage, index) in extractionStages" :key="stage" class="extract-progress">
        <span class="extract-dot" :class="{ done: index < progressIndex, active: index === progressIndex }" />
        <span>{{ stage }}{{ index < progressIndex ? ' ✓' : index === progressIndex ? ' …' : '' }}</span>
      </div>
    </section>

    <section v-else-if="!clientMode && doc" v-loading="busy" class="flow-card review-card">
      <div class="review-header">
        <strong>抽取结果：{{ doc.name }}</strong><span class="flow-hint">逐条确认、修改或丢弃，确认后为“本单位认可”级</span>
      </div>
      <p v-if="doc.extractionMode !== 'ai'" class="flow-hint">
        当前为演示候选，由预设模板生成，请核对原文后再确认。
      </p>
      <div class="candidate-list">
        <article v-for="candidate in doc.candidates" :key="candidate.id" class="candidate-card">
          <span class="candidate-type" :data-type="candidate.type">{{ candidate.type }}</span>
          <div class="candidate-body">
            <div class="candidate-head">
              <strong>{{ candidate.title }}</strong><el-tag v-if="candidate.status !== 'pending'" :type="candidate.status === 'confirmed' ? 'success' : 'info'">
                {{ candidate.status === 'confirmed' ? '已确认' : '已丢弃' }}
              </el-tag>
            </div>
            <el-input v-if="editingId === candidate.id" v-model="editText" type="textarea" :rows="4" />
            <p v-else class="candidate-content">
              {{ candidate.content }}
            </p>
            <p class="flow-hint">
              出处：{{ candidate.src }} · 抽取置信度 {{ candidate.conf }}<strong v-if="candidate.need" class="candidate-need"> · {{ candidate.need }}</strong>
            </p>
          </div>
          <div v-if="candidate.status === 'pending'" class="choice-list candidate-actions">
            <template v-if="editingId === candidate.id">
              <el-button type="primary" @click="decide(candidate, 'confirm', editText)">
                保存并确认
              </el-button><el-button @click="editingId = ''">
                取消
              </el-button>
            </template>
            <template v-else>
              <el-button @click="decide(candidate, 'discard')">
                丢弃
              </el-button><el-button @click="editingId = candidate.id; editText = candidate.content">
                修改
              </el-button><el-button type="primary" @click="decide(candidate, 'confirm')">
                确认
              </el-button>
            </template>
          </div>
          <div v-else class="choice-list candidate-actions">
            <el-button size="small" @click="decide(candidate, 'undo')">
              撤销
            </el-button>
          </div>
        </article>
      </div>
      <div class="choice-list review-actions">
        <el-button :disabled="!pendingCount" @click="confirmRemaining">
          其余全部确认
        </el-button><el-button type="primary" :disabled="!confirmedCount" @click="finish">
          完成入库
        </el-button><span class="flow-hint">已确认 {{ confirmedCount }} 条 · 待处理 {{ pendingCount }} 条</span>
      </div>
    </section>
  </div>
</template>

<style lang="scss" scoped>
.knowledge-upload-page {
  --kb-ink: #172b4d;
  --kb-muted: #5f718b;
  --kb-line: #dce4ef;
  --kb-color-primary: #2455c8;
  --kb-color-primary-light-9: #eef3ff;
  width: 100%;
  color: var(--kb-ink);
}

.flow-topbar,
.flow-breadcrumb,
.choice-list,
.candidate-head {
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
  margin: 18px 0 22px;
  font-size: 23px;
  line-height: 1.35;
}

.step-list {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 22px;
}
.step-list span {
  padding: 9px 16px;
  border: 1px solid var(--kb-line);
  border-radius: 22px;
  background: #fff;
  color: #425570;
  font-size: 13px;
  font-weight: 500;
}
.step-list .active {
  background: #2455c8;
  color: #fff;
  border-color: #2455c8;
}
.step-list .done {
  color: #227044;
  background: #ecf8f0;
  border-color: #cae8d4;
}

.flow-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 20px;
  width: min(100%, 1280px);
  padding: 26px 30px;
  border: 1px solid var(--kb-line);
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 3px 14px rgb(23 43 77 / 4%);
}

.flow-card > strong {
  font-size: 16px;
}
.flow-card > .flow-hint {
  margin: -12px 0 0;
}
.document-summary {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  padding: 16px;
  border: 1px solid #aac0ff;
  border-radius: 12px;
  background: #f8fbff;
  overflow-wrap: anywhere;
}
.document-summary > strong {
  font-size: 16px;
  line-height: 1.6;
}
.document-summary > .flow-hint {
  margin: 0;
}
.extract-card {
  width: min(100%, 860px);
  gap: 10px;
}
.extract-card > .flow-hint {
  margin: 0 0 4px;
}
.extract-progress {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}
.extract-dot {
  flex: 0 0 10px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #cbd2dc;
}
.extract-dot.done {
  background: #1b6b36;
}
.extract-dot.active {
  background: #1f4fc4;
}
.file-picker {
  width: 100%;
  padding: 30px 24px;
  border: 2px dashed #aac0ed;
  border-radius: 12px;
  background: #f8fbff;
  text-align: center;
}
.file-plus {
  position: relative;
  display: block;
  width: 44px;
  height: 44px;
  margin: 0 auto 10px;
  border: 1px solid #a9bce6;
  border-radius: 10px;
  background: #eef3ff;
  color: #1f4fc4;
  font-size: 30px;
  line-height: 42px;
  cursor: pointer;
}
.file-plus input {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  cursor: pointer;
}
.file-picker > strong {
  display: block;
  font-size: 16px;
}
.file-picker .choice-list {
  justify-content: center;
}
.file-picker .flow-hint {
  margin: 16px 0 10px;
}
.file-input {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 38px;
  margin-top: 14px;
  padding: 0 16px;
  border: 1px solid #9db8eb;
  border-radius: 8px;
  background: #fff;
  color: #2455c8;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.file-input:hover {
  background: #eef3ff;
}
.file-input input {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  cursor: pointer;
}
.selected-file {
  display: block;
  margin-top: 8px;
  color: #2455c8;
  font-size: 13px;
}

.form-section {
  display: flex;
  flex-direction: column;
  gap: 9px;
  width: 100%;
}
.form-section > strong {
  font-size: 15px;
}
.form-section > .flow-hint {
  margin-top: -5px;
}
.choice-list :deep(.kb-button) {
  margin: 0;
}
.form-section .choice-list :deep(.kb-button.is-round),
.file-picker .choice-list :deep(.kb-button.is-round) {
  min-height: 36px;
  padding: 7px 15px;
  border-radius: 20px;
}
.library-note {
  width: 100%;
  padding: 13px 16px;
  border-radius: 8px;
  background: #f3f6fb;
  color: #425570;
  font-size: 14px;
}
.library-note strong {
  color: var(--kb-ink);
}
.flow-card > :deep(.kb-button--primary) {
  min-height: 40px;
  padding: 0 20px;
}

.review-card {
  width: 100%;
  padding: 18px;
  gap: 10px;
  box-shadow: none;
}
.review-header {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px 10px;
  width: 100%;
  overflow-wrap: anywhere;
}
.review-header > strong {
  font-size: 16px;
  line-height: 1.6;
}
.review-card > .flow-hint {
  margin: 0;
}
.candidate-list {
  display: grid;
  gap: 10px;
  width: 100%;
}
.candidate-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--kb-line);
  border-radius: 10px;
  background: #fff;
}
.candidate-type {
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
}
.candidate-type[data-type="事实结论"] {
  background: #e8eef9;
  color: #163b94;
}
.candidate-type[data-type="因素机理"] {
  background: #fff1e6;
  color: #9a3412;
}
.candidate-type[data-type="分析方法"] {
  background: #eaf5f1;
  color: #0f5c44;
}
.candidate-type[data-type="问答对"] {
  background: #f3eefb;
  color: #5b2e9c;
}
.candidate-type[data-type="研判案例"] {
  background: #fdecec;
  color: #a11b1b;
}
.candidate-card :deep(.kb-tag--success) {
  --kb-tag-bg-color: #ecf8f0;
  --kb-tag-border-color: #c9e9d2;
  --kb-tag-text-color: #237044;
}
.candidate-card :deep(.kb-tag--info) {
  --kb-tag-bg-color: #f1f4f8;
  --kb-tag-border-color: #dce3ec;
  --kb-tag-text-color: #53627a;
}
.candidate-body {
  min-width: 0;
  overflow-wrap: anywhere;
}
.candidate-head strong {
  font-size: 14px;
  line-height: 1.6;
}
.candidate-content {
  margin: 4px 0;
  white-space: pre-line;
  font-size: 14px;
  line-height: 1.5;
}
.candidate-body > .flow-hint {
  margin: 4px 0 0;
  font-size: 12px;
}
.candidate-need {
  color: #9a3412;
}
.candidate-actions {
  justify-content: flex-end;
  gap: 6px;
}
.candidate-actions :deep(.kb-button) {
  min-height: 30px;
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 400;
}
.review-actions {
  justify-content: flex-start;
  width: 100%;
}
.review-actions :deep(.kb-button) {
  min-height: 36px;
  padding: 0 14px;
  border-radius: 8px;
  font-weight: 400;
}

@media (max-width: 900px) {
  .flow-card {
    padding: 20px 18px;
  }
  .file-picker {
    padding: 22px 16px;
  }
}

@media (max-width: 700px) {
  .candidate-card {
    grid-template-columns: auto minmax(0, 1fr);
  }
  .candidate-actions {
    grid-column: 2;
    justify-content: flex-start;
  }
}
</style>
