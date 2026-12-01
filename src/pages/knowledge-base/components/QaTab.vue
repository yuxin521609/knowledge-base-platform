<script lang="ts" setup>
import type { QaActionInput, QaResult, RoleCode } from "../types"
import { askQuestion, getSampleQuestions, runQaAction } from "../api"
import { qualityLabel } from "../constants"

const props = defineProps<{ role: RoleCode }>()
const emit = defineEmits<{ changed: [] }>()

const question = ref("")
const samples = ref<string[]>([])
const answer = ref<QaResult>()
const busy = ref(false)
const done = ref("")
const editing = ref(false)
const answerText = ref("")
const assignVisible = ref(false)
const assignee = ref<RoleCode>("ex")

getSampleQuestions().then(({ data }) => {
  samples.value = data
  question.value = data[0] || ""
})

async function ask(text = question.value) {
  question.value = text
  busy.value = true
  done.value = ""
  editing.value = false
  try {
    answer.value = (await askQuestion(text, props.role)).data
    answerText.value = answer.value.kind === "similar"
      ? answer.value.matchedUnit?.content || ""
      : answer.value.answer?.points.map(point => point[0]).join("\n") || ""
  } catch (error) { ElMessage.error((error as Error).message) } finally { busy.value = false }
}

async function act(action: QaActionInput["action"]) {
  if (!answer.value) return
  try {
    await runQaAction({
      role: props.role,
      question: answer.value.question,
      action,
      unitId: answer.value.matchedUnit?.id || answer.value.references[0]?.id,
      content: action === "revise" || action === "confirm" ? answerText.value : undefined,
      referenceIds: answer.value.references.map(item => item.id),
      assignee: action === "delegate" ? assignee.value : undefined
    })
    done.value = ({ adopt: "已采用已有答案", revise: "已保存新版本并采用", confirm: "已确认入库，并加入评测集", good: "已记录有帮助", bad: "已提交运营组核查", evaluate: "已加入问答评测集", delegate: "已转待补充问题库" })[action]
    ElMessage.success(done.value)
    if (["adopt", "revise", "confirm", "good", "evaluate"].includes(action)) emit("changed")
    if (action === "revise") editing.value = false
    if (action === "delegate") assignVisible.value = false
  } catch (error) { ElMessage.error((error as Error).message) }
}

function rejectSimilar() {
  if (!answer.value) return
  answer.value = { ...answer.value, kind: "generated", matchedUnit: undefined }
  done.value = "已标记原答案不适用，请核对下方带引用的候选回答"
}
</script>

<template>
  <div>
    <div class="kb-toolbar"><span class="kb-toolbar-title">智能问答</span><span class="kb-muted">已有答案优先；生成回答必须带引用依据</span></div>
    <div class="kb-card">
      <el-input v-model="question" type="textarea" :rows="2" placeholder="请输入业务问题" @keyup.ctrl.enter="ask()" />
      <div class="kb-actions"><el-button type="primary" :loading="busy" @click="ask()">提问</el-button><span class="kb-muted">示例问题：</span></div>
      <div class="kb-tags sample-questions">
        <el-button v-for="sample in samples" :key="sample" link type="primary" @click="ask(sample)">{{ sample }}</el-button>
      </div>
    </div>

    <div v-if="answer" class="kb-list answer-area">
      <el-alert v-if="answer.kind === 'none'" title="依据不足" type="warning" description="知识库中没有足够依据，未生成结论。问题已进入待补充范围。" show-icon :closable="false" />

      <div v-if="answer.kind === 'similar' && answer.matchedUnit" class="kb-card">
        <div class="kb-card-head"><h3>相似已有答案</h3><el-tag type="success">匹配已有问答对</el-tag></div>
        <div class="kb-tags"><el-tag>{{ answer.matchedUnit.lib }}库</el-tag><el-tag type="info">{{ qualityLabel(answer.matchedUnit.lv) }}</el-tag><span class="kb-muted">被采用 {{ answer.matchedUnit.cites }} 次</span></div>
        <h4>{{ answer.matchedUnit.title }}</h4>
        <p class="kb-pre">{{ answer.matchedUnit.locked ? '内容需所属省份授权' : answer.matchedUnit.content }}</p>
        <template v-if="!done && !answer.matchedUnit.locked">
          <div v-if="!editing" class="kb-actions">
            <el-button type="primary" @click="act('adopt')">适用，直接采用</el-button>
            <el-button @click="editing = true">需要修改后采用</el-button>
            <el-button @click="rejectSimilar">不适用</el-button>
          </div>
          <div v-else>
            <el-input v-model="answerText" type="textarea" :rows="5" />
            <div class="kb-actions"><el-button type="primary" @click="act('revise')">保存新版本并采用</el-button><el-button @click="editing = false">取消</el-button></div>
          </div>
        </template>
      </div>

      <div v-if="answer.kind === 'generated' && answer.answer" class="kb-card">
        <div class="kb-card-head"><h3>根据知识库生成的回答</h3><el-tag type="warning">待业务确认</el-tag></div>
        <p class="kb-muted">{{ answer.answer.mode }}</p>
        <ol class="answer-points"><li v-for="(point, index) in answer.answer.points" :key="index">{{ point[0] }} <b>{{ point[1] }}</b></li></ol>
        <div class="kb-muted">引用依据</div>
        <div class="kb-list refs">
          <div v-for="(unit, index) in answer.references" :key="unit.id" class="reference-row">
            <b>[{{ index + 1 }}]</b><el-tag size="small">{{ unit.type }}</el-tag><span>{{ unit.title }}</span><span class="kb-muted">{{ unit.lib }}库 · {{ qualityLabel(unit.lv) }}</span>
          </div>
        </div>
        <div v-if="!done.includes('入库') && !done.includes('待补充')" class="answer-edit">
          <p class="kb-muted">业务补充或修正</p>
          <el-input v-model="answerText" type="textarea" :rows="5" />
          <div class="kb-actions"><el-button type="primary" @click="act('confirm')">确认，入库为问答对</el-button><el-button @click="assignVisible = true">我答不准，转给他人补充</el-button></div>
        </div>
        <div class="kb-actions"><el-button size="small" @click="act('good')">有帮助</el-button><el-button size="small" @click="act('bad')">没有帮助</el-button><el-button size="small" @click="act('evaluate')">加入问答评测集</el-button></div>
      </div>

      <div v-if="answer.kind === 'none'" class="kb-actions"><el-button @click="assignVisible = true">转给业务人员补充</el-button></div>
      <el-alert v-if="done" :title="done" type="success" :closable="false" />
    </div>
    <el-dialog v-model="assignVisible" title="转交补充" width="min(440px, 95vw)">
      <p class="kb-muted">选择补充人后，问题会进入对方的待办。</p>
      <el-select v-model="assignee" style="width: 100%"><el-option label="柔性专家 · 王教授" value="ex" /><el-option label="福建省分析专责" value="fj" /><el-option label="蒙东省分析专责" value="md" /></el-select>
      <template #footer><el-button @click="assignVisible = false">取消</el-button><el-button type="primary" @click="act('delegate')">发给所选人员补充</el-button></template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.sample-questions { margin-top: 10px; }
.answer-area { margin-top: 18px; }
.answer-points { line-height: 1.8; padding-left: 20px; }
.answer-points li { margin-bottom: 8px; }
.answer-points b { color: var(--el-color-primary); }
.refs { gap: 6px; margin: 10px 0; }
.reference-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.answer-edit { margin-top: 20px; }
</style>
