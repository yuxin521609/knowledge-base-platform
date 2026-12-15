<script setup lang="ts">
import type { Candidate, DocumentRecord } from "./types"
import { confirmAction } from "../confirm"
import { getDocument, publishDocument, reviewCandidate } from "./api"
import { hostIdentity } from "./display"
import { ClientApiError, errorText } from "./http"
import { candidateReviewOptions, canPublishDocument, canReviewCandidate } from "./review"

const props = defineProps<{ document: DocumentRecord, candidate: Candidate }>()
const emit = defineEmits<{ refreshed: [document: DocumentRecord], changed: [] }>()
const busy = ref(false)
const issue = ref("")
const visible = ref(false)
const snapshot = ref<DocumentRecord>()
const selected = ref<Candidate>()
const decision = ref("")
const category = ref<string | null>(null)
const note = ref("")
const unknownRole = hostIdentity().unknownRole
const options = computed(() => snapshot.value && selected.value ? candidateReviewOptions(snapshot.value, selected.value) : [])
const reviewable = computed(() => !unknownRole && canReviewCandidate(props.document, props.candidate))
const publishable = computed(() => !unknownRole && props.candidate.stage === "ready" && !props.candidate.published && !props.candidate.held && canPublishDocument(props.document))

async function refresh() {
  const doc = await getDocument(props.document.id)
  emit("refreshed", doc)
  return doc
}
async function open() {
  if (busy.value || !reviewable.value) return
  busy.value = true
  issue.value = ""
  try {
    const doc = await refresh()
    const item = doc.candidates?.find(candidate => candidate.id === props.candidate.id)
    if (!item || !canReviewCandidate(doc, item)) throw new ClientApiError("当前条目已不可审核，列表状态已刷新")
    snapshot.value = doc
    selected.value = item
    decision.value = candidateReviewOptions(doc, item)[0].value
    category.value = item.effective_category?.code || item.category_id || null
    note.value = ""
    visible.value = true
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    busy.value = false
  }
}
async function submit() {
  if (busy.value || !selected.value || !snapshot.value) return
  if ((["rejected", "expert"].includes(decision.value) || selected.value.category_only) && !note.value.trim()) {
    ElMessage.warning("请填写处理意见")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    const doc = await refresh()
    const item = doc.candidates?.find(candidate => candidate.id === selected.value!.id)
    if (!item || item.version !== selected.value.version) throw new ClientApiError("候选版本已变化，请关闭后重新审核", 409)
    if (item.stage !== selected.value.stage || !canReviewCandidate(doc, item)) throw new ClientApiError("当前权限或阶段已变化，请关闭后重新审核", 409)
    const option = candidateReviewOptions(doc, item).find(option => option.value === decision.value)
    if (!option || (category.value && !doc.review_categories?.some(node => node.code === category.value))) throw new ClientApiError("处理方式或分类已变化，请关闭后重新审核", 409)
    if (item.category_only && !note.value.trim()) throw new ClientApiError("请填写处理意见")
    if (!await confirmAction(option.label, `${item.subject} · ${item.relation}`)) return
    await reviewCandidate(doc.id, { candidate: item.id, version: item.version, decision: decision.value, category_id: category.value || null, ...(note.value.trim() ? { note: note.value.trim() } : {}) })
    visible.value = false
    emit("changed")
    await refresh()
    ElMessage.success("审核已提交，列表状态已刷新；通过后仍需发布")
  } catch (error) {
    issue.value = errorText(error)
    try {
      await refresh()
    } catch { /* 不自动重试写操作 */ }
  } finally {
    busy.value = false
  }
}
async function publish() {
  if (busy.value || !publishable.value) return
  busy.value = true
  issue.value = ""
  try {
    const doc = await refresh()
    const item = doc.candidates?.find(candidate => candidate.id === props.candidate.id)
    if (!item || item.stage !== "ready" || item.published || item.held || !canPublishDocument(doc)) throw new ClientApiError("当前没有可发布条目或权限已变化，请刷新核对", 409)
    const count = doc.candidates?.filter(item => !item.published && item.stage === "ready" && !item.held).length || 0
    if (!await confirmAction("发布本材料全部已通过条目及获批更正", `${doc.filename}；当前待发布 ${count} 条`)) return
    await publishDocument(doc.id)
    emit("changed")
    await refresh()
    ElMessage.success("发布请求已返回，已刷新列表；发布结果请以材料回执为准")
  } catch (error) {
    issue.value = errorText(error)
    try {
      await refresh()
    } catch { /* 不自动重试写操作 */ }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <span class="candidate-review-actions">
    <el-button v-if="reviewable" type="primary" class="kb-list-action" :loading="busy" @click="open">审核</el-button>
    <el-button v-if="publishable" type="primary" class="kb-list-action" :loading="busy" @click="publish">发布本材料已通过条目</el-button>
    <span v-if="!reviewable && !publishable" class="candidate-review-hint">{{ candidate.held ? '请在文档详情核实疑点后审核' : candidate.stage === 'ready' ? '等待有权限人员发布' : '当前身份无可执行审核操作' }}</span>
    <span v-if="issue && !visible" role="alert" class="candidate-review-error">{{ issue }}</span>
    <el-dialog v-model="visible" class="knowledge-review-dialog" title="审核候选知识" width="min(650px, 94vw)" append-to-body :close-on-click-modal="false" :before-close="done => { if (!busy) done() }">
      <el-alert v-if="issue" :title="issue" type="error" :closable="false" />
      <p v-if="selected">{{ selected.subject }} · {{ selected.relation }} · {{ selected.object }}</p>
      <div v-for="(evidence, index) in selected?.evidence || []" :key="index" class="candidate-review-evidence">
        <p>{{ evidence.quote }}</p><small>{{ evidence.section_path?.join(' / ') }}{{ evidence.page_number ? ` · 第${evidence.page_number}页` : '' }}</small>
      </div>
      <el-form label-position="top">
        <el-form-item label="处理方式"><el-select v-model="decision" :disabled="busy"><el-option v-for="option in options" :key="option.value" :value="option.value" :label="option.label" /></el-select></el-form-item>
        <el-form-item label="本批次分类"><el-select v-model="category" clearable :disabled="busy"><el-option v-for="node in snapshot?.review_categories || []" :key="node.code" :value="node.code" :label="node.path.join(' / ')" /></el-select></el-form-item>
        <el-form-item label="处理意见"><el-input v-model="note" type="textarea" :rows="3" maxlength="300" :disabled="busy" /></el-form-item>
      </el-form>
      <p>退回、转专家或分类疑点确认时须填写意见；审核通过后仍需发布。</p>
      <template #footer><el-button :disabled="busy" @click="visible = false">取消</el-button><el-button type="primary" :loading="busy" @click="submit">提交审核</el-button></template>
    </el-dialog>
  </span>
</template>

<style scoped>
.candidate-review-actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.candidate-review-hint {
  font-size: 12px;
  color: #687b94;
}
.candidate-review-error {
  color: #b25220;
  font-size: 12px;
}
.candidate-review-evidence {
  margin-bottom: 12px;
  padding: 10px 12px;
  background: #f5f8fc;
  white-space: pre-wrap;
}
</style>
