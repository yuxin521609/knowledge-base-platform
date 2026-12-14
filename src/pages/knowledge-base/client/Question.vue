<script setup lang="ts">
import type { Answer, Context, QaChoice } from "./types"
import { confirmAction } from "../confirm"
import { addQaPair, adoptQaPair, ask, getQaPair, submitFeedback } from "./api"
import { answerStates, hostIdentity } from "./display"
import ClientFacts from "./Facts.vue"
import ClientFeedback from "./Feedback.vue"
import { errorText, writeOutcomeUnknown } from "./http"
import ClientQaPair from "./QaPair.vue"

const question = ref("")
const asked = ref("")
const answer = ref<Answer>()
const context = ref<Context | null>(null)
const continueContext = ref(true)
const busy = ref(false)
const issue = ref("")
const author = ref(hostIdentity().name)
const editedId = ref("")
const editedAnswer = ref("")
const used = ref<string[]>([])
const intents = new Map<string, string>()
const pairVisible = ref(false)
const pairQuestion = ref("")
const pairAnswer = ref("")
const selectedCards = ref<string[]>([])
const extraCards = ref<string[]>([])
const pairId = ref("")
const lookupPair = ref("")
const lookupFeedback = ref("")
const feedbackId = ref("")
const feedbackVisible = ref(false)
const feedbackType = ref<"回答有误" | "缺少依据">("缺少依据")
const assignee = ref("")
const note = ref("")
const feedbackAnswer = ref("")
const receipt = ref("")
const pairUncertain = ref(false)
const feedbackUncertain = ref(false)
const knownState = computed(() => !hostIdentity().unknownRole && hostIdentity().role !== "admin" && !!answer.value && Object.hasOwn(answerStates, answer.value.state))
const cards = computed(() => [...new Set([...(answer.value?.facts || []).map(fact => fact.id).filter((id): id is string => !!id && /^card_[0-9a-f]{64}$/.test(id)), ...extraCards.value])])
async function run(interaction: "guided" | "generate" = "guided") {
  if (busy.value)
    return
  const text = interaction === "generate" ? asked.value : question.value.trim()
  if (!text) {
    ElMessage.warning("请输入问题")
    return
  }
  busy.value = true
  issue.value = ""
  const previous = interaction === "generate" ? answer.value?.context : continueContext.value ? context.value : null
  const filters = interaction === "generate" ? answer.value?.filters : undefined
  try {
    answer.value = await ask({ question: text, interaction, ...(previous ? { context: previous } : {}), ...(filters && Object.keys(filters).length ? { filters } : {}) })
    asked.value = text
    context.value = answer.value.context || null
    editedId.value = ""
    extraCards.value = []
    used.value = []
    receipt.value = ""
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    busy.value = false
  }
}
function reset() {
  answer.value = undefined
  context.value = null
  question.value = ""
  asked.value = ""
  issue.value = ""
  intents.clear()
  used.value = []
  pairId.value = ""
  feedbackId.value = ""
}
async function adopt(choice: QaChoice, revised = false) {
  if (busy.value)
    return
  if (!author.value.trim()) {
    ElMessage.warning("请填写平台核实的本人姓名")
    return
  }
  if (revised && !editedAnswer.value.trim()) {
    ElMessage.warning("修改回答不能为空")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    const latest = await getQaPair(choice.id)
    if (latest.state !== "approved" || (latest.revision || 1) !== choice.revision) {
      ElMessage.warning("问答对状态或版本已变化，请重新提问获取最新候选")
      return
    }
    if (revised && latest.pending_revision) {
      ElMessage.warning("该答案已有待审修订，请等待审核结果")
      return
    }
    if (!await confirmAction(revised ? "提交修订审核" : "采用已有答案", asked.value))
      return
    const body = { question: asked.value, author: author.value.trim(), revision: choice.revision, ...(revised ? { answer: editedAnswer.value.trim() } : {}) }
    const key = JSON.stringify([choice.id, body])
    if (!intents.has(key))
      intents.set(key, crypto.randomUUID().replaceAll("-", ""))
    const result = await adoptQaPair(choice.id, { ...body, turn_id: intents.get(key)! })
    if (!["adopted", "revision_pending"].includes(result.state)) {
      issue.value = `返回未知采用状态：${result.state}，请查询问答对详情`
      return
    }
    used.value.push(choice.id)
    editedId.value = ""
    extraCards.value = choice.cards || []
    context.value = choice.context || context.value
    receipt.value = `问答对编号：${result.id}`
    ElMessage.success(result.state === "revision_pending" ? "修订已提交审核，原答案在审核通过前继续有效" : "已采用答案")
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    busy.value = false
  }
}
function openPair(choice?: QaChoice) {
  pairQuestion.value = asked.value
  pairAnswer.value = choice?.answer || answer.value?.answer || ""
  selectedCards.value = [...cards.value]
  pairVisible.value = true
}
async function savePair() {
  if (busy.value || pairUncertain.value)
    return
  if (!author.value.trim() || !pairQuestion.value.trim() || !pairAnswer.value.trim() || !selectedCards.value.length) {
    ElMessage.warning("问题、回答、本人姓名和至少一张有效已发布卡片均必填")
    return
  }
  if (selectedCards.value.length > 20) {
    ElMessage.warning("问答对最多关联20张有效卡片")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    if (!await confirmAction("新增问答对并提交审核", pairQuestion.value))
      return
    const result = await addQaPair({ question: pairQuestion.value.trim(), answer: pairAnswer.value.trim(), author: author.value.trim(), cards: selectedCards.value })
    pairId.value = result.id
    pairVisible.value = false
    receipt.value = `问答对编号：${result.id}，状态：${result.state}`
    ElMessage.success("已提交问答对，请查看审核状态")
  } catch (error) {
    issue.value = errorText(error)
    pairUncertain.value = writeOutcomeUnknown(error)
    if (pairUncertain.value) issue.value += "；写入结果未确认，请先核对记录，当前表单已停止重复提交"
  } finally {
    busy.value = false
  }
}
function openFeedback() {
  feedbackAnswer.value = answer.value?.answer || ""
  feedbackVisible.value = true
}
async function saveFeedback() {
  if (busy.value || feedbackUncertain.value)
    return
  if (assignee.value.trim() && !author.value.trim()) {
    ElMessage.warning("指派补充时本人姓名必填")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    if (!await confirmAction(assignee.value.trim() ? "指派补充" : "提交反馈", asked.value))
      return
    const result = await submitFeedback({ question: asked.value, type: feedbackType.value, ...(feedbackAnswer.value ? { answer: feedbackAnswer.value } : {}), ...(note.value ? { note: note.value } : {}), ...(assignee.value.trim() ? { assignee: assignee.value.trim(), author: author.value.trim(), ...(cards.value.length ? { cards: cards.value } : {}) } : {}) })
    feedbackId.value = result.id
    feedbackVisible.value = false
    receipt.value = `反馈编号：${result.id}，请保存以便后续查询`
    ElMessage.success("反馈已提交")
  } catch (error) {
    issue.value = errorText(error)
    feedbackUncertain.value = writeOutcomeUnknown(error)
    if (feedbackUncertain.value) issue.value += "；写入结果未确认，请先核对记录，当前表单已停止重复提交"
  } finally {
    busy.value = false
  }
}
function showRecord(kind: "pair" | "feedback") {
  const id = (kind === "pair" ? lookupPair.value : lookupFeedback.value).trim()
  if (!/^[0-9a-f]{32}$/.test(id)) {
    ElMessage.warning("请输入回执中的32位编号")
    return
  }
  if (kind === "pair")
    pairId.value = id
  else
    feedbackId.value = id
}
</script>

