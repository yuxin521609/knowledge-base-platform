<script lang="ts" setup>
import type { Candidate, DocumentView, KnowledgeDocument, KnowledgeType, RoleCode, SampleFile } from "../types"
import { completeExtraction, getDocument, getDocuments, getSampleFiles, getTaxonomy, reviewCandidate, startExtraction, syncPublishedDocuments, uploadDocument } from "../api"
import { knowledgeTypes } from "../constants"

const props = defineProps<{ role: RoleCode }>()
const emit = defineEmits<{ changed: [] }>()
const isMock = import.meta.env.VITE_KB_MOCK !== "false"

const loading = ref(false)
const docs = ref<DocumentView[]>([])
const taxonomy = ref<Record<string, string[]>>({})
const sampleFiles = ref<SampleFile[]>([])
const filters = reactive({ lib: "all" as "all" | "pub" | "mine" | "other", type: "all", source: "all", keyword: "" })
const uploadVisible = ref(false)
const uploadForm = reactive({ name: "", size: "", type: "常规报告", scene: "月度运行分析", tags: ["月度运行分析"] as string[], sample: "" })
const selectedFile = ref<File>()
const reviewVisible = ref(false)
const reviewDoc = ref<KnowledgeDocument>()
const selectedTypes = ref<KnowledgeType[]>([])
const editingId = ref("")
const editText = ref("")

async function refresh() {
  loading.value = true
  try {
    docs.value = (await getDocuments({ role: props.role, ...filters })).data
  } catch (error) { ElMessage.error((error as Error).message) } finally { loading.value = false }
}

getTaxonomy().then(({ data }) => { taxonomy.value = data })
if (isMock) getSampleFiles().then(({ data }) => { sampleFiles.value = data })

function pickSample(key: string) {
  const sample = sampleFiles.value.find(item => item.k === key)
  if (!sample) return
  selectedFile.value = undefined
  Object.assign(uploadForm, { sample: key, name: sample.name, size: "1.2 MB", type: sample.type, scene: sample.scene, tags: [sample.scene] })
}

function pickFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  selectedFile.value = file
  uploadForm.sample = ""
  uploadForm.name = file.name
  uploadForm.size = `${(file.size / 1024 / 1024).toFixed(1)} MB`
}

async function submitUpload() {
  try {
    if (!isMock && !selectedFile.value) throw new Error("请选择要上传的文件")
    const doc = (await uploadDocument({ role: props.role, name: uploadForm.name, size: uploadForm.size, type: uploadForm.type, scene: uploadForm.scene, tags: uploadForm.tags }, selectedFile.value)).data
    uploadVisible.value = false
    ElMessage.success("文档已进入待抽取列表")
    await refresh()
    emit("changed")
    await openReview(doc.id)
  } catch (error) { ElMessage.error((error as Error).message) }
}

