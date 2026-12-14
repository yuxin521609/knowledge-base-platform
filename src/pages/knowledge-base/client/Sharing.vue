<script setup lang="ts">
import type { Fact, Library, Sharing } from "./types"
import { confirmAction } from "../confirm"
import { applySharing, getLibrary, getSharing, reviewSharing } from "./api"
import { dateTime, hostIdentity, libraryName } from "./display"
import { errorText } from "./http"

const props = defineProps<{
  fact?: Fact
  library?: Library
}>()
const records = ref<Sharing[]>([])
const library = ref(props.library)
const scope = ref<"all" | "provinces">("all")
const provinces = ref<string[]>([])
const note = ref("")
const busy = ref(false)
const issue = ref("")
const identity = hostIdentity()
const stateLabel: Record<string, string> = { pending: "待总部审核", approved: "已通过", rejected: "已退回" }
const targets = computed(() => (library.value?.provinces || []).filter(item => item !== props.fact?.library))
async function refresh() {
  records.value = (await getSharing()).items
}
async function load() {
  busy.value = true
  try {
    await refresh()
    if (!library.value)
      library.value = await getLibrary()
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    busy.value = false
  }
}
async function submit() {
  if (busy.value || !props.fact?.id || identity.unknownRole)
    return
  if (scope.value === "provinces" && !provinces.value.length) {
    ElMessage.warning("请至少选择一个其他省份")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    if (!await confirmAction("申请共享", props.fact.title || props.fact.subject))
      return
    const record = await applySharing({ card_id: props.fact.id, scope: scope.value, ...(scope.value === "provinces" ? { provinces: provinces.value } : {}), ...(note.value ? { note: note.value } : {}) })
    ElMessage.success(`申请状态：${stateLabel[record.state] || record.state}`)
    await refresh()
  } catch (error) {
    issue.value = errorText(error)
    try {
      await refresh()
    } catch { /* 保留原操作的错误 */ }
  } finally {
    busy.value = false
  }
}
async function decide(record: Sharing, decision: "approved" | "rejected") {
  if (busy.value)
    return
  let reviewNote = ""
  if (decision === "rejected") {
    try {
      reviewNote = (await ElMessageBox.prompt("请填写退回原因", "审核共享", { inputValidator: value => !!value?.trim() || "退回原因必填", inputType: "textarea" })).value.trim()
    } catch {
      return
    }
  }
  busy.value = true
  issue.value = ""
  try {
    await refresh()
    const latest = records.value.find(item => item.id === record.id)
    if (!latest || latest.updated !== record.updated || latest.state !== "pending") {
      ElMessage.warning("申请状态已变化，请检查刷新后的记录再操作")
      return
    }
    if (!await confirmAction(decision === "approved" ? "通过共享" : "退回共享", record.title))
      return
    await reviewSharing(record.id, { updated: latest.updated, decision, ...(reviewNote ? { note: reviewNote } : {}) })
    await refresh()
    ElMessage.success("共享审核已提交")
  } catch (error) {
    issue.value = errorText(error)
    try {
      await refresh()
    } catch { /* 保留原错误 */ }
  } finally {
    busy.value = false
  }
}
onMounted(load)
</script>

<template>
  <div v-loading="busy" class="client-record-panel">
    <el-alert v-if="issue" :title="issue" type="error" :closable="false" />
    <form v-if="fact && (!identity.role || identity.role === 'province') && !fact.shared_from && fact.library !== 'common'" class="client-card" @submit.prevent="submit">
      <h3>申请共享：{{ fact.title || fact.subject }}</h3><el-radio-group v-model="scope">
        <el-radio value="all">
          全网（通用库）
        </el-radio><el-radio value="provinces">
          指定省份
        </el-radio>
      </el-radio-group><el-select v-if="scope === 'provinces'" v-model="provinces" multiple placeholder="选择其他省份">
        <el-option v-for="province in targets" :key="province" :label="province" :value="province" />
      </el-select><el-input v-model="note" type="textarea" maxlength="300" placeholder="共享说明（可选）" /><el-button type="primary" native-type="submit" :loading="busy">
        提交共享申请
      </el-button>
    </form>
    <p class="client-notice">
      仅省级可申请本省原创已发布卡片。共享通过后创建目标库副本，原知识保留。记录由接口按当前身份返回。
    </p>
    <el-table :data="records" empty-text="暂无可见共享申请">
      <el-table-column prop="title" label="知识" min-width="200" /><el-table-column label="目标库" min-width="150">
        <template #default="{ row }">
          {{ row.targets?.map(libraryName).join('、') }}
        </template>
      </el-table-column><el-table-column label="状态" min-width="120">
        <template #default="{ row }">
          {{ stateLabel[row.state] || row.state }}
        </template>
      </el-table-column><el-table-column label="更新时间" min-width="170">
        <template #default="{ row }">
          {{ dateTime(row.updated) }}
        </template>
      </el-table-column><el-table-column v-if="identity.role === 'hq'" label="审核" width="150">
        <template #default="{ row }">
          <template v-if="row.state === 'pending'">
            <el-button size="small" @click="decide(row as Sharing, 'approved')">
              通过
            </el-button><el-button size="small" @click="decide(row as Sharing, 'rejected')">
              退回
            </el-button>
          </template>
        </template>
      </el-table-column>
    </el-table>
    <div v-for="record in records.filter(item => item.copies?.length || item.history?.length)" :key="record.id" class="client-evidence">
      <strong>{{ record.title }}</strong><p v-for="entry in record.history" :key="entry.at">
        {{ dateTime(entry.at) }} · {{ entry.reviewer }} · {{ stateLabel[entry.decision] || entry.decision }} · {{ entry.review_note }}
      </p><p v-for="copy in record.copies" :key="copy.card">
        共享副本：{{ libraryName(copy.library) }} · {{ copy.card }}
      </p>
    </div>
  </div>
</template>
