<script lang="ts" setup>
import type { RoleCode } from "./types"
import { getOverview } from "./api"
import DocumentsTab from "./components/DocumentsTab.vue"
import OperationsTab from "./components/OperationsTab.vue"
import QaTab from "./components/QaTab.vue"
import TodosTab from "./components/TodosTab.vue"
import UnitsTab from "./components/UnitsTab.vue"

defineOptions({ name: "KnowledgeBase" })

const roles: { value: RoleCode, label: string }[] = [
  { value: "fj", label: "福建省公司 · 分析专责" },
  { value: "qz", label: "泉州市公司 · 分析专责" },
  { value: "md", label: "蒙东省公司 · 分析专责" },
  { value: "cf", label: "赤峰市公司 · 分析专责" },
  { value: "hq", label: "国网总部 · 知识运营组" },
  { value: "ex", label: "柔性专家 · 王教授" }
]

const savedRole = localStorage.getItem("kb-demo-role")
const role = ref<RoleCode>(roles.some(item => item.value === savedRole) ? savedRole as RoleCode : "fj")
const activeTab = ref("qa")
const selectedUnitId = ref("")
const overview = ref<Awaited<ReturnType<typeof getOverview>>["data"]>()

async function refreshOverview() {
  overview.value = (await getOverview(role.value)).data
}

function openUnit(id: string) {
  selectedUnitId.value = id
  activeTab.value = "units"
}

watch(role, () => {
  localStorage.setItem("kb-demo-role", role.value)
  selectedUnitId.value = ""
  refreshOverview()
})

refreshOverview()
</script>

<template>
  <div class="app-container knowledge-base-page">
    <div class="page-heading">
      <div>
        <h1>知识库</h1>
        <p>文档原文、结构化知识、审核流转与运营反馈集中管理</p>
      </div>
      <div class="role-picker">
        <el-tag type="info" effect="plain">演示数据</el-tag>
        <span>当前身份</span>
        <el-select v-model="role" style="width: 250px">
          <el-option v-for="item in roles" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
      </div>
    </div>

    <div v-if="overview" class="summary-strip">
      <span>当前范围：<b>{{ overview.scope }}</b></span>
      <span>知识单元 <b>{{ overview.unitCount }}</b> 条</span>
      <span>文档 <b>{{ overview.documentCount }}</b> 份</span>
      <span>我的待办 <b>{{ overview.todoCount }}</b> 项</span>
    </div>

    <el-card shadow="never">
      <el-tabs v-model="activeTab" class="business-tabs">
        <el-tab-pane label="智能问答" name="qa" lazy>
          <QaTab v-if="activeTab === 'qa'" :key="role" :role="role" @changed="refreshOverview" />
        </el-tab-pane>
        <el-tab-pane label="知识" name="units" lazy>
          <UnitsTab v-if="activeTab === 'units'" :key="role" :role="role" :selected-id="selectedUnitId" @changed="refreshOverview" />
        </el-tab-pane>
        <el-tab-pane label="文档库" name="documents" lazy>
          <DocumentsTab v-if="activeTab === 'documents'" :key="role" :role="role" @changed="refreshOverview" />
        </el-tab-pane>
        <el-tab-pane name="todos" lazy>
          <template #label>待办 <el-badge v-if="overview?.todoCount" :value="overview.todoCount" /></template>
          <TodosTab v-if="activeTab === 'todos'" :key="role" :role="role" @open-unit="openUnit" @changed="refreshOverview" />
        </el-tab-pane>
        <el-tab-pane label="运营" name="operations" lazy>
          <OperationsTab v-if="activeTab === 'operations'" :key="role" :role="role" @changed="refreshOverview" />
        </el-tab-pane>
      </el-tabs>
    </el-card>
  </div>
</template>

<style lang="scss">
@use "./ui.scss";
</style>

<style lang="scss" scoped>
.knowledge-base-page {
  .page-heading,
  .role-picker,
  .summary-strip {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
  }

  .page-heading {
    justify-content: space-between;
    margin-bottom: 16px;
  }

  h1,
  p {
    margin: 0;
  }

  h1 {
    font-size: 22px;
  }

  p {
    margin-top: 6px;
    color: var(--el-text-color-secondary);
  }

  .summary-strip {
    margin-bottom: 16px;
    padding: 14px 20px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 8px;
    background: var(--el-bg-color);
    color: var(--el-text-color-secondary);
  }

  .summary-strip b {
    color: var(--el-color-primary);
  }

  .business-tabs :deep(.el-tabs__header) {
    margin-bottom: 24px;
  }
}
</style>
