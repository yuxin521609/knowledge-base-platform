<script setup lang="ts">
import type { Answer, Fact, KnowledgeKind, Library, SearchFilters } from "./types"
import { search } from "./api"
import { answerStates, hostIdentity, kinds } from "./display"
import ClientFacts from "./Facts.vue"
import { errorText } from "./http"
import ClientSharing from "./Sharing.vue"

defineProps<{
  library?: Library
}>()
const router = useRouter()
const question = ref("")
const filters = reactive({ region: "", subject: "", metric: "", period: "", kind: "" as KnowledgeKind | "", source_type: "" as "report" | "training" | "" })
const answer = ref<Answer>()
const busy = ref(false)
const issue = ref("")
const sharing = ref(false)
const selected = ref<Fact>()
const identity = hostIdentity()
const writable = !identity.unknownRole && (!identity.role || ["city", "province", "hq"].includes(identity.role))
async function runSearch() {
  if (busy.value)
    return
  const selectedFilters = Object.fromEntries(Object.entries(filters).filter(([, value]) => typeof value === "string" && value.trim())) as SearchFilters
  if (!question.value.trim() && !Object.keys(selectedFilters).length) {
    ElMessage.warning("请输入关键词或至少一个检索条件")
    return
  }
  busy.value = true
  issue.value = ""
  answer.value = undefined
  try {
    answer.value = await search({ ...(question.value.trim() ? { question: question.value.trim() } : {}), ...(Object.keys(selectedFilters).length ? { filters: selectedFilters } : {}), top_k: 20 })
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    busy.value = false
  }
}
function share(fact: Fact) {
  selected.value = fact
  sharing.value = true
}
</script>

<template>
  <section class="client-knowledge">
    <div class="module-heading">
      <h2>知识检索</h2><div class="heading-actions">
        <el-button @click="selected = undefined; sharing = true">
          共享申请记录
        </el-button><el-button type="primary" :disabled="!writable" @click="router.push('/knowledge-base/new')">
          ＋ 新增知识
        </el-button>
      </div>
    </div>
    <el-alert title="后端暂无完整知识列表及分类统计接口。当前仅检索已发布卡片，每次最多20条；全量分页、质量统计及后验验证暂不可用。" type="info" :closable="false" />
    <h3 class="section-heading">
      筛选
    </h3>
    <form class="client-filter" @submit.prevent="runSearch">
      <label>地区<el-input v-model="filters.region" maxlength="80" clearable /></label><label>主体<el-input v-model="filters.subject" clearable /></label><label>指标<el-input v-model="filters.metric" clearable /></label><label>统计期<el-input v-model="filters.period" clearable /></label><label>知识性质<el-select v-model="filters.kind" clearable><el-option v-for="(label, value) in kinds" :key="value" :label="label" :value="value" /></el-select></label><label>来源类型<el-select v-model="filters.source_type" clearable><el-option label="报告" value="report" /><el-option label="培训材料" value="training" /></el-select></label><el-input v-model="question" maxlength="240" placeholder="检索问题或关键词" clearable /><el-button type="primary" native-type="submit" :loading="busy">
        搜索
      </el-button>
    </form>
    <el-alert v-if="issue" :title="issue" type="error" :closable="false" />
    <div v-if="answer" class="client-result">
      <div class="client-card-head">
        <h3>检索结果</h3><el-tag>{{ answerStates[answer.state] || `未知状态：${answer.state}` }}</el-tag><span>本次返回 {{ answer.facts?.length || 0 }} 条</span>
      </div><el-alert v-if="answer.notice || answer.clarification || answer.state === 'partial_answer'" :title="answer.notice || answer.clarification || '结果尚未完整返回，请收窄检索条件'" type="warning" :closable="false" /><ClientFacts :facts="answer.facts || []" @share="share" /><el-empty v-if="!answer.facts?.length" description="暂无可展示的知识卡片" />
    </div>
    <el-empty v-else-if="!busy && !issue" description="输入问题或筛选条件开始检索" />
    <el-dialog class="client-modal" v-model="sharing" title="省际共享" width="min(1000px, 94vw)" append-to-body destroy-on-close>
      <ClientSharing v-if="sharing" :fact="selected" :library="library" />
    </el-dialog>
  </section>
</template>
