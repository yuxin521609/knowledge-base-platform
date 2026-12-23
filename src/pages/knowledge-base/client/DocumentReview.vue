<script setup lang="ts">
import type { Candidate, DocumentRecord, Library, Revision } from "./types"
import { confirmAction } from "../confirm"
import { batchReviewCandidates, extract, getDocument, originalPath, previewDocument, publishDocument, reviewCandidate, reviewCorrection, reviseCandidate } from "./api"
import { dateTime, documentStates, fileSize, hostIdentity, kinds, knownCandidate, knownDocument, libraryName, stages } from "./display"
import { ClientApiError, errorText, saveDownload } from "./http"
import { candidateReviewOptions, candidateRevision } from "./review"

const props = defineProps<{
  id: string
  library?: Library
  uploadFlow?: boolean
}>()
const emit = defineEmits<{ loaded: [state: string], finished: [] }>()
const doc = ref<DocumentRecord>()
const busy = ref(false)
const issue = ref("")
const preview = ref<{
  text: string
  truncated: boolean
}>()
const reviewing = ref<Candidate>()
const decision = ref("approved")
const category = ref<string | null>(null)
const note = ref("")
const revising = ref<Candidate>()
const revision = ref<Revision>()
const inlineCandidate = ref<Candidate>()
const inlineContent = ref("")
const identity = hostIdentity()
const known = computed(() => !identity.unknownRole && !!doc.value && knownDocument(doc.value))
const progress = computed(() => doc.value?.restart_id ? doc.value.restart_progress : doc.value)
const restartStalled = computed(() => !!doc.value?.restart_id && !!doc.value.restart_progress?.failed_chunks?.length)
const running = computed(() => doc.value && (["extracting", "publishing"].includes(doc.value.state) || (!!doc.value.restart_id && !restartStalled.value)))
const canPublish = computed(() => known.value && !!doc.value && ["review", "published"].includes(doc.value.state) && !running.value && !doc.value.restart_id && doc.value.actions?.publish === true && !!doc.value.candidates?.some(item => knownCandidate(item) && ((item.stage === "ready" && !item.published && !item.held) || item.correction?.status === "approved")))
let timer: ReturnType<typeof setTimeout> | undefined
let alive = true
let loadSequence = 0
async function refresh() {
  const sequence = ++loadSequence
  const result = await getDocument(props.id)
  if (alive && sequence === loadSequence) {
    doc.value = result
    emit("loaded", result.state)
  }
}
async function poll() {
  if (!alive)
    return
  if (!busy.value) {
    try {
      await refresh()
    } catch (error) {
      issue.value = errorText(error)
    }
  }
  if (alive && running.value)
    timer = setTimeout(poll, 5000)
}
function schedule() {
  if (timer)
    clearTimeout(timer)
  if (running.value && alive)
    timer = setTimeout(poll, 5000)
}
async function load() {
  busy.value = true
  issue.value = ""
  try {
    await refresh()
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    busy.value = false
    schedule()
  }
}
async function readPreview() {
  if (busy.value)
    return
  busy.value = true
  try {
    preview.value = await previewDocument(props.id)
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    busy.value = false
  }
}
async function download() {
  if (busy.value || !doc.value)
    return
  busy.value = true
  try {
    await saveDownload(originalPath(props.id), doc.value.filename)
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    busy.value = false
  }
}
async function start(restart = false) {
  if (busy.value || !doc.value || !known.value || !doc.value.actions?.extract)
    return
  const provider = doc.value.restart_provider || ((doc.value.state === "partial" || doc.value.state === "failed") ? doc.value.provider : props.library?.extract_provider)
  if (!provider || !["intranet", "deepseek", "ollama"].includes(provider)) {
    ElMessage.warning("后端未提供有效抽取服务配置，请刷新连接")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    if (!await confirmAction(restart ? "从头重抽并清空审核记录" : "抽取 / 续跑", doc.value.filename))
      return
    await extract(props.id, provider, restart)
    await refresh()
    ElMessage.success("抽取请求已返回，请查看进度和候选状态")
  } catch (error) {
    issue.value = errorText(error)
    try {
      await refresh()
    } catch { /* 不重试写入 */ }
  } finally {
    busy.value = false
    schedule()
  }
}
async function publish() {
  if (busy.value || !doc.value || !canPublish.value)
    return
  busy.value = true
  issue.value = ""
  try {
    await refresh()
    if (!canPublish.value) {
      ElMessage.warning("当前没有可发布条目，详情已刷新")
      return
    }
    if (!await confirmAction("发布本批已通过条目及获批更正", doc.value.filename))
      return
    await publishDocument(props.id)
    await refresh()
    ElMessage.success("发布请求已返回，请核对发布回执")
  } catch (error) {
    issue.value = errorText(error)
    try {
      await refresh()
    } catch { /* 不重试写入 */ }
  } finally {
    busy.value = false
    schedule()
  }
}
async function finishUpload() {
  if (canPublish.value) {
    await publish()
  } else if (doc.value?.can_finish) {
    emit("finished")
  }
}
function decisions(item: Candidate) {
  if (!doc.value) return []
  const options = candidateReviewOptions(doc.value, item)
  const actions = uploadFlowActions(item)
  if (!actions) return options
  const labels: Record<string, string> = { confirm: "确认", recognize: "认可", approve_publish: "通过入库", discard: "丢弃", restore: "撤销丢弃" }
  return actions.filter(action => labels[action] || options.some(option => option.value === action))
    .map(value => ({ value, label: item.action_labels?.[value] || labels[value] || options.find(option => option.value === value)!.label }))
}
function mayRevise(item: Candidate) {
  return uploadFlowActions(item)?.includes("revise") ?? !!(item.actions?.manage || item.actions?.review)
}
function uploadFlowActions(item: Candidate) {
  return props.uploadFlow ? item.available_actions : undefined
}
function mayReview(item: Candidate) {
  const actions = uploadFlowActions(item)
  return actions ? decisions(item).length > 0 : item.actions?.review === true
}
async function confirmAll() {
  const items = doc.value?.bulk_items
  if (busy.value || running.value || !items?.length) return
  busy.value = true
  issue.value = ""
  try {
    if (!await confirmAction("全部确认", `${items.length} 条待确认知识`)) return
    let failures = 0
    for (let offset = 0; offset < items.length; offset += 100) {
      const result = await batchReviewCandidates(props.id, items.slice(offset, offset + 100))
      failures += result.failure_count
    }
    if (failures) ElMessage.warning(`${failures} 条确认失败，请核对最新校核结果`)
    else ElMessage.success("已确认")
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    try {
      await refresh()
    } catch (error) {
      issue.value ||= errorText(error)
    }
    busy.value = false
  }
}
function confirmationOptions(item: Candidate) {
  return decisions(item).filter(option => !["discard", "restore"].includes(option.value))
}
function openReview(item: Candidate, choice?: string) {
  const value = choice ?? (props.uploadFlow ? confirmationOptions(item) : decisions(item))[0]?.value
  if (!value) return
  reviewing.value = item
  decision.value = value
  category.value = item.effective_category?.code || item.category_id || null
  note.value = ""
}
async function freshCandidate(item: Candidate) {
  await refresh()
  const latest = doc.value?.candidates?.find(candidate => candidate.id === item.id)
  if (!latest || latest.version !== item.version)
    throw new ClientApiError("候选版本已变化，详情已刷新。请关闭表单，核对最新内容后重新操作", 409, "CONFLICT")
  return latest
}
async function submitReview() {
  const item = reviewing.value
  if (busy.value || !item || !doc.value)
    return
  if ((["rejected", "expert"].includes(decision.value) || item.category_only) && !note.value.trim()) {
    ElMessage.warning("请填写处理意见")
    return
  }
  if (category.value && !doc.value.review_categories?.some(entry => entry.code === category.value)) {
    ElMessage.warning("请选择本批次允许的分类")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    const latest = await freshCandidate(item)
    if (!knownCandidate(latest) || !mayReview(latest) || !decisions(latest).some(option => option.value === decision.value) || latest.published || (latest.held && !latest.category_only)) {
      ElMessage.warning("当前候选状态不可审核，请先处理疑点")
      return
    }
    if (!await confirmAction(decisions(item).find(option => option.value === decision.value)?.label || "审核", `${item.subject} · ${item.relation}`))
      return
    await reviewCandidate(props.id, { candidate: latest.id, version: latest.version, decision: decision.value, category_id: category.value || null, ...(note.value.trim() ? { note: note.value.trim() } : {}) })
    reviewing.value = undefined
    await refresh()
    ElMessage.success("审核已提交，详情已刷新")
  } catch (error) {
    issue.value = errorText(error)
    try {
      await refresh()
    } catch { /* 保留审核错误 */ }
  } finally {
    busy.value = false
  }
}
function openRevision(item: Candidate) {
  revising.value = item
  revision.value = candidateRevision(item)
}
function beginCandidateEdit(item: Candidate) {
  if (!props.uploadFlow) {
    openRevision(item)
    return
  }
  inlineCandidate.value = item
  inlineContent.value = item.object
}

