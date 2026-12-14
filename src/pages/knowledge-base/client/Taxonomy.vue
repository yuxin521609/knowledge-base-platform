<script setup lang="ts">
import type { Taxonomy } from "./types"
import { confirmAction } from "../confirm"
import { getTaxonomy, updateTaxonomy } from "./api"
import { dateTime, hostIdentity, libraryName } from "./display"
import { errorText } from "./http"

const data = ref<Taxonomy>()
const identity = hostIdentity()
const busy = ref(false)
const issue = ref("")
const action = ref<"add" | "rename" | "merge" | "extend" | "request-type">("add")
const group = ref("")
const name = ref("")
const target = ref("")
const description = ref("")
const actions = computed(() => identity.role === "hq" ? [{ value: "add", label: "新增统一分类" }, { value: "rename", label: "改名" }, { value: "merge", label: "合并" }] : identity.role === "province" ? [{ value: "extend", label: "扩展标签" }, { value: "request-type", label: "申请文档类型" }] : identity.role === "city" ? [{ value: "extend", label: "扩展标签" }] : [])
const groups = computed(() => action.value === "extend" ? data.value?.groups["九大类因素"] || [] : Object.keys(data.value?.groups || {}))
const tagStates: Record<string, string> = { city: "地市扩展", province: "省级认定", requested: "申请统一", common: "已统一" }
watch(action, () => {
  group.value = ""
  name.value = ""
  target.value = ""
})
async function refresh() {
  data.value = await getTaxonomy()
}
async function load() {
  busy.value = true
  issue.value = ""
  try {
    await refresh()
    if (actions.value.length)
      action.value = actions.value[0].value as typeof action.value
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    busy.value = false
  }
}
async function save(tagAction?: "recognize" | "apply" | "unify", id?: string) {
  if (busy.value)
    return
  if (!tagAction && (!name.value.trim() || (action.value !== "request-type" && !group.value) || (["rename", "merge"].includes(action.value) && !target.value.trim()))) {
    ElMessage.warning("请补全名称、分组及目标名称")
    return
  }
  busy.value = true
  issue.value = ""
  try {
    if (!await confirmAction(tagAction || actions.value.find(item => item.value === action.value)?.label || "维护分类", id || name.value))
      return
    data.value = await updateTaxonomy(tagAction ? { action: tagAction, name: id! } : { action: action.value, name: name.value.trim(), ...(action.value !== "request-type" ? { group: group.value } : {}), ...(["rename", "merge"].includes(action.value) ? { target: target.value.trim() } : {}), ...(action.value === "add" && description.value ? { description: description.value } : {}) })
    name.value = ""
    target.value = ""
    ElMessage.success("分类与标签已更新")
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
  <section v-loading="busy">
    <div class="module-heading">
      <h2>分类与标签</h2><el-button @click="load">
        刷新
      </el-button>
    </div><el-alert title="运营暂仅开放后端已提供的分类与标签接口。贡献排行、规则库、统计、运营任务及权限管理暂无接口，入口已关闭。" type="info" :closable="false" /><el-alert v-if="issue" :title="issue" type="error" :closable="false" /><div v-for="(items, title) in data?.groups || {}" :key="title" class="client-card">
      <h3>{{ title }}</h3><div class="client-actions">
        <el-tag v-for="item in items" :key="item">
          {{ item }}
        </el-tag>
      </div>
    </div><form v-if="actions.length" class="client-card client-form" @submit.prevent="save()">
      <label>操作<el-select v-model="action"><el-option v-for="item in actions" :key="item.value" :value="item.value" :label="item.label" /></el-select></label><label v-if="action !== 'request-type'">{{ action === 'extend' ? '父标签（九大类因素）' : '分组' }}<el-select v-model="group"><el-option v-for="item in groups" :key="item" :label="item" :value="item" /></el-select></label><label>名称<el-input v-model="name" maxlength="60" /></label><label v-if="['rename', 'merge'].includes(action)">目标名称<el-input v-model="target" maxlength="60" /></label><label v-if="action === 'add'">分类说明<el-input v-model="description" type="textarea" maxlength="240" /></label><el-button type="primary" native-type="submit" :loading="busy">
        提交
      </el-button>
    </form><p v-else class="client-notice">
      当前平台会话未提供分类维护角色，仅显示服务端允许查看的信息。
    </p><div class="client-card">
      <h3>扩展标签</h3><el-table :data="data?.tags || []">
        <el-table-column prop="name" label="标签" /><el-table-column prop="parent" label="父标签" /><el-table-column label="库房">
          <template #default="{ row }">
            {{ libraryName(row.library) }}
          </template>
        </el-table-column><el-table-column label="状态">
          <template #default="{ row }">
            {{ tagStates[row.state] || row.state }}
          </template>
        </el-table-column><el-table-column label="操作">
          <template #default="{ row }">
            <el-button v-if="identity.role === 'province' && row.state === 'city'" :disabled="busy" @click="save('recognize', row.id)">
              省级认定
            </el-button><el-button v-if="identity.role === 'province' && row.state === 'province'" :disabled="busy" @click="save('apply', row.id)">
              申请统一
            </el-button><el-button v-if="identity.role === 'hq' && row.state === 'requested'" :disabled="busy" @click="save('unify', row.id)">
              纳入统一
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div><details class="client-card">
      <summary>版本记录</summary><p v-for="(version, index) in data?.versions || []" :key="index">
        {{ dateTime(version.at) }} · {{ version.author }} · {{ version.action }} · {{ version.name }} {{ version.target }}
      </p>
    </details><div v-if="data?.type_requests?.length" class="client-card">
      <h3>文档类型申请</h3><p v-for="(request, index) in data.type_requests" :key="index">
        {{ request.name }} · {{ libraryName(request.library) }} · {{ request.author }}
      </p><small>当前文档未提供文档类型申请的通过/退回接口，审批入口已关闭。</small>
    </div>
  </section>
</template>
