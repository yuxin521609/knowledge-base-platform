<script lang="ts" setup>
import type { QaActionInput, QaResult, RoleCode, UnitView } from "../types"
import { ElMessage } from "element-plus"
import { askQuestion, clientMode, getSampleQuestions, runKnowledgeAction, runQaAction } from "../api"
import { askQuestion as askClient, downloadCitation } from "../client/adapter"
import { errorText } from "../client/http"
import { confirmAction } from "../confirm"
import { qualityLabel } from "../constants"

const props = defineProps<{ role: RoleCode }>()
const emit = defineEmits<{ changed: [] }>()

const question = ref("")
const samples = ref<string[]>([])
const visibleSamples = ref<string[]>([])
const answer = ref<QaResult>()
const clientRecipient = ref("")
const actionBusy = ref(false)
const clientCanSave = computed(() => !!answer.value?.client?.facts?.some(fact => /^card_[0-9a-f]{64}$/.test(fact.id || "")) || !!answer.value?.client?.qa_candidates?.some(item => item.cards?.length))
// 问答结果分为相似答案、生成回答和无匹配，后续操作依类型展示。
const busy = ref(false)
const done = ref("")
const notice = ref("")
const editing = ref(false)
const editingIndex = ref(-1)
const doneIndex = ref(-1)
const answerText = ref("")
const generatedSupplement = ref("")
const selectedPoints = ref<number[]>([])
const assignVisible = ref(false)
const selectedRecipients = ref<string[]>(["福建 陈工（外贸）"])
const expertPicker = ref(false)
const selectedExperts = ref<string[]>([])
const expertGroups = ref<string[]>([])
const expertQuery = ref("")
const experts = [
  { name: "王教授", province: "福建", speciality: "纺织、外贸、出口订单传导", count: 46, hit: "87%" },
  { name: "陈研究员", province: "福建", speciality: "电力负荷、气温敏感性", count: 32, hit: "85%" },
  { name: "赵高工", province: "蒙东", speciality: "农业排灌、水量电量换算", count: 28, hit: "88%" },
  { name: "孙博士", province: "蒙东", speciality: "沙地井灌、气象灾害", count: 21, hit: "86%" },
  { name: "吴工", province: "江苏", speciality: "高载能、钢铁行业用电", count: 39, hit: "84%" },
  { name: "李研究员", province: "通用库", speciality: "预测模型、规则校核", count: 53, hit: "89%" },
  { name: "周教授", province: "通用库", speciality: "产业链传导、因素区间", count: 41, hit: "87%" }
]
const baseRecipients = ["福建 陈工（外贸）", "泉州 郑工（基层）", "柔性专家 王教授"]
const pickedExpertNames = computed(() => [...new Set([...experts.filter(item => expertGroups.value.includes(item.province)).map(item => item.name), ...selectedExperts.value])])
const visibleExperts = computed(() => experts.filter(item => `${item.name}${item.province}${item.speciality}`.includes(expertQuery.value.trim())))
const recipientOptions = computed(() => [...new Set([...baseRecipients, ...selectedRecipients.value])])
const delegationRecipients = computed(() => selectedRecipients.value.map(name => ({ name, role: name.includes("泉州") ? "qz" as RoleCode : name.includes("陈工") && name.includes("福建") ? "fj" as RoleCode : "ex" as RoleCode })))
const supplementText = ref("")
const followQuestion = ref("")
const follows = ref<{ question: string, content: string, selected: "original" | "follow" }[]>([])
const followEditingIndex = ref(-1)
const followDraft = ref("")
const followDoneIndex = ref(-1)
const similarAnswers = computed(() => answer.value?.matchedUnits || (answer.value?.matchedUnit ? [answer.value.matchedUnit] : []))
const steps = ["提问", "匹配已有答案", "业务确认 / 补充", "入库为问答对", "进评测集"]
const stepIndex = computed(() => !answer.value ? -1 : answer.value.kind === "similar" && done.value ? 5 : 2)
const followMode = computed(() => answer.value?.kind === "similar" && answer.value.matchedUnit?.id === "Q2")

function shuffleSamples() {
  visibleSamples.value = [...samples.value].sort(() => Math.random() - 0.5).slice(0, 4)
}

if (!clientMode) {
  getSampleQuestions().then(({ data }) => {
    samples.value = data.items
    question.value = data.items[0] || ""
    shuffleSamples()
  }).catch(error => ElMessage.error(errorText(error)))
}