function inlineDecision(item: Candidate) {
  return doc.value?.bulk_items?.find(row => row.candidate === item.id && row.version === item.version)?.decision
    || item.available_actions?.find(action => ["confirm", "recognize", "approve_publish"].includes(action))
}

async function saveCandidateContent() {
  const item = inlineCandidate.value
  const content = inlineContent.value.trim()
  if (!item || busy.value) return
  if (!content) {
    ElMessage.warning("请输入修改后的知识内容")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    const latest = await freshCandidate(item)
    if (!mayRevise(latest) || latest.decision?.discarded) throw new Error("当前候选状态不允许修改")
    const body = candidateRevision(latest, content, "修改知识内容")
    const decision = latest.published ? undefined : inlineDecision(latest)
    if (!await confirmAction(decision ? "保存并确认" : "保存修改", item.subject)) return
    if (decision) {
      const { candidate, version, ...revision } = body
      const result = await batchReviewCandidates(props.id, [{ candidate, version, decision, revision }])
      inlineCandidate.value = undefined
      await refresh()
      if (result.failure_count) {
        ElMessage.warning("确认未完成，请核对刷新后的候选状态")
        return
      }
    } else {
      await reviseCandidate(props.id, body)
      inlineCandidate.value = undefined
      await refresh()
    }
    ElMessage.success(decision ? "已保存并确认" : latest.published ? "已提交更正审核" : "已保存修改，请继续校核")
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    busy.value = false
  }
}