async function syncPublished() {
  try {
    const count = (await syncPublishedDocuments(props.role)).data
    ElMessage.success(count ? `已同步 ${count} 份新发布成果` : "当前没有待同步成果")
    await refresh()
    emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

async function openReview(id: string) {
  try {
    reviewDoc.value = (await getDocument(id, props.role)).data
    selectedTypes.value = []
    reviewVisible.value = true
  } catch (error) { ElMessage.error((error as Error).message) }
}

async function extract() {
  if (!reviewDoc.value) return
  try {
    reviewDoc.value = (await startExtraction(reviewDoc.value.id, props.role, selectedTypes.value.length ? selectedTypes.value : undefined)).data
    ElMessage.success("已生成候选知识，请逐条校核")
    await refresh()
  } catch (error) { ElMessage.error((error as Error).message) }
}

async function decide(candidate: Candidate, action: "confirm" | "discard", content?: string) {
  if (!reviewDoc.value) return
  let reason = ""
  if (action === "discard") {
    try { reason = (await ElMessageBox.prompt("请填写丢弃原因", "丢弃候选知识", { inputValidator: value => !!value.trim() || "丢弃原因不能为空" })).value } catch { return }
  }
  try {
    reviewDoc.value = (await reviewCandidate({ documentId: reviewDoc.value.id, candidateId: candidate.id, role: props.role, action, content, reason })).data
    editingId.value = ""
  } catch (error) { ElMessage.error((error as Error).message) }
}

async function confirmRemaining() {
  if (!reviewDoc.value) return
  for (const candidate of reviewDoc.value.candidates.filter(item => item.status === "pending")) await decide(candidate, "confirm")
}

async function finish() {
  if (!reviewDoc.value) return
  try {
    const count = (await completeExtraction(reviewDoc.value.id, props.role)).data
    reviewVisible.value = false
    ElMessage.success(`已入库 ${count} 条知识单元`)
    await refresh()
    emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

watch(filters, refresh, { deep: true, immediate: true })
</script>

<template>
  <div v-loading="loading">
    <div class="kb-toolbar">
      <span class="kb-toolbar-title">文档库</span>
      <span class="kb-muted">保存报告与问答原文；抽取结果进入知识单元</span>
      <el-button v-if="role === 'hq' || role === 'fj' || role === 'md'" @click="syncPublished">抽取新发布成果</el-button>
      <el-button type="primary" :disabled="role === 'ex'" @click="uploadVisible = true">＋ 上传文档</el-button>
    </div>

    <el-alert title="经验成果库已接入（演示）" description="已发布成果只同步目录与链接；知识库按模板抽取后逐条校核，不重复保存成果正本。" type="info" show-icon :closable="false" style="margin-bottom: 16px" />

    <div class="kb-filter">
      <el-select v-model="filters.lib" style="width: 130px"><el-option label="全部库房" value="all" /><el-option label="通用库" value="pub" /><el-option label="本省库" value="mine" /><el-option label="他省库" value="other" /></el-select>
      <el-select v-model="filters.type" style="width: 150px"><el-option label="全部文档类型" value="all" /><el-option v-for="item in taxonomy['文档类型'] || []" :key="item" :label="item" :value="item" /></el-select>
      <el-select v-model="filters.source" style="width: 160px"><el-option label="全部来源" value="all" /><el-option label="本库上传" value="本库上传" /><el-option label="经验成果库" value="经验成果库" /></el-select>
      <el-input v-model="filters.keyword" clearable placeholder="搜索文档名称" style="width: 220px" />
    </div>

    <el-table :data="docs" border empty-text="暂无文档">
      <el-table-column prop="name" label="文档" min-width="280" show-overflow-tooltip />
      <el-table-column prop="source" label="来源" width="110" />
      <el-table-column prop="type" label="类型" width="100" />
      <el-table-column prop="lib" label="库房" width="90" />
      <el-table-column prop="scene" label="场景" min-width="130" />
      <el-table-column prop="by" label="上传 / 来源" min-width="175" show-overflow-tooltip />
      <el-table-column prop="extractedCount" label="抽出知识" width="95" align="right" />
      <el-table-column label="状态" width="120"><template #default="scope"><el-tag :type="scope.row.locked ? 'warning' : scope.row.status === '已抽取' ? 'success' : 'info'">{{ scope.row.locked ? '内容需授权' : scope.row.status }}</el-tag></template></el-table-column>
      <el-table-column label="操作" width="132" fixed="right"><template #default="scope"><el-button v-if="scope.row.canExtract" link type="primary" @click="openReview(scope.row.id)">{{ scope.row.status === '待逐条校核' ? '继续校核' : scope.row.status === '待抽取' ? '按模板抽取' : '重新抽取' }}</el-button><span v-else class="kb-muted">目录可见</span></template></el-table-column>
    </el-table>

    <el-dialog v-model="uploadVisible" title="上传文档" width="min(620px, 95vw)">
      <el-form label-width="90px">
        <el-form-item label="选择文件"><input type="file" accept=".pdf,.doc,.docx,.xls,.xlsx" @change="pickFile"></el-form-item>
        <el-form-item v-if="sampleFiles.length" label="示例文件"><el-select v-model="uploadForm.sample" clearable placeholder="或选一份原型示例文件" @change="pickSample"><el-option v-for="file in sampleFiles" :key="file.k" :label="file.name" :value="file.k" /></el-select></el-form-item>
        <el-form-item label="文件名称"><el-input v-model="uploadForm.name" /></el-form-item>
        <el-form-item label="文档类型"><el-select v-model="uploadForm.type"><el-option v-for="item in taxonomy['文档类型'] || []" :key="item" :label="item" :value="item" /></el-select></el-form-item>
        <el-form-item label="业务场景"><el-select v-model="uploadForm.scene"><el-option v-for="item in taxonomy['场景'] || []" :key="item" :label="item" :value="item" /></el-select></el-form-item>
        <el-form-item label="标签"><el-select v-model="uploadForm.tags" multiple filterable allow-create default-first-option><el-option v-for="item in taxonomy['场景'] || []" :key="item" :label="item" :value="item" /></el-select></el-form-item>
      </el-form>
      <template #footer><el-button @click="uploadVisible = false">取消</el-button><el-button type="primary" @click="submitUpload">保存并准备抽取</el-button></template>
    </el-dialog>

    <el-dialog v-model="reviewVisible" :title="reviewDoc?.name || '文档抽取'" width="min(850px, 95vw)">
      <template v-if="reviewDoc">
        <p class="kb-muted">{{ reviewDoc.type }} · {{ reviewDoc.lib }}库 · {{ reviewDoc.scene }} · {{ reviewDoc.size }}</p>
        <div class="kb-actions">
          <el-select v-model="selectedTypes" multiple collapse-tags clearable placeholder="抽取模板（默认按文档类型）" style="width: 320px"><el-option v-for="item in knowledgeTypes" :key="item" :label="item" :value="item" /></el-select>
          <el-button type="primary" @click="extract">{{ reviewDoc.status === '已抽取' ? '重新抽取' : '按所选模板抽取' }}</el-button>
        </div>
        <el-divider />
        <template v-if="reviewDoc.candidates.length">
          <div class="kb-actions"><span class="kb-muted">已确认 {{ reviewDoc.candidates.filter(item => item.status === 'confirmed').length }} 条 · 待处理 {{ reviewDoc.candidates.filter(item => item.status === 'pending').length }} 条</span><el-button size="small" @click="confirmRemaining">其余全部确认</el-button></div>
          <div class="kb-list candidate-list">
            <div v-for="candidate in reviewDoc.candidates" :key="candidate.id" class="kb-card">
              <div class="kb-card-head"><el-tag>{{ candidate.type }}</el-tag><h3>{{ candidate.title }}</h3><el-tag :type="candidate.status === 'confirmed' ? 'success' : candidate.status === 'discarded' ? 'info' : 'warning'">{{ candidate.status === 'pending' ? '待处理' : candidate.status === 'confirmed' ? '已确认' : '已丢弃' }}</el-tag></div>
              <p class="kb-muted">{{ candidate.src }} · 抽取置信度 {{ candidate.conf }} {{ candidate.need }}</p>
              <el-input v-if="editingId === candidate.id" v-model="editText" type="textarea" :rows="4" />
              <p v-else class="kb-pre">{{ candidate.content }}</p>
              <div v-if="candidate.status === 'pending'" class="kb-actions">
                <template v-if="editingId === candidate.id"><el-button type="primary" size="small" @click="decide(candidate, 'confirm', editText)">保存并确认</el-button><el-button size="small" @click="editingId = ''">取消</el-button></template>
                <template v-else><el-button type="primary" size="small" @click="decide(candidate, 'confirm')">确认</el-button><el-button size="small" @click="editingId = candidate.id; editText = candidate.content">修改</el-button><el-button size="small" @click="decide(candidate, 'discard')">丢弃</el-button></template>
              </div>
            </div>
          </div>
        </template>
        <el-empty v-else description="选择抽取模板后生成候选知识" />
      </template>
      <template #footer><el-button @click="reviewVisible = false">关闭</el-button><el-button type="primary" :disabled="reviewDoc?.status !== '待逐条校核' || !reviewDoc?.candidates.some(item => item.status === 'confirmed')" @click="finish">完成入库</el-button></template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.candidate-list { margin-top: 16px; max-height: 55vh; overflow: auto; }
</style>