async function ask(text = question.value) {
  if (busy.value || actionBusy.value) return
  text = text.trim()
  if (!text) {
    ElMessage.warning("请输入业务问题")
    return
  }
  const previousContext = answer.value?.client?.context
  // 每次提问重置上一次的编辑、追问和分派状态，再加载新的匹配结果。
  question.value = text
  busy.value = true
  done.value = ""
  notice.value = ""
  editing.value = false
  editingIndex.value = -1
  doneIndex.value = -1
  follows.value = []
  followEditingIndex.value = -1
  followDoneIndex.value = -1
  assignVisible.value = false
  supplementText.value = ""
  generatedSupplement.value = ""
  selectedRecipients.value = ["福建 陈工（外贸）"]
  selectedExperts.value = []
  expertGroups.value = []
  try {
    answer.value = (clientMode ? await askClient(text, previousContext) : await askQuestion(text, props.role)).data
    if (clientMode) notice.value = answer.value.client?.clarification || answer.value.client?.notice || ""
    if (answer.value.kind === "none") assignVisible.value = true
    selectedPoints.value = []
    answerText.value = answer.value.kind === "similar" ? answer.value.matchedUnit?.content || "" : ""
    if (answer.value.kind === "generated") selectedPoints.value = answer.value.answer?.points.map((_, index) => index) || []
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    busy.value = false
  }
}

function resetQuestion() {
  answer.value = undefined
  question.value = samples.value[0] || ""
  followQuestion.value = ""
  follows.value = []
  assignVisible.value = false
  done.value = ""
  notice.value = ""
}

async function act(action: QaActionInput["action"], content?: string, unitId?: string, index = -1, questionOverride?: string) {
  // 采用、修订、确认、反馈与分派共用问答动作接口；有数据变更时通知父页。
  if (!answer.value || actionBusy.value) return false
  const labels = { adopt: "采用已有答案", revise: "保存新版本并采用", confirm: "确认入库", good: "提交有帮助反馈", bad: "提交核查反馈", evaluate: "加入问答评测集", delegate: "发给所选人员补充" }
  if (!await confirmAction(labels[action], questionOverride || answer.value.question)) return false
  actionBusy.value = true
  try {
    const response = await runQaAction({
      role: props.role,
      question: questionOverride || answer.value.question,
      action,
      unitId: unitId || answer.value.matchedUnit?.id || answer.value.references[0]?.id,
      content: action === "revise" || action === "confirm" ? content ?? answerText.value : action === "delegate" ? supplementText.value : undefined,
      referenceIds: answer.value.references.map(item => item.id),
      recipients: action === "delegate" ? clientMode ? [{ name: clientRecipient.value.trim(), role: "fj" }] : delegationRecipients.value : undefined
    })
    done.value = action === "delegate" ? `已发给「${selectedRecipients.value.join("、")}」补充` : ({ adopt: "已采用已有答案", revise: "已保存新版本并采用", confirm: "已确认入库，并加入评测集", good: "已记录有帮助", bad: "已提交运营组核查", evaluate: "已加入问答评测集" })[action]
    if (clientMode) {
      const data = response.data as { state?: string, id?: string }
      done.value = action === "adopt" ? "已采用答案" : action === "revise" ? "已提交修订审核，原答案在通过前继续有效" : action === "confirm" ? "问答对已提交审核" : "反馈已提交"
      if (data.id) done.value += `，请保存编号：${data.id}`
    }
    ElMessage.success(done.value)
    if (["adopt", "revise", "confirm", "good", "evaluate", "delegate"].includes(action)) emit("changed")
    if (action === "revise") editing.value = false
    if (index >= 0) doneIndex.value = index
    if (action === "confirm") assignVisible.value = false
    return true
  } catch (error) {
    ElMessage.error(errorText(error))
    return false
  } finally {
    actionBusy.value = false
  }
}

function toggleRecipient(name: string) {
  selectedRecipients.value = selectedRecipients.value.includes(name) ? selectedRecipients.value.filter(item => item !== name) : [...selectedRecipients.value, name]
}

function openExpertPicker() {
  selectedExperts.value = []
  expertGroups.value = []
  expertQuery.value = ""
  expertPicker.value = true
}

function toggleExpertGroup(province: string) {
  expertGroups.value = expertGroups.value.includes(province) ? expertGroups.value.filter(item => item !== province) : [...expertGroups.value, province]
}