async function discardOrRestore(item: Candidate) {
  if (busy.value) return
  busy.value = true
  issue.value = ""
  try {
    const latest = await freshCandidate(item)
    const decision = item.decision?.discarded ? "restore" : "discard"
    if (!decisions(latest).some(option => option.value === decision)) throw new Error("当前候选状态已变化，请核对最新结果")
    await reviewCandidate(props.id, { candidate: latest.id, version: latest.version, decision })
    await refresh()
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    busy.value = false
  }
}

async function submitRevision() {
  const item = revising.value
  if (busy.value || !item || !revision.value)
    return
  const body = revision.value
  if (![body.subject, body.relation, body.object, body.note, ...body.quotes].every(value => !!value.trim())) {
    ElMessage.warning("主体、关系、客体、意见及每条原文引文均必填")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    const latest = await freshCandidate(item)
    if (!knownCandidate(latest) || latest.decision?.discarded || !mayRevise(latest)) {
      ElMessage.warning("当前候选状态不允许修订")
      return
    }
    if (!await confirmAction(item.published ? "申请已发布知识更正" : "修订候选并重新待审", `${item.subject} · ${item.relation}`))
      return
    await reviseCandidate(props.id, { ...body, category_id: body.category_id || null, quotes: [...body.quotes] })
    revising.value = undefined
    await refresh()
    ElMessage.success(item.published ? "已提交更正申请，审核通过后仍需发布" : "已提交修订，请重新审核")
  } catch (error) {
    issue.value = errorText(error)
    try {
      await refresh()
    } catch { /* 保留修订错误 */ }
  } finally {
    busy.value = false
  }
}
async function correction(item: Candidate, result: "approved" | "rejected") {
  if (busy.value || !item.correction)
    return
  let reviewNote = ""
  if (result === "rejected") {
    try {
      reviewNote = (await ElMessageBox.prompt("请填写退回原因", "审核更正", { inputValidator: value => !!value?.trim() || "退回原因必填" })).value.trim()
    } catch {
      return
    }
  }
  busy.value = true
  issue.value = ""
  try {
    const latest = await freshCandidate(item)
    if (!latest.correction || latest.correction.submitted_at !== item.correction.submitted_at || latest.correction.status !== "pending")
      throw new ClientApiError("更正申请已变化，请核对刷新后的内容", 409)
    if (!await confirmAction(result === "approved" ? "通过更正，待发布" : "退回更正", `${item.subject} · ${item.relation}`))
      return
    await reviewCorrection(props.id, { candidate: latest.id, submitted_at: latest.correction.submitted_at, decision: result, ...(reviewNote ? { note: reviewNote } : {}) })
    await refresh()
    ElMessage.success("更正审核已提交")
  } catch (error) {
    issue.value = errorText(error)
    try {
      await refresh()
    } catch { /* 不重试审核 */ }
  } finally {
    busy.value = false
  }
}
watch(() => props.id, () => {
  doc.value = undefined
  inlineCandidate.value = undefined
  preview.value = undefined
  void load()
}, { immediate: true })
onBeforeUnmount(() => {
  alive = false
  if (timer)
    clearTimeout(timer)
})
</script>

