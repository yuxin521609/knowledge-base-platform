<script lang="ts" setup>
import type { RoleCode } from "./types"
import { useRoute, useRouter } from "vue-router"
import { isMicroApp, mockLogout } from "@/auth/session"
import { getOverview } from "./api"
import { getKnowledgeRole, roles } from "./role"
import DocumentsTab from "./components/DocumentsTab.vue"
import OperationsTab from "./components/OperationsTab.vue"
import QaTab from "./components/QaTab.vue"
import TodosTab from "./components/TodosTab.vue"
import UnitsTab from "./components/UnitsTab.vue"

defineOptions({ name: "KnowledgeBase" })

const route = useRoute()
const router = useRouter()
const role = ref<RoleCode>(getKnowledgeRole())
const tabs = ["qa", "units", "documents", "todos", "operations"]
const activeTab = ref(typeof route.query.tab === "string" && tabs.includes(route.query.tab) ? route.query.tab : "qa")
const selectedUnitId = ref("")
const overview = ref<Awaited<ReturnType<typeof getOverview>>["data"]>()

async function refreshOverview() {
  overview.value = (await getOverview(role.value)).data
}

function openUnit(id: string) {
  selectedUnitId.value = id
  switchTab("units")
}

function switchTab(tab: string) {
  activeTab.value = tab
  router.replace({ path: "/knowledge-base", query: { tab } })
}

watch(role, () => {
  localStorage.setItem("kb-demo-role", role.value)
  selectedUnitId.value = ""
  refreshOverview()
})
watch(() => route.query.tab, tab => { if (typeof tab === "string" && tabs.includes(tab)) activeTab.value = tab })

function logout() {
  mockLogout()
  router.replace("/login")
}

refreshOverview()
</script>

<template>
  <div class="app-container knowledge-base-page">
    <div class="page-heading">
      <div class="page-title-row">
        <h1>知识库</h1>
        <div v-if="overview" class="summary-strip">
          <span>当前范围：<b>{{ overview.scope }}</b></span>
          <span>知识单元 <b>{{ overview.unitCount }}</b> 条</span>
          <span>文档 <b>{{ overview.documentCount }}</b> 份</span>
          <span>我的待办 <b>{{ overview.todoCount }}</b> 项</span>
        </div>
      </div>
      <div class="role-picker">
        <el-tag type="info" effect="plain">演示数据</el-tag>
        <span>当前身份</span>
        <el-select v-model="role" style="width: 250px">
          <el-option v-for="item in roles" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
        <el-button v-if="!isMicroApp" link @click="logout">退出登录</el-button>
      </div>
    </div>

    <el-card shadow="never" class="tabs-card">
      <el-tabs v-model="activeTab" class="business-tabs" @tab-change="tab => switchTab(String(tab))">
        <el-tab-pane label="智能问答" name="qa" lazy>
          <QaTab v-if="activeTab === 'qa'" :key="role" :role="role" @changed="refreshOverview" />
        </el-tab-pane>
        <el-tab-pane label="知识" name="units" lazy>
          <UnitsTab v-if="activeTab === 'units'" :key="role" :role="role" :selected-id="selectedUnitId" @changed="refreshOverview" @open-todos="switchTab('todos')" />
        </el-tab-pane>
        <el-tab-pane label="文档库" name="documents" lazy>
          <DocumentsTab v-if="activeTab === 'documents'" :key="role" :role="role" :initial-source="route.query.source === 'experience' ? '经验成果库' : 'all'" @changed="refreshOverview" />
        </el-tab-pane>
        <el-tab-pane name="todos" lazy>
          <template #label>待办 <el-badge v-if="overview?.todoCount" :value="overview.todoCount" /></template>
          <TodosTab v-if="activeTab === 'todos'" :key="role" :role="role" @open-unit="openUnit" @changed="refreshOverview" />
        </el-tab-pane>
        <el-tab-pane label="运营" name="operations" lazy>
          <OperationsTab v-if="activeTab === 'operations'" :key="role" :role="role" @changed="refreshOverview" @open-todos="switchTab('todos')" />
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
  --kb-ink: #172b4d;
  --kb-muted: #5f718b;
  --kb-line: #dce4ef;
  --kb-color-primary: #2455c8;
  --kb-color-primary-light-9: #eef3ff;
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  color: var(--kb-ink);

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
    gap: 12px 24px;
    margin-bottom: 18px;
  }

  .page-title-row {
    display: flex;
    align-items: center;
    gap: 18px;
    flex-wrap: wrap;
  }

  h1 {
    margin: 0;
    color: #102747;
    font-size: 24px;
    font-weight: 700;
  }

  .summary-strip {
    gap: 14px;
    font-size: 13px;
    color: var(--kb-muted);
  }

  .summary-strip b {
    color: #2455c8;
    font-weight: 700;
  }

  .role-picker { gap: 10px; color: #425570; font-size: 13px; }
  .role-picker :deep(.kb-select__wrapper) { min-height: 36px; }

  .tabs-card,
  .business-tabs {
    min-height: 0;
  }

  .tabs-card {
    flex: 1;
    overflow: hidden;
    border-color: var(--kb-line);
    border-radius: 14px;
    box-shadow: 0 3px 16px rgb(23 43 77 / 4%);
  }

  .tabs-card :deep(.kb-card__body),
  .business-tabs {
    height: 100%;
  }

  .tabs-card :deep(.kb-card__body) {
    display: flex;
    flex-direction: column;
    padding: 18px 24px 24px;
  }

  .business-tabs {
    display: flex;
    flex-direction: column;
  }

  .business-tabs :deep(.kb-tabs__content) {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding-right: 4px;
  }

  .business-tabs :deep(.kb-tab-pane) {
    min-height: 100%;
  }

  .business-tabs :deep(.kb-tabs__header) {
    margin-bottom: 18px;
  }

  .business-tabs :deep(.kb-tabs__item) { height: 46px; color: #526581; font-size: 15px; }
  .business-tabs :deep(.kb-tabs__item.is-active) { color: #2455c8; font-weight: 700; }
  .business-tabs :deep(.kb-tabs__active-bar) { height: 3px; border-radius: 3px; }
}

@media (max-width: 900px) {
  .knowledge-base-page .tabs-card :deep(.kb-card__body) { padding: 12px 14px 18px; }
}

</style>