function toggleExpert(name: string) {
  selectedExperts.value = selectedExperts.value.includes(name) ? selectedExperts.value.filter(item => item !== name) : [...selectedExperts.value, name]
}

function confirmExpertSelection() {
  // 将专家组展开为专家姓名，与单选专家去重后加入补充人名单。
  if (!pickedExpertNames.value.length) {
    ElMessage.warning("请至少选择一位专家或勾选一个专家组")
    return
  }
  const names = pickedExpertNames.value.map((name) => {
    const expert = experts.find(item => item.name === name)
    return expert?.province === "通用库" ? `柔性专家 ${name}` : `${expert?.province || "柔性专家"} ${name}`
  })
  selectedRecipients.value = [...new Set([...selectedRecipients.value, ...names])]
  expertPicker.value = false
}

function askFollow() {
  // 原型中的特定相似问答提供本地追问示例，不会发起新的问答请求。
  if (!followQuestion.value.trim() || answer.value?.matchedUnit?.id !== "Q2") return
  const base = follows.value.at(-1)?.content || answer.value.matchedUnit.content
  const addition = /3\s*月|三月/.test(followQuestion.value) ? "今年 3 月福建空调负荷占比约 34%，气温每升高 1℃ 居民用电 +4.2%。" : "可结合本地气温弹性细化，福建每升高 1℃ 居民用电 +4.2%。"
  follows.value.push({ question: followQuestion.value.trim(), content: `${base}\n${addition}`, selected: "follow" })
  followQuestion.value = ""
}

async function actFollow(action: "confirm" | "revise", index: number) {
  const follow = follows.value[index]
  const selectedQuestion = follow.selected === "original" ? answer.value?.question || follow.question : follow.question
  if (!await act(action, action === "revise" ? followDraft.value : follow.content, answer.value?.matchedUnit?.id, index, selectedQuestion)) return
  if (action === "revise") follows.value[index].content = followDraft.value
  followEditingIndex.value = -1
  followDoneIndex.value = index
}

async function rejectSimilar() {
  // 用户判定相似答案不适用后，切换到带引用的候选生成回答。
  if (!answer.value) return
  if (clientMode) {
    if (busy.value) return
    busy.value = true
    try {
      answer.value = (await askClient(answer.value.question, answer.value.client?.context, "generate", answer.value.client?.filters)).data
      selectedPoints.value = answer.value.answer?.points.map((_, index) => index) || []
    } catch (error) {
      ElMessage.error(errorText(error))
    } finally {
      busy.value = false
    }
    return
  }
  answer.value = { ...answer.value, kind: "generated", matchedUnit: undefined }
  selectedPoints.value = answer.value.answer?.points.map((_, index) => index) || []
  generatedSupplement.value = ""
  notice.value = "已标记原答案不适用，请核对下方带引用的候选回答"
}