<template>
  <div v-loading="busy" class="client-review">
    <el-alert v-if="issue" :title="issue" type="error" :closable="false" /><div class="client-actions">
      <el-button :disabled="busy" @click="load">
        刷新详情
      </el-button>
    </div>
    <template v-if="doc">
      <div class="client-card">
        <div class="client-card-head">
          <h3>{{ doc.filename }}</h3><el-tag>{{ documentStates[doc.state] || `未知状态：${doc.state}` }}</el-tag>
        </div><p class="client-notice">
          文档编号：{{ doc.id }}
        </p><dl class="client-meta">
          <div><dt>库房</dt><dd>{{ libraryName(doc.workflow.library) }} {{ doc.workflow.city }}</dd></div><div><dt>录入人</dt><dd>{{ doc.workflow.author }}</dd></div><div><dt>类型 / 场景</dt><dd>{{ doc.kind }} / {{ doc.scene || '—' }}</dd></div><div><dt>大小 / 创建时间</dt><dd>{{ fileSize(doc.size) }} / {{ dateTime(doc.created) }}</dd></div><div><dt>候选 / 已发布</dt><dd>{{ doc.count }} / {{ doc.review_counts?.published ?? '未提供' }}</dd></div>
        </dl><div class="client-actions">
          <el-button :disabled="busy" @click="readPreview">
            预览正文
          </el-button><el-button :disabled="busy" @click="download">
            下载原件
          </el-button><el-button v-if="known && doc.actions?.extract && (['uploaded', 'partial', 'failed'].includes(doc.state) || restartStalled) && !running" type="primary" :disabled="busy" @click="start(false)">
            {{ doc.state === 'uploaded' ? '智能抽取' : '继续抽取' }}
          </el-button><el-button v-if="known && doc.actions?.extract && !['uploaded', 'extracting', 'publishing', 'published'].includes(doc.state) && !doc.receipts?.length && !doc.review_counts?.published && !doc.restart_id && !running" :disabled="busy" @click="start(true)">
            从头重抽
          </el-button><el-button v-if="!uploadFlow && canPublish" type="primary" :disabled="busy" @click="publish">
            发布已通过条目
          </el-button>
        </div><el-alert v-if="!known" title="接口返回未知文档状态，写操作已关闭，请刷新并保留请求编号排查。" type="warning" :closable="false" /><div v-if="progress?.total_chunks" class="client-evidence">
          {{ doc.restart_id ? '重抽批次' : '抽取进度' }}：{{ progress.completed_chunks || 0 }} / {{ progress.total_chunks }}<p v-for="(failure, index) in progress.failed_chunks || []" :key="index">
            分块 {{ failure.number ?? '未知' }}：{{ failure.reason }}
          </p>
        </div><p v-if="doc.message">
          {{ doc.message }}
        </p><div v-if="preview" class="client-evidence">
          <p class="client-pre">
            {{ preview.text }}
          </p><el-alert v-if="preview.truncated" title="正文预览已截断，请下载原件查看完整内容" type="info" :closable="false" />
        </div><div v-if="doc.manual" class="client-evidence">
          <h4>人工材料：{{ doc.manual.title }} · {{ doc.manual.type }}</h4><p class="client-pre">
            {{ doc.manual.content }}
          </p>
        </div>
      </div>
      <h3 class="section-heading">
        {{ uploadFlow ? `抽取结果：${doc.filename}` : '候选知识与审核' }}
      </h3><el-empty v-if="!doc.candidates?.length" description="当前状态或身份没有可见候选；抽取完成后请刷新详情。" /><article v-for="item in doc.candidates || []" :key="item.id" class="client-card">
        <div class="client-card-head">
          <el-tag>{{ item.knowledge_type || kinds[item.kind] || item.kind }}</el-tag><h3>{{ item.subject }} · {{ item.relation }}</h3><el-tag type="info">
            {{ stages[item.stage || ''] || item.stage || '阶段未提供' }}
          </el-tag><el-tag v-if="item.published" type="success">
            已发布
          </el-tag><el-tag v-if="item.decision?.discarded" type="danger">
            已丢弃
          </el-tag>
        </div><el-input v-if="inlineCandidate?.id === item.id" v-model="inlineContent" type="textarea" :rows="4" :disabled="busy" aria-label="知识内容" /><p v-else class="client-pre">
          {{ item.object }}
        </p><dl class="client-meta">
          <div><dt>统计期 / 地区</dt><dd>{{ item.time_text || '—' }} / {{ item.region || '—' }}</dd></div><div><dt>当前分类</dt><dd>{{ item.effective_category?.path.join(' / ') || item.category_path?.join(' / ') || '待分类' }}</dd></div><div><dt>置信度</dt><dd>{{ item.confidence ?? '未提供' }}</dd></div>
        </dl><el-alert v-if="item.held" :title="`待核实：${item.issues?.join('；') || '请核对原文疑点'}`" type="warning" :closable="false" /><div v-for="(entry, index) in item.evidence || []" :key="index" class="client-evidence">
          <p>{{ entry.quote }}</p><small>{{ entry.section_path?.join(' / ') }}{{ entry.page_number ? ` · 第${entry.page_number}页` : '' }}</small>
        </div><div v-if="inlineCandidate?.id === item.id" class="client-actions">
          <el-button :disabled="busy" @click="inlineCandidate = undefined">
            取消
          </el-button><el-button type="primary" :loading="busy" @click="saveCandidateContent">
            {{ !item.published && inlineDecision(item) ? '保存并确认' : '保存修改' }}
          </el-button>
        </div><div v-else class="client-actions">
          <el-button v-if="known && knownCandidate(item) && doc.state === 'review' && !running && !doc.restart_id && mayReview(item) && !item.published && (!uploadFlow || (!item.decision?.discarded && confirmationOptions(item).length)) && (!item.held || item.category_only)" :disabled="busy" type="primary" @click="openReview(item)">
            {{ uploadFlow ? '确认' : '审核 / 流转' }}
          </el-button><el-button v-if="uploadFlow && known && knownCandidate(item) && doc.state === 'review' && !running && !doc.restart_id && mayReview(item) && !item.published && decisions(item).some(option => option.value === (item.decision?.discarded ? 'restore' : 'discard'))" :disabled="busy" @click="discardOrRestore(item)">
            {{ item.decision?.discarded ? '撤销' : '丢弃' }}
          </el-button><el-button v-if="known && knownCandidate(item) && !running && !doc.restart_id && mayRevise(item) && !item.decision?.discarded && (!item.correction || ['rejected', 'published'].includes(item.correction.status)) && ['review', 'published'].includes(doc.state)" :disabled="busy" @click="beginCandidateEdit(item)">
            {{ item.published ? '申请更正' : uploadFlow ? '修改' : '修订候选' }}
          </el-button>
        </div><div v-if="item.correction" class="client-evidence">
          <h4>更正申请：{{ item.correction.status }}</h4><p>提交人：{{ item.correction.author }} · {{ dateTime(item.correction.submitted_at) }}</p><p>{{ item.correction.proposal.subject }} · {{ item.correction.proposal.relation }} · {{ item.correction.proposal.object }}</p><p>{{ item.correction.note }} {{ item.correction.review_note }}</p><div v-if="known && knownCandidate(item) && item.actions?.manage && item.correction.status === 'pending' && ['hq', 'province'].includes(identity.role || '') && identity.name && item.correction.author !== identity.name" class="client-actions">
            <el-button :disabled="busy" @click="correction(item, 'approved')">
              通过更正
            </el-button><el-button :disabled="busy" @click="correction(item, 'rejected')">
              退回更正
            </el-button>
          </div>
        </div><details v-if="item.decision?.history?.length">
          <summary>流转记录（{{ item.decision.history.length }}）</summary><p v-for="(entry, index) in item.decision.history" :key="index">
            {{ dateTime(entry.at) }} · {{ entry.reviewer }} · {{ stages[entry.stage] || entry.stage }} · {{ entry.action }} · {{ entry.note }}
          </p>
        </details>
      </article>
      <div v-if="uploadFlow" class="client-actions">
        <el-button :disabled="busy || !!running || !doc.bulk_items?.length" @click="confirmAll">
          全部确认
        </el-button><el-button type="primary" :disabled="busy || !!running || !(canPublish || doc.can_finish)" @click="finishUpload">
          完成入库
        </el-button>
      </div>
      <div v-if="doc.receipts?.length" class="client-card">
        <h3>发布回执</h3><p v-for="receipt in doc.receipts" :key="receipt.release">
          {{ dateTime(receipt.published_at) }} · 本批 {{ receipt.count }} 条 · {{ receipt.release }}
        </p>
      </div>
    </template>
    <el-dialog class="client-modal" :model-value="!!reviewing" title="审核候选知识" width="min(650px, 94vw)" append-to-body :close-on-click-modal="false" @close="reviewing = undefined">
      <el-alert v-if="issue" :title="issue" type="error" :closable="false" />
      <div v-if="reviewing" class="client-form">
        <label>处理方式<el-select v-model="decision"><el-option v-for="option in decisions(reviewing)" :key="option.value" :label="option.label" :value="option.value" /></el-select></label><label>本批次分类<el-select v-model="category" clearable><el-option v-for="option in doc?.review_categories || []" :key="option.code" :label="option.path.join(' / ')" :value="option.code" /></el-select></label><label>处理意见<el-input v-model="note" type="textarea" maxlength="300" show-word-limit /></label><p class="client-notice">
          退回、转专家、调整分类疑点时须填写意见。审核通过后仍需按角色发布。
        </p>
      </div><template #footer>
        <el-button :disabled="busy" @click="reviewing = undefined">
          取消
        </el-button><el-button type="primary" :loading="busy" @click="submitReview">
          提交审核
        </el-button>
      </template>
    </el-dialog>
    <el-dialog class="client-modal" :model-value="!!revising" :title="revising?.published ? '申请更正已发布知识' : '修订候选知识'" width="min(800px, 94vw)" append-to-body :close-on-click-modal="false" @close="revising = undefined">
      <el-alert v-if="issue" :title="issue" type="error" :closable="false" />
      <div v-if="revision" class="client-form">
        <label>主体<el-input v-model="revision.subject" maxlength="240" /></label><label>关系 / 指标<el-input v-model="revision.relation" maxlength="100" /></label><label>单一客体<el-input v-model="revision.object" type="textarea" maxlength="500" /></label><label>知识性质<el-select v-model="revision.kind"><el-option v-for="(label, value) in kinds" :key="value" :label="label" :value="value" /></el-select></label><label>原文统计期<el-input v-model="revision.time_text" maxlength="100" /></label><label>地区<el-input v-model="revision.region" maxlength="80" /></label><label>分类<el-select v-model="revision.category_id" clearable><el-option v-for="option in doc?.review_categories || []" :key="option.code" :label="option.path.join(' / ')" :value="option.code" /></el-select></label><label v-for="(_, index) in revision.quotes" :key="index">原文引文 {{ index + 1 }}<el-input v-model="revision.quotes[index]" type="textarea" maxlength="4000" :rows="3" /></label><label>修订说明<el-input v-model="revision.note" type="textarea" maxlength="300" /></label><p class="client-notice">
          引文必须按原顺序与原文对应，不能随意编写。已发布内容须更正审核并重新发布。
        </p>
      </div><template #footer>
        <el-button :disabled="busy" @click="revising = undefined">
          取消
        </el-button><el-button type="primary" :loading="busy" @click="submitRevision">
          提交修订
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped lang="scss">
.client-review {
  color: #172b4d;
  font-size: 13px;
  line-height: 1.7;
}
.client-card {
  padding: 16px;
  margin: 14px 0;
  border: 1px solid #dce4ef;
  border-radius: 10px;
  background: #fff;
  overflow-wrap: anywhere;
}
.client-card-head,
.client-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.client-card h3 {
  margin: 0;
  font-size: 16px;
}
.client-meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 18px;
  background: #f6f8fb;
  padding: 12px;
  border-radius: 8px;
}
.client-meta > div {
  display: flex;
  gap: 10px;
}
.client-meta dt,
.client-notice {
  color: #8e99a8;
}
.client-meta dd {
  margin: 0;
}
.client-pre {
  white-space: pre-wrap;
}
.client-evidence {
  padding: 10px 14px;
  margin: 10px 0;
  border-radius: 8px;
  background: #f6f8fb;
}
.client-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.client-form > label {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.client-review :deep(.kb-alert) {
  margin: 10px 0;
}
:global(.client-modal) {
  max-height: calc(100dvh - 40px);
  overflow: hidden;
}
:global(.client-modal .kb-dialog__body) {
  max-height: calc(100dvh - 180px);
  overflow-y: auto;
}
@media (max-width: 700px) {
  .client-meta {
    grid-template-columns: 1fr;
  }
}
</style>
