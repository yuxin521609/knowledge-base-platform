<script setup lang="ts">
import type { Feedback } from "./types"
import { confirmAction } from "../confirm"
import { confirmFeedback, getFeedback, replyFeedback } from "./api"
import { hostIdentity } from "./display"
import { errorText } from "./http"
import ClientQaPair from "./QaPair.vue"

const props = defineProps<{
  id: string
}>()
const record = ref<Feedback>()
const busy = ref(false)
const issue = ref("")
const reviewer = ref(hostIdentity().name)
const resolution = ref("")
const cards = ref("")
const pairId = ref("")
const identity = hostIdentity()
const writable = !identity.unknownRole && identity.role !== "admin"
async function refresh() {
  record.value = await getFeedback(props.id)
  cards.value = record.value.cards?.join("\n") || ""
  if (record.value.qa_pair_id)
    pairId.value = record.value.qa_pair_id
}
async function load() {
  busy.value = true
  issue.value = ""
  pairId.value = ""
  try {
    await refresh()
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    busy.value = false
  }
}
async function act(action: "reply" | "confirm") {
  if (busy.value || !record.value || !writable)
    return
  if (!reviewer.value.trim()) {
    ElMessage.warning("请填写平台核实的本人姓名")
    return
  }
  const ids = cards.value.split(/\s+/).filter(Boolean)
  if (action === "confirm" && (!ids.length || ids.length > 20 || ids.some(id => !/^card_[0-9a-f]{64}$/.test(id)))) {
    ElMessage.warning("确认补充至少需要1张、最多20张有效已发布卡片")
    return
  }
  if (action === "reply" && !resolution.value.trim()) {
    ElMessage.warning("请填写补充回复")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    if (!await confirmAction(action === "reply" ? "回复反馈" : "确认补充并提交问答对审核", record.value.question))
      return
    if (action === "reply")
      await replyFeedback(props.id, { reviewer: reviewer.value.trim(), resolution: resolution.value.trim() })
    else
      pairId.value = (await confirmFeedback(props.id, { author: reviewer.value.trim(), cards: ids })).id
    await refresh()
    ElMessage.success(action === "reply" ? "已回复反馈" : "补充已提交问答对，请查看实际审核状态")
  } catch (error) {
    issue.value = errorText(error)
    try {
      await refresh()
    } catch { /* 保留原错误 */ }
  } finally {
    busy.value = false
  }
}
watch(() => props.id, load, { immediate: true })
</script>

<template>
  <div v-loading="busy" class="client-record-panel">
    <el-alert v-if="issue" :title="issue" type="error" :closable="false" /><template v-if="record">
      <h3>{{ record.question }}</h3><p>状态：{{ ({ pending: '待处理', closed: '已回复' } as Record<string, string>)[record.state] || record.state }}</p><p>提交人：{{ record.author || '未提供' }} · 补充人：{{ record.assignee || '未指派' }}</p><p class="client-pre">
        {{ record.answer }}
      </p><p v-if="record.note">
        说明：{{ record.note }}
      </p><p v-if="record.resolution" class="client-evidence">
        回复：{{ record.resolution }}
      </p><div class="client-form">
        <label>本人姓名<el-input v-model="reviewer" maxlength="40" placeholder="由平台核实，不能冒用他人" /></label><template v-if="writable && record.state === 'pending'">
          <label>补充回复<el-input v-model="resolution" type="textarea" maxlength="500" show-word-limit :rows="4" /></label><el-button type="primary" :disabled="busy" @click="act('reply')">
            提交回复
          </el-button>
        </template><template v-if="writable && record.state === 'closed' && record.assignee && !record.qa_pair_id">
          <label>引用卡片编号<el-input v-model="cards" type="textarea" :rows="3" placeholder="每行一张有效已发布卡片编号" /></label><el-button type="primary" :disabled="busy" @click="act('confirm')">
            原发起人确认补充
          </el-button>
        </template>
      </div><ClientQaPair v-if="pairId" :id="pairId" />
    </template>
  </div>
</template>
