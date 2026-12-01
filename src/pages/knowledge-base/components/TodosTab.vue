<script lang="ts" setup>
import type { RoleCode, TodoItem, UnitAction } from "../types"
import { completeSupplement, getTodos, handleAccess, runKnowledgeAction } from "../api"
import { actionLabels } from "../constants"

const props = defineProps<{ role: RoleCode }>()
const emit = defineEmits<{ changed: [], openUnit: [id: string] }>()
const todos = ref<TodoItem[]>([])
const loading = ref(false)

const actionName = (action: string) => action === "grant-access" ? "同意授权" : action === "deny-access" ? "拒绝授权" : action === "complete-supplement" ? "提交补充并入库" : actionLabels[action as UnitAction]

async function refresh() {
  loading.value = true
  try { todos.value = (await getTodos(props.role)).data } catch (error) { ElMessage.error((error as Error).message) } finally { loading.value = false }
}

async function handle(todo: TodoItem, action: string) {
  let reason = ""
  if (action === "complete-supplement") {
    try {
      const content = (await ElMessageBox.prompt("请写出答复要点和依据", "补充回答", { inputType: "textarea", inputValidator: value => !!value.trim() || "回答不能为空" })).value
      await completeSupplement({ id: todo.sourceId, role: props.role, content })
      ElMessage.success("补充回答已入库")
      await refresh()
      emit("changed")
    } catch (error) { if (error !== "cancel") ElMessage.error((error as Error).message) }
    return
  }
  if (["reject-city", "reject-share", "deny-access", "certify", "verify"].includes(action)) {
    try { reason = (await ElMessageBox.prompt("请填写处理意见", actionName(action), { inputValidator: value => !!value.trim() || "处理意见不能为空" })).value } catch { return }
  }
  try {
    if (action === "grant-access" || action === "deny-access") {
      await handleAccess({ role: props.role, key: todo.sourceId, granted: action === "grant-access", reason })
    } else {
      await runKnowledgeAction({ id: todo.sourceId, role: props.role, action: action as UnitAction, reason })
    }
    ElMessage.success("处理完成，知识状态与流转记录已更新")
    await refresh()
    emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

watch(() => props.role, refresh, { immediate: true })
</script>

<template>
  <div v-loading="loading">
    <div class="kb-toolbar"><span class="kb-toolbar-title">我的待办</span><span class="kb-muted">当前身份对应的确认、审核、认证和授权任务</span><el-button @click="refresh">刷新</el-button></div>
    <div v-if="todos.length" class="kb-list">
      <div v-for="todo in todos" :key="todo.id" class="kb-card">
        <div class="kb-card-head"><el-tag type="warning" effect="plain">{{ todo.category }}</el-tag><h3>{{ todo.title }}</h3><el-tag type="info">{{ todo.status }}</el-tag></div>
        <div class="kb-muted">来源：{{ todo.owner }}</div>
        <div class="kb-actions">
          <el-button v-if="todo.category === '知识审核'" size="small" @click="emit('openUnit', todo.sourceId)">查看知识</el-button>
          <el-button v-for="action in todo.actions" :key="action" size="small" :type="action === 'reject-city' || action === 'reject-share' || action === 'deny-access' ? 'default' : 'primary'" @click="handle(todo, action)">{{ actionName(action) }}</el-button>
        </div>
      </div>
    </div>
    <el-empty v-else description="当前身份暂无待办" />
  </div>
</template>