async function citeKnowledge(unit: UnitView, index: number) {
  if (!await confirmAction("引用知识", unit.title)) return
  try {
    if (clientMode) {
      await navigator.clipboard.writeText(`${unit.title}（${unit.src}）`)
    } else {
      await runKnowledgeAction({ id: unit.id, role: props.role, action: "cite" })
      unit.cites += 1
    }
    doneIndex.value = index
    done.value = clientMode ? "已复制引用" : "已引用知识"
    assignVisible.value = false
    ElMessage.success(done.value)
    emit("changed")
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

function skipKnowledge(index: number) {
  if (!answer.value) return
  const remaining = similarAnswers.value.filter((_, itemIndex) => itemIndex !== index)
  if (remaining.length) {
    answer.value = { ...answer.value, matchedUnit: remaining[0], matchedUnits: remaining }
    return
  }
  answer.value = { kind: "none", question: answer.value.question, references: [] }
  assignVisible.value = true
}

async function requestKnowledgeAccess(unit: UnitView) {
  if (!await confirmAction("申请查看知识", unit.title)) return
  try {
    await runKnowledgeAction({ id: unit.id, role: props.role, action: "request-access" })
    ElMessage.success("已提交查看申请")
    await ask()
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}
</script>

<template>
  <!-- 提问、答案校核、专家补充和追问按回答类型逐步显示。 -->
  <div class="qa-page qa-bg" :class="{ asked: answer }">
    <div v-if="!answer" class="qa-hero">
      请问，您有什么问题？
    </div>
    <section class="qa-search">
      <div class="qa-query-row">
        <label class="qa-inputbox">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          <el-input v-if="followMode" v-model="followQuestion" placeholder="输入追问，例如：今年3月份相关数据是多少？" @keyup.enter="askFollow" />
          <el-input v-else v-model="question" placeholder="请输入业务问题" @keyup.enter="ask()" />
        </label>
        <el-button class="qa-go" type="primary" :loading="busy" @click="followMode ? askFollow() : ask()">
          提问
        </el-button>
        <el-button v-if="answer" class="qa-reask" @click="resetQuestion">
          重新提问
        </el-button>
      </div>
      <div class="qa-steps">
        <template v-for="(step, index) in steps" :key="step">
          <span :class="{ done: index < stepIndex, current: index === stepIndex }">{{ step }}</span><b v-if="index < steps.length - 1">→</b>
        </template>
      </div>
    </section>
    <template v-if="!answer">
      <div class="qa-rec-title">
        <span class="qa-rec-label">热点问题</span><button class="qa-shuffle" type="button" :disabled="clientMode" :title="clientMode ? '后端暂无热点问题接口' : undefined" @click="shuffleSamples">
          ↻ 换一换
        </button>
      </div>
      <div class="qa-rec-list">
        <button v-for="sample in visibleSamples" :key="sample" class="qa-sample" type="button" @click="ask(sample)">
          {{ sample }}
        </button>
      </div>
    </template>

    <div v-if="answer" class="kb-list answer-area">
      <div v-if="answer.kind === 'similar'" class="kb-list similar-list">
        <div class="similar-heading">
          <h3>{{ similarAnswers[0]?.type === '问答对' ? '找到相似的已有答案' : '找到相关知识' }}</h3><span class="kb-muted">请确认它能不能回答你这次的问题</span>
        </div><div v-for="(matched, index) in similarAnswers" :key="matched.id" class="kb-card similar-card">
          <div class="kb-card-head">
            <el-tag type="success">
              {{ clientMode ? `相似度 ${matched.client?.similarity ?? '—'}%` : matched.type === '问答对' ? `相似度 ${index === 0 ? matched.id === 'Q1' ? '93%' : matched.id === 'Q3' ? '88%' : '90%' : '76%'}` : '知识匹配' }}
            </el-tag><h4>{{ matched.title }}</h4>
          </div>
          <div class="kb-tags">
            <el-tag>{{ matched.lib }}库</el-tag><el-tag type="info">
              {{ matched.client?.status || qualityLabel(matched.lv) }}
            </el-tag><span class="kb-muted">已被采用 {{ matched.cites }} 次 · 最近更新 {{ matched.log.at(-1)?.[0] }}</span>
          </div>
          <p class="kb-pre">
            {{ matched.locked ? '内容需所属省份授权' : matched.content }}
          </p>
          <div v-if="matched.locked && matched.actions.includes('request-access')" class="kb-actions">
            <el-button @click="requestKnowledgeAccess(matched)">
              申请查看
            </el-button>
          </div>
          <template v-if="doneIndex !== index && !matched.locked && matched.type === '问答对'">
            <div v-if="!editing || editingIndex !== index" class="kb-actions">
              <el-button type="primary" @click="act('adopt', undefined, matched.id, index)">
                适用，直接采用
              </el-button>
              <el-button @click="editing = true; editingIndex = index; answerText = matched.content">
                需要修改后采用
              </el-button>
              <el-button @click="rejectSimilar">
                不适用
              </el-button>
            </div>
            <div v-else>
              <el-input v-model="answerText" type="textarea" :rows="5" />
              <div class="kb-actions">
                <el-button type="primary" :disabled="!answerText.trim()" @click="act('revise', answerText, matched.id, index)">
                  {{ clientMode ? '提交修订审核' : '保存新版本并采用' }}
                </el-button><el-button @click="editing = false">
                  取消
                </el-button>
              </div>
            </div>
          </template>
          <div v-else-if="doneIndex !== index && !matched.locked" class="kb-actions">
            <el-button v-if="matched.actions.includes('cite')" type="primary" @click="citeKnowledge(matched, index)">
              适用，引用知识
            </el-button>
            <el-button @click="assignVisible = true">
              转给他人补充
            </el-button>
            <el-button @click="skipKnowledge(index)">
              不适用
            </el-button>
          </div>
          <span v-else-if="doneIndex === index" class="kb-done">{{ done }}</span>
        </div><div v-for="(follow, index) in follows" :key="index" class="kb-card follow-card">
          <div class="kb-card-head">
            <el-tag>追问</el-tag><strong>问题：{{ answer.matchedUnit?.title }}</strong>
          </div><div class="follow-question">
            追问：{{ follow.question }}
          </div><el-radio-group v-if="followDoneIndex !== index" v-model="follow.selected" class="follow-choice">
            <el-radio value="original">
              采用原问题：{{ answer.question }}
            </el-radio><el-radio value="follow">
              采用追问：{{ follow.question }}
            </el-radio>
          </el-radio-group><el-input v-if="followEditingIndex === index" v-model="followDraft" type="textarea" :rows="4" /><p v-else class="kb-pre">
            {{ follow.content }}
          </p><div v-if="followDoneIndex !== index" class="kb-actions">
            <template v-if="followEditingIndex === index">
              <el-button type="primary" :disabled="!followDraft.trim()" @click="actFollow('revise', index)">
                修改回答
              </el-button><el-button @click="followEditingIndex = -1">
                取消
              </el-button>
            </template><template v-else>
              <el-button type="primary" @click="actFollow('confirm', index)">
                生成问答对
              </el-button><el-button @click="followEditingIndex = index; followDraft = follow.content">
                需要修改后采用
              </el-button><el-button @click="rejectSimilar">
                不适用
              </el-button>
            </template>
          </div><span v-else class="kb-done">{{ done }}</span>
        </div>
      </div>

      <div v-if="answer.kind === 'generated' && answer.answer && !assignVisible" class="qa-columns">
        <section class="kb-card generated-panel">
          <div class="kb-card-head">
            <h3>没有现成答案，根据知识库生成的回答</h3><el-tag type="warning">
              待业务确认
            </el-tag>
          </div>
          <el-checkbox-group v-model="selectedPoints">
            <div v-for="(point, index) in answer.answer.points" :key="index" class="answer-point">
              <el-checkbox :value="index" /><b>{{ index + 1 }}</b><span>{{ point[0] }}</span><small>{{ point[1] }}</small>
            </div>
          </el-checkbox-group>
          <div v-if="clientMode" class="kb-actions">
            <el-button type="primary" :disabled="actionBusy || !clientCanSave" @click="act('confirm', [...answer!.answer!.points.filter((_, index) => selectedPoints.includes(index)).map(point => point[0]), generatedSupplement].filter(Boolean).join('\n'))">
              生成问答对
            </el-button><el-button :disabled="actionBusy" @click="act('bad')">
              回答有误
            </el-button>
          </div><div class="answer-edit">
            <p>业务补充 / 修正</p><el-input v-model="generatedSupplement" type="textarea" :rows="3" placeholder="补充答复要点、最新情况或口径说明" /><div class="kb-actions">
              <el-button @click="assignVisible = true">
                转给他人补充
              </el-button>
            </div>
          </div>
        </section>
        <aside class="kb-card refs-card">
          <h3>引用出处</h3><div v-for="(unit, index) in answer.references" :key="unit.id" class="reference-row">
            <div>
              <b>[{{ index + 1 }}]</b><el-tag size="small">
                {{ unit.type }}
              </el-tag><el-tag size="small" type="info">
                {{ unit.lib }}库
              </el-tag><el-tag size="small" type="success">
                {{ unit.client?.status || qualityLabel(unit.lv) }}
              </el-tag>
            </div><span>{{ unit.title }}</span><small>{{ unit.src }}</small><el-button v-if="clientMode && unit.client?.citations?.some(item => item.download_url && item.can_download !== false)" link @click="downloadCitation(unit).catch(error => ElMessage.error(error.message))">
              下载引用原件
            </el-button>
          </div>
        </aside>
      </div>

      <div v-if="assignVisible" class="qa-columns">
        <section class="kb-card supplement-panel">
          <h3>{{ answer.kind === 'none' ? '库里没有找到足够依据，需要补充回答' : '选择转发人补充' }}</h3>
          <p v-if="answer.kind === 'none'" class="kb-muted">
            不编答案。你可以发给更了解情况的同事、柔性专家补充；补充后将由你确认是否入库。
          </p>
          <div v-if="answer.kind === 'generated' && answer.answer" class="supplement-reference">
            <strong>问题：{{ answer.question }}</strong><p class="kb-muted">
              以下是问题参考
            </p><div v-for="(point, index) in answer.answer.points" :key="index" class="supplement-point">
              <span>{{ selectedPoints.includes(index) ? '✓' : '' }}</span>{{ point[0] }}<small>引用 {{ point[1] }}</small>
            </div>
          </div>
          <div class="recipient-row">
            <span>选择补充人：</span><el-input v-if="clientMode" v-model="clientRecipient" maxlength="40" placeholder="填写一位平台补充人姓名" style="width:240px" /><el-button v-for="name in clientMode ? [] : recipientOptions" :key="name" size="small" :type="selectedRecipients.includes(name) ? 'primary' : 'default'" @click="toggleRecipient(name)">
              {{ name }}
            </el-button><el-button size="small" :disabled="clientMode" @click="openExpertPicker">
              选择+
            </el-button>
          </div>
          <label class="supplement-label">业务补充 / 修正<el-input v-model="supplementText" type="textarea" :rows="4" placeholder="填写需要补充或回答的问题（可不填）" /></label>
          <div class="kb-actions">
            <el-button v-if="!done" :disabled="actionBusy || (clientMode ? !clientRecipient.trim() : !selectedRecipients.length)" @click="act('delegate')">
              发给所选人员补充
            </el-button><span v-else class="kb-done">{{ done }}</span>
          </div>
        </section>
        <aside v-if="answer.references.length" class="kb-card refs-card">
          <h3>引用出处</h3><div v-for="(unit, index) in answer.references" :key="unit.id" class="reference-row">
            <div>
              <b>[{{ index + 1 }}]</b><el-tag size="small">
                {{ unit.type }}
              </el-tag><el-tag size="small" type="info">
                {{ unit.lib }}库
              </el-tag><el-tag size="small" type="success">
                {{ unit.client?.status || qualityLabel(unit.lv) }}
              </el-tag>
            </div><span>{{ unit.title }}</span><small>{{ unit.src }}</small><el-button v-if="clientMode && unit.client?.citations?.some(item => item.download_url && item.can_download !== false)" link @click="downloadCitation(unit).catch(error => ElMessage.error(error.message))">
              下载引用原件
            </el-button>
          </div>
        </aside>
      </div>
      <el-alert v-if="notice" :title="notice" type="success" :closable="false" />
    </div>
    <el-dialog v-model="expertPicker" class="qa-expert-dialog" title="选择补充专家" width="560px">
      <div class="expert-picker-body">
        <div>
          <div class="expert-section-title">
            专家组（勾选后发送给全组专家）
          </div><div class="expert-group-list">
            <button v-for="province in ['福建', '蒙东', '江苏', '通用库']" :key="province" type="button" class="expert-group" :class="{ active: expertGroups.includes(province) }" @click="toggleExpertGroup(province)">
              <span>{{ expertGroups.includes(province) ? '✓' : '' }}</span>{{ province }}（{{ experts.filter(item => item.province === province).length }} 位）
            </button>
          </div>
        </div>
        <div>
          <div class="expert-section-title">
            搜索专家（指定某位专家）
          </div><el-input v-model="expertQuery" placeholder="搜索专家姓名或专长" clearable />
        </div>
        <div>
          <div class="expert-section-title">
            选择专家（可多选）
          </div><div class="expert-candidate-list">
            <button v-for="expert in visibleExperts" :key="expert.name" type="button" class="expert-candidate" :class="{ active: pickedExpertNames.includes(expert.name) }" @click="toggleExpert(expert.name)">
              <span class="expert-check">{{ pickedExpertNames.includes(expert.name) ? '✓' : '' }}</span><span><strong>{{ expert.name }}</strong><small>{{ expert.speciality }}</small><em>{{ expert.province }} · 近一年认证 {{ expert.count }} 条 · 命中率 {{ expert.hit }}</em></span>
            </button><span v-if="!visibleExperts.length" class="kb-muted">没有匹配专家，可清空搜索</span>
          </div>
        </div>
        <div class="expert-selected">
          {{ pickedExpertNames.length ? `已选 ${pickedExpertNames.length} 位：${pickedExpertNames.join('、')}` : '尚未选择专家' }}
        </div>
      </div>
      <template #footer>
        <el-button @click="expertPicker = false">
          取消
        </el-button><el-button type="primary" :disabled="!pickedExpertNames.length" @click="confirmExpertSelection">
          确认选择
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.qa-page {
  color: var(--kb-ink);
}
.qa-bg {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 100%;
  margin: -18px 0 -14px;
  padding: 40px 20px 40px;
  overflow: hidden;
  background: transparent;
}
.qa-bg::before,
.qa-bg::after {
  content: "";
  position: absolute;
  pointer-events: none;
  border-radius: 50%;
  filter: blur(28px);
}
.qa-bg::before {
  left: -12%;
  top: 20%;
  width: 70%;
  height: 42%;
  background: rgb(255 255 255 / 50%);
  transform: rotate(-16deg);
}
.qa-bg::after {
  right: -10%;
  bottom: -12%;
  width: 58%;
  height: 42%;
  background: rgb(191 219 254 / 22%);
  filter: blur(34px);
}
.qa-bg > * {
  position: relative;
  z-index: 1;
}
.qa-hero {
  margin: 4px 0 44px;
  color: #1e3a5f;
  font-size: 23px;
  font-weight: 700;
  letter-spacing: 0.5px;
  text-align: center;
}
.qa-search {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 75%;
  min-width: 560px;
  box-sizing: border-box;
  margin: 0 auto;
  padding: 12px 16px 14px;
  border: 1px solid rgb(255 255 255 / 90%);
  border-radius: 14px;
  background: rgb(255 255 255 / 94%);
  box-shadow: 0 8px 24px rgb(58 104 165 / 7%);
}
.qa-query-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: nowrap;
}
.qa-inputbox {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 8px;
  height: 44px;
  box-sizing: border-box;
  padding: 0 14px;
  border: 1px solid #e5edf9;
  border-radius: 9px;
  background: #f6f9fe;
}
.qa-inputbox svg {
  width: 16px;
  height: 16px;
  flex: none;
  color: #94a3b8;
}
.qa-inputbox :deep(.kb-input),
.qa-inputbox :deep(.kb-input__wrapper) {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  box-shadow: none;
  background: transparent;
}
.qa-inputbox :deep(.kb-input__inner) {
  height: 100%;
  color: #17212e;
  font-size: 14px;
}
.qa-inputbox :deep(.kb-input__inner::placeholder) {
  color: #98a6b8;
}
.qa-go {
  height: 44px;
  padding: 0 22px;
  border: 0;
  border-radius: 9px;
  background: linear-gradient(135deg, #2f6fe4 0%, #3d95f2 100%);
  box-shadow: 0 3px 10px rgb(47 111 228 / 16%);
  font-size: 14px;
  font-weight: 600;
}
.qa-reask {
  height: 44px;
  padding: 0 16px;
  border: 1px solid #d9e5f5;
  border-radius: 9px;
  background: rgb(255 255 255 / 80%);
  color: #42629a;
  font-size: 13px;
}
.qa-steps {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  padding-top: 2px;
  color: #56616f;
  font-size: 12px;
}
.qa-steps span {
  padding: 2px 10px;
  border-radius: 10px;
  background: #f4f6f9;
  color: #56616f;
}
.qa-steps span.done {
  background: #e7f6ec;
  color: #1b6b36;
}
.qa-steps span.current {
  background: #1f4fc4;
  color: #fff;
  font-weight: 600;
}
.qa-steps b {
  color: #a0a9b6;
  font-weight: 400;
}
.qa-rec-title {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 75%;
  min-width: 560px;
  box-sizing: border-box;
  margin: 22px auto 8px;
}
.qa-rec-label {
  color: #1f2d3d;
  font-size: 17px;
  font-weight: 700;
}
.qa-shuffle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 4px;
  border: 0;
  background: transparent;
  color: #4a90e2;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
}
.qa-rec-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 28px;
  width: 75%;
  min-width: 560px;
  box-sizing: border-box;
  margin: 0 auto;
}
.qa-sample {
  all: unset;
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  padding: 5px 0;
  color: #4b5563;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
}
.qa-sample::before {
  content: "";
  width: 4px;
  height: 4px;
  flex: none;
  border-radius: 50%;
  background: #94a3b8;
}
.qa-sample:hover {
  color: #2563eb;
}
.qa-bg.asked {
  padding-top: 40px;
}
.qa-bg.asked .qa-search {
  width: 100%;
  min-width: 0;
  margin-bottom: 20px;
}
.qa-bg.asked .answer-area {
  overflow-y: auto;
}
@media (max-width: 820px) {
  .qa-bg {
    margin: -12px 0 -18px;
    padding-right: 14px;
    padding-left: 14px;
  }
  .qa-search,
  .qa-rec-title,
  .qa-rec-list {
    width: 100%;
    min-width: 0;
  }
  .qa-query-row {
    flex-wrap: wrap;
  }
  .qa-inputbox {
    flex-basis: 100%;
  }
  .qa-rec-list {
    grid-template-columns: 1fr;
  }
}
.answer-area {
  margin-top: 16px;
}
.similar-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.similar-heading h3 {
  margin: 0;
  font-size: 16px;
}
.similar-card {
  border-left: 4px solid #5b2e9c;
}
.similar-card h4 {
  margin: 0;
  font-size: 14px;
}
.kb-done {
  color: #1b6b36;
  font-size: 13px;
  font-weight: 600;
}
.follow-card {
  border-left: 4px solid #1f4fc4;
}
.follow-question {
  padding-left: 48px;
  color: #3a4655;
  font-size: 14px;
  font-weight: 600;
}
.qa-columns {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
}
.qa-columns > section {
  flex: 999 1 480px;
  min-width: 0;
}
.qa-columns > aside {
  flex: 1 1 300px;
}
.qa-columns h3 {
  margin: 0 0 10px;
  font-size: 16px;
}
.answer-point {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 7px 0;
  border-bottom: 1px solid #edf0f4;
  font-size: 14px;
  line-height: 1.7;
}
.answer-point > b {
  color: #1f4fc4;
}
.answer-point > span {
  flex: 1;
}
.answer-point small {
  color: #56616f;
  font-size: 12px;
  white-space: nowrap;
}
.answer-point :deep(.kb-checkbox) {
  height: 24px;
  margin: 0;
}
.answer-point :deep(.kb-checkbox__label) {
  display: none;
}
.answer-edit p {
  margin: 10px 0 6px;
  font-size: 13px;
  font-weight: 600;
}
.answer-edit .kb-actions {
  margin-top: 10px;
}
.refs-card .reference-row {
  padding: 8px 0;
  border-bottom: 1px solid #edf0f4;
  font-size: 13px;
}
.reference-row div {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.reference-row > span {
  display: block;
  margin-top: 4px;
}
.reference-row small {
  display: block;
  margin-top: 2px;
  color: #56616f;
}
.supplement-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-left: 4px solid #f0a040;
}
.supplement-panel h3,
.supplement-panel p {
  margin: 0;
}
.supplement-reference {
  padding-bottom: 8px;
  border-bottom: 1px solid #e3e7ed;
  font-size: 14px;
}
.supplement-reference .kb-muted {
  margin-top: 6px;
  font-size: 13px;
}
.supplement-point {
  display: flex;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px solid #edf0f4;
  font-size: 13px;
  line-height: 1.7;
}
.supplement-point > span {
  flex: 0 0 16px;
  height: 16px;
  border: 1px solid #a0a9b6;
  border-radius: 3px;
  color: #fff;
  font-size: 12px;
  line-height: 14px;
  text-align: center;
}
.supplement-point > span:not(:empty) {
  border-color: #1f4fc4;
  background: #1f4fc4;
}
.supplement-point small {
  margin-left: auto;
  color: #56616f;
  white-space: nowrap;
}
.recipient-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
}
.recipient-row :deep(.kb-button) {
  margin: 0;
}
.supplement-label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
}
.expert-picker-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 64vh;
  overflow-y: auto;
}
.expert-section-title {
  margin-bottom: 8px;
  color: #56616f;
  font-size: 13px;
}
.expert-group-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.expert-group,
.expert-candidate {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid #e3e7ed;
  background: #fff;
  color: #3a4655;
  cursor: pointer;
}
.expert-group {
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 12px;
}
.expert-group > span,
.expert-check {
  width: 16px;
  height: 16px;
  border: 1px solid #a0a9b6;
  border-radius: 4px;
  color: #fff;
  line-height: 14px;
  text-align: center;
}
.expert-group.active,
.expert-candidate.active {
  border-color: #1f4fc4;
  background: #eef3ff;
  color: #1f4fc4;
}
.expert-group.active > span,
.expert-candidate.active .expert-check {
  border-color: #1f4fc4;
  background: #1f4fc4;
}
.expert-candidate-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.expert-candidate {
  width: 100%;
  padding: 10px 12px;
  border-radius: 10px;
  text-align: left;
}
.expert-candidate > span:last-child {
  flex: 1;
}
.expert-candidate strong {
  font-size: 13px;
}
.expert-candidate small {
  margin-left: 8px;
  color: #56616f;
  font-size: 12px;
}
.expert-candidate em {
  display: block;
  margin-top: 3px;
  color: #8e99a8;
  font-size: 11px;
  font-style: normal;
}
.expert-selected {
  color: #1f4fc4;
  font-size: 12px;
  font-weight: 600;
}
</style>
