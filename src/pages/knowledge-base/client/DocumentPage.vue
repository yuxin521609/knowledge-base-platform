<script setup lang="ts">
import type { Library, Taxonomy } from "./types"
import { confirmAction } from "../confirm"
import { getLibrary, getTaxonomy, upload } from "./api"
import { hostIdentity } from "./display"
import DocumentReview from "./DocumentReview.vue"
import { errorText, writeOutcomeUnknown } from "./http"
import "./client.scss"

const route = useRoute()
const router = useRouter()
const id = computed(() => typeof route.query.documentId === "string" ? route.query.documentId : "")
const library = ref<Library>()
const taxonomy = ref<Taxonomy>()
const kind = ref("")
const scene = ref("")
const file = ref<File>()
const busy = ref(false)
const issue = ref("")
const uploadUncertain = ref(false)
const identity = hostIdentity()
const writable = !identity.unknownRole && (!identity.role || ["city", "province", "hq"].includes(identity.role))
async function initialize() {
  try {
    [library.value, taxonomy.value] = await Promise.all([getLibrary(), getTaxonomy()])
    kind.value = taxonomy.value.groups["文档类型"]?.[0] || ""
  } catch (error) {
    issue.value = errorText(error)
  }
}
function pick(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0]
  uploadUncertain.value = false
}
async function submit() {
  if (busy.value)
    return
  if (!file.value || !taxonomy.value?.groups["文档类型"]?.includes(kind.value)) {
    ElMessage.warning("请选择文件和后端字典中的文档类型")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    if (!await confirmAction("上传文档", file.value.name))
      return
    const result = await upload(file.value, kind.value, scene.value || undefined)
    ElMessage.success("已取得文档回执，请按当前状态继续处理")
    await router.replace({ path: "/knowledge-base/upload", query: { documentId: result.id } })
  } catch (error) {
    issue.value = errorText(error)
    uploadUncertain.value = writeOutcomeUnknown(error)
  } finally {
    busy.value = false
  }
}
onMounted(initialize)
</script>

<template>
  <div class="app-container knowledge-client client-flow">
    <div class="module-heading">
      <h2>{{ id ? '文档详情与审核' : '上传文档' }}</h2><el-button @click="router.push('/knowledge-base?tab=documents')">
        返回文档库
      </el-button>
    </div><el-alert v-if="issue" :title="issue" type="error" :closable="false" /><DocumentReview v-if="id" :id="id" :library="library" /><form v-else class="client-card client-form" @submit.prevent="submit">
      <el-alert title="支持 DOCX、带文本层 PDF 和 XLSX，单文件1字节至15 MiB。上传后按详情状态发起抽取。" type="info" :closable="false" /><label>文件<input type="file" accept=".docx,.pdf,.xlsx" :disabled="busy || !writable" @change="pick"></label><p v-if="file">
        {{ file.name }}
      </p><label>文档类型<el-select v-model="kind" :disabled="busy"><el-option v-for="item in taxonomy?.groups['文档类型'] || []" :key="item" :label="item" :value="item" /></el-select></label><label>场景（可选，单选）<el-select v-model="scene" clearable :disabled="busy"><el-option v-for="item in taxonomy?.groups['场景'] || []" :key="item" :label="item" :value="item" /></el-select></label><p class="client-notice">
        多标签关联和自选抽取模板暂无对应参数，当前已关闭。
      </p><el-alert v-if="uploadUncertain" title="本次请求未确认成功。请先返回文档库刷新，核实是否已上传，再决定是否重试。" type="warning" :closable="false" /><el-button type="primary" native-type="submit" :loading="busy" :disabled="!file || !kind || !writable || uploadUncertain">
        上传文档
      </el-button><el-button v-if="uploadUncertain" @click="router.push('/knowledge-base?tab=documents')">
        前往文档库核对
      </el-button>
    </form>
  </div>
</template>
