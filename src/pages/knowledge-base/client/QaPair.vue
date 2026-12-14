<script setup lang="ts">
import type { QaPair } from "./types"
import { confirmAction } from "../confirm"
import { getQaPair, reviewQaPair } from "./api"
import { dateTime, hostIdentity, libraryName } from "./display"
import { errorText } from "./http"

const props = defineProps<{
  id: string
}>()
const pair = ref<QaPair>()
const busy = ref(false)
const issue = ref("")
const reviewer = ref(hostIdentity().name)
const note = ref("")
const identity = hostIdentity()
const statuses: Record<string, string> = { pending: "待审核", approved: "已通过", rejected: "已退回" }
const canReview = computed(() => !!pair.value && Object.hasOwn(statuses, pair.value.state) && (pair.value.library === "common" ? identity.role === "hq" : identity.role === "province"))
async function refresh() {
  pair.value = await getQaPair(props.id)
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
  }
}
async function decide(decision: "approved" | "rejected") {
  if (busy.value || !pair.value)
    return
  if (!reviewer.value.trim()) {
    ElMessage.warning("请填写平台核实的审核人姓名")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    const before = JSON.stringify([pair.value.updated, pair.value.pending_revision])
    await refresh()
    if (JSON.stringify([pair.value.updated, pair.value.pending_revision]) !== before) {
      ElMessage.warning("问答对已变化，请检查最新版本后重新操作")
      return
    }
    if (!await confirmAction(decision === "approved" ? "审核通过问答对" : "退回问答对", pair.value.question))
      return
    const revision = pair.value.pending_revision?.revision
    await reviewQaPair(props.id, { reviewer: reviewer.value.trim(), decision, ...(note.value ? { note: note.value } : {}), ...(revision ? { revision } : {}) })
    await refresh()
    ElMessage.success("审核已提交，状态已刷新")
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
    <el-alert v-if="issue" :title="issue" type="error" :closable="false" /><template v-if="pair">
      <div class="client-card-head">
        <h3>{{ pair.question }}</h3><el-tag>{{ statuses[pair.state] || pair.state }}</el-tag><span>{{ libraryName(pair.library) }} · 版本 {{ pair.revision || 1 }}</span>
      </div><p class="client-pre">
        {{ pair.answer }}
      </p><p class="client-notice">
        编号：{{ pair.id }} · 更新：{{ dateTime(pair.updated) }}
      </p><p v-if="pair.note">
        审核意见：{{ pair.note }}
      </p><div v-if="pair.pending_revision" class="client-evidence">
        <h4>待审修订 · 版本 {{ pair.pending_revision.revision }}</h4><p class="client-pre">
          {{ pair.pending_revision.answer }}
        </p><p>提交人：{{ pair.pending_revision.author }}</p>
      </div><div v-if="canReview && (pair.state === 'pending' || pair.pending_revision)" class="client-form">
        <label>审核人<el-input v-model="reviewer" maxlength="40" /></label><label>审核意见<el-input v-model="note" type="textarea" maxlength="300" /></label><div class="client-actions">
          <el-button type="primary" :disabled="busy" @click="decide('approved')">
            通过{{ pair.pending_revision ? '修订' : '' }}
          </el-button><el-button :disabled="busy" @click="decide('rejected')">
            退回{{ pair.pending_revision ? '修订' : '' }}
          </el-button>
        </div>
      </div><details v-if="pair.versions?.length">
        <summary>历史版本</summary><div v-for="version in pair.versions" :key="version.revision" class="client-evidence">
          版本 {{ version.revision }} · {{ dateTime(version.updated) }}<p class="client-pre">
            {{ version.answer }}
          </p>
        </div>
      </details><p class="client-notice">
        有效引用卡片：{{ pair.cards?.join('、') || '未提供' }}
      </p><p class="client-notice">
        接口返回评测样本 {{ pair.evaluation_cases?.length || 0 }} 条；没有独立加入评测集接口。
      </p>
    </template>
  </div>
</template>
