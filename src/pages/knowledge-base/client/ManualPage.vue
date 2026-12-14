<script setup lang="ts">
import type { Category, ManualEntry, Taxonomy } from "./types"
import { confirmAction } from "../confirm"
import { getCategories, getTaxonomy, manualEntry, upload } from "./api"
import { hostIdentity, knowledgeTypes } from "./display"
import { errorText, writeOutcomeUnknown } from "./http"
import "./client.scss"

const router = useRouter()
const identity = hostIdentity()
const writable = !identity.unknownRole && (!identity.role || ["city", "province", "hq"].includes(identity.role))
const form = reactive<ManualEntry>({ type: "事实知识", title: "", subject: "", relation: "", object: "", content: "", time_text: "", source: "", scene: "", category_branch: "" })
const nodes = ref<Category[]>([])
const taxonomy = ref<Taxonomy>()
const busy = ref(false)
const ready = ref(false)
const issue = ref("")
const uncertain = ref(false)
const attachment = ref<File>()
const attachmentId = ref("")
const attachmentKind = ref("")
const branches = computed(() => nodes.value.filter(node => node.level === 2 && node.path[0] === form.type))
watch(() => form.type, () => {
  form.category_branch = ""
})
function pick(event: Event) {
  attachment.value = (event.target as HTMLInputElement).files?.[0]
  attachmentId.value = ""
}
async function initialize() {
  try {
    const [categories, tags] = await Promise.all([getCategories(), getTaxonomy()])
    nodes.value = categories.nodes
    taxonomy.value = tags
    attachmentKind.value = tags.groups["文档类型"]?.[0] || ""
    ready.value = true
  } catch (error) {
    issue.value = errorText(error)
  }
}
async function submit() {
  if (busy.value || !writable || !ready.value)
    return
  if (![form.title, form.subject, form.relation, form.object, form.content].every(value => !!value.trim())) {
    ElMessage.warning("请填写标题、主体、关系、单一客体和正文")
    return
  }
  if (form.category_branch && !branches.value.some(node => node.code === form.category_branch)) {
    ElMessage.warning("请选择当前知识类型的二级分类")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    if (!await confirmAction("保存人工材料并进入审核", form.title))
      return
    if (attachment.value && !attachmentId.value)
      attachmentId.value = (await upload(attachment.value, attachmentKind.value, form.scene || undefined)).id
    const result = await manualEntry({ type: form.type, title: form.title.trim(), subject: form.subject.trim(), relation: form.relation.trim(), object: form.object.trim(), content: form.content.trim(), ...(form.time_text ? { time_text: form.time_text } : {}), ...(form.source ? { source: form.source } : {}), ...(form.scene ? { scene: form.scene } : {}), ...(form.category_branch ? { category_branch: form.category_branch } : {}), ...(attachmentId.value ? { attachment_id: attachmentId.value } : {}) })
    ElMessage.success("材料已保存，进入候选审核")
    await router.replace({ path: "/knowledge-base/upload", query: { documentId: result.id } })
  } catch (error) {
    issue.value = errorText(error)
    uncertain.value = writeOutcomeUnknown(error)
  } finally {
    busy.value = false
  }
}
onMounted(initialize)
</script>

<template>
  <div class="app-container knowledge-client client-flow">
    <div class="module-heading">
      <h2>人工录入</h2><el-button @click="router.push('/knowledge-base?tab=units')">
        返回知识检索
      </el-button>
    </div><el-alert v-if="issue" :title="issue" type="error" :closable="false" /><form class="client-card client-form" @submit.prevent="submit">
      <el-alert title="每次录入一条结构化知识。保存后归档为待审文档，按角色审核、发布后方可检索复用。" type="info" :closable="false" /><label>知识类型<el-select v-model="form.type"><el-option v-for="item in knowledgeTypes" :key="item" :label="item" :value="item" /></el-select></label><label>二级分类<el-select v-model="form.category_branch" clearable placeholder="选择当前知识类型的二级分类"><el-option v-for="node in branches" :key="node.code" :label="node.path.join(' / ')" :value="node.code" /></el-select></label><label>标题<el-input v-model="form.title" maxlength="200" show-word-limit /></label><label>主体<el-input v-model="form.subject" maxlength="180" /></label><label>关系 / 指标<el-input v-model="form.relation" maxlength="90" /></label><label>单一客体<el-input v-model="form.object" type="textarea" maxlength="420" placeholder="数值保留原单位及精度，勿填写多项并列值" /></label><label>正文<el-input v-model="form.content" type="textarea" maxlength="2800" show-word-limit :rows="7" /></label><label>原文统计期<el-input v-model="form.time_text" maxlength="75" /></label><label>出处<el-input v-model="form.source" maxlength="160" /></label><label>场景<el-select v-model="form.scene" clearable><el-option v-for="item in taxonomy?.groups['场景'] || []" :key="item" :label="item" :value="item" /></el-select></label><label>补充附件（可选）<input type="file" accept=".docx,.pdf,.xlsx" :disabled="busy" @change="pick"></label><label v-if="attachment">附件文档类型<el-select v-model="attachmentKind"><el-option v-for="item in taxonomy?.groups['文档类型'] || []" :key="item" :label="item" :value="item" /></el-select></label><p v-if="attachmentId" class="client-notice">
        已上传附件编号：{{ attachmentId }}
      </p><el-alert v-if="uncertain" title="写入结果未确认，请先到文档库核对，避免重复提交。" type="warning" :closable="false" /><div class="client-actions">
        <el-button type="primary" native-type="submit" :loading="busy" :disabled="!ready || !writable || uncertain">
          保存并进入审核
        </el-button><el-button @click="router.push('/knowledge-base?tab=documents')">
          查看文档库
        </el-button>
      </div>
    </form>
  </div>
</template>