<template>
  <section class="client-question" :class="{ 'has-answer': answer }">
    <h2 v-if="!answer" class="qa-welcome">
      请问，您有什么问题？
    </h2>
    <form class="client-question-input" @submit.prevent="run()">
      <el-input v-model="question" maxlength="240" show-word-limit placeholder="请输入业务问题" :disabled="busy" /><el-button type="primary" native-type="submit" :loading="busy">
        {{ context && continueContext ? '追问' : '提问' }}
      </el-button><el-button v-if="answer" :disabled="busy" @click="reset">
        新会话
      </el-button>
    </form>
    <div class="client-question-options">
      <el-checkbox v-if="context" v-model="continueContext">
        沿用本轮上下文追问
      </el-checkbox><span class="client-notice">热点问题、专家目录和“有帮助”计数暂无接口，已关闭。</span>
    </div>
    <el-alert v-if="issue" :title="issue" type="error" :closable="false" />
    <div v-if="answer" class="client-result">
      <div class="client-card-head">
        <h3>{{ asked }}</h3><el-tag>{{ answerStates[answer.state] || `未知状态：${answer.state}` }}</el-tag>
      </div><el-alert v-if="answer.notice || answer.clarification" :title="answer.clarification || answer.notice || ''" type="info" :closable="false" /><p v-if="answer.error_id" class="client-notice">
        服务排查编号：{{ answer.error_id }}
      </p>
      <label class="client-author">本人姓名<el-input v-model="author" maxlength="40" placeholder="由平台网关核实" /></label>
      <article v-for="choice in answer.qa_candidates || []" :key="choice.id" class="client-card">
        <div class="client-card-head">
          <el-tag>相似度 {{ choice.similarity }}%</el-tag><h3>{{ choice.question }}</h3><span>版本 {{ choice.revision }} · 采用 {{ choice.adoption_count ?? '—' }} 次</span>
        </div><el-input v-if="editedId === choice.id" v-model="editedAnswer" type="textarea" maxlength="2000" show-word-limit :rows="5" /><p v-else class="client-pre">
          {{ choice.answer }}
        </p><div v-if="knownState && !used.includes(choice.id)" class="client-actions">
          <el-button v-if="editedId === choice.id" type="primary" :disabled="busy" @click="adopt(choice, true)">
            提交修订审核
          </el-button><template v-else>
            <el-button type="primary" :disabled="busy" @click="adopt(choice)">
              适用，直接采用
            </el-button><el-button :disabled="busy" @click="editedId = choice.id; editedAnswer = choice.answer">
              修改后提交审核
            </el-button>
          </template><el-button :disabled="busy" @click="extraCards = choice.cards || []; openPair(choice)">
            使用引用生成新问答对
          </el-button>
        </div><el-tag v-else-if="used.includes(choice.id)" type="success">
          已处理，请以回执和审核结果为准
        </el-tag>
      </article>
      <el-button v-if="answer.state === 'candidates_found'" :disabled="busy" @click="run('generate')">
        均不适用，重新生成回答
      </el-button>
      <div v-if="answer.answer && answer.state !== 'candidates_found'" class="client-card">
        <h3>回答</h3><p class="client-pre">
          {{ answer.answer }}
        </p><div v-for="(point, index) in answer.answer_points || []" :key="index" class="client-evidence">
          <p>{{ point.text }}</p><span v-for="factIndex in point.fact_indices" :key="factIndex" class="client-notice">{{ factIndex >= 0 && factIndex < answer.facts.length ? `引用 [${factIndex + 1}]` : '引用已失效，请刷新' }} </span>
        </div>
      </div>
      <ClientFacts :facts="answer.facts || []">
        <template #actions>
          <span />
        </template>
      </ClientFacts>
      <div v-if="knownState" class="client-actions">
        <el-button type="primary" :disabled="busy || !cards.length" @click="openPair()">
          生成问答对
        </el-button><el-button :disabled="busy" @click="openFeedback">
          反馈 / 指派补充
        </el-button><span v-if="!cards.length" class="client-notice">本轮暂无有效已发布卡片，暂不能生成问答对。</span>
      </div>
    </div>
    <el-alert v-if="receipt" :title="receipt" type="success" :closable="false" />
    <details class="client-card">
      <summary>按回执编号查询问答对 / 反馈</summary><p class="client-notice">
        后端暂无全量列表。请保存提交回执；此处只查询已知编号。
      </p><div class="client-filter">
        <el-input v-model="lookupPair" placeholder="32位问答对编号" /><el-button @click="showRecord('pair')">
          查询问答对
        </el-button><el-input v-model="lookupFeedback" placeholder="32位反馈编号" /><el-button @click="showRecord('feedback')">
          查询反馈
        </el-button>
      </div>
    </details>
    <el-dialog class="client-modal" v-model="pairVisible" title="生成问答对并提交审核" width="min(760px, 94vw)" append-to-body :close-on-click-modal="false">
      <el-alert v-if="issue" :title="issue" type="error" :closable="false" />
      <div class="client-form">
        <label>本人姓名<el-input v-model="author" maxlength="40" /></label><label>最终问题<el-input v-model="pairQuestion" maxlength="240" show-word-limit /></label><label>最终回答<el-input v-model="pairAnswer" type="textarea" maxlength="2000" show-word-limit :rows="7" /></label><label>引用卡片（至少一张）<el-checkbox-group v-model="selectedCards"><el-checkbox v-for="card in cards" :key="card" :value="card">{{ card }}</el-checkbox></el-checkbox-group></label><p class="client-notice">
          提交后进入待审状态，审核通过后才可复用。
        </p>
      </div><template #footer>
        <el-button :disabled="busy" @click="pairVisible = false">
          取消
        </el-button><el-button type="primary" :loading="busy" :disabled="pairUncertain" @click="savePair">
          提交审核
        </el-button>
      </template>
    </el-dialog>
    <el-dialog class="client-modal" v-model="feedbackVisible" title="反馈与补充" width="min(680px, 94vw)" append-to-body :close-on-click-modal="false">
      <el-alert v-if="issue" :title="issue" type="error" :closable="false" />
      <div class="client-form">
        <label>反馈类型<el-radio-group v-model="feedbackType"><el-radio value="回答有误">回答有误</el-radio><el-radio value="缺少依据">缺少依据</el-radio></el-radio-group></label><label>本人姓名<el-input v-model="author" maxlength="40" /></label><label>指派补充人（可选，单人）<el-input v-model="assignee" maxlength="40" placeholder="填写平台可核实的姓名" /></label><label>回答<el-input v-model="feedbackAnswer" type="textarea" maxlength="2000" show-word-limit :rows="4" /></label><label>说明<el-input v-model="note" type="textarea" maxlength="500" show-word-limit /></label>
      </div><template #footer>
        <el-button :disabled="busy" @click="feedbackVisible = false">
          取消
        </el-button><el-button type="primary" :loading="busy" :disabled="feedbackUncertain" @click="saveFeedback">
          提交反馈
        </el-button>
      </template>
    </el-dialog>
    <el-dialog class="client-modal" :model-value="!!pairId" title="问答对详情" width="min(820px, 94vw)" append-to-body destroy-on-close @close="pairId = ''">
      <el-alert v-if="issue" :title="issue" type="error" :closable="false" />
      <ClientQaPair v-if="pairId" :id="pairId" />
    </el-dialog><el-dialog class="client-modal" :model-value="!!feedbackId" title="反馈详情" width="min(820px, 94vw)" append-to-body destroy-on-close @close="feedbackId = ''">
      <el-alert v-if="issue" :title="issue" type="error" :closable="false" />
      <ClientFeedback v-if="feedbackId" :id="feedbackId" />
    </el-dialog>
  </section>
</template>
