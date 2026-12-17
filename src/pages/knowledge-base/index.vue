<script lang="ts" setup>
import type { RoleCode } from "./types"
import { useRoute, useRouter } from "vue-router"
import { isMicroApp, mockLogout } from "@/auth/session"
import { clientMode, getOverview } from "./api"
import { hostIdentity } from "./client/display"
import DocumentsTab from "./components/DocumentsTab.vue"
import OperationsAdminTab from "./components/OperationsAdminTab.vue"
import OperationsTab from "./components/OperationsTab.vue"
import QaTab from "./components/QaTab.vue"
import TodosTab from "./components/TodosTab.vue"
import UnitsTab from "./components/UnitsTab.vue"
import { getKnowledgeRole, getOwnRegion, roles } from "./role"

defineOptions({ name: "KnowledgeBase" })

// 页面统一维护身份、当前 Tab 和概览；各 Tab 通过 changed 事件触发概览刷新。
const route = useRoute()
const router = useRouter()
const useMock = !clientMode && import.meta.env.VITE_KB_MOCK !== "false"
const identity = hostIdentity()
const role = ref<RoleCode>(clientMode ? ({ city: "qz", province: "fj", hq: "hq", expert: "ex", admin: "hq" } as Record<string, RoleCode>)[identity.role || ""] || "fj" : getKnowledgeRole())
const roleLabel = computed(() => {
  if (clientMode) return identity.name || "平台登录身份"
  const region = getOwnRegion()
  if (!region?.organizationName) return roles.find(item => item.value === role.value)?.label || "当前用户"
  const level = role.value === "hq" ? "总部" : role.value === "ex" ? "专家" : region.cityName ? "地市" : "省级"
  return `${region.organizationName} · ${level}`
})
const allTabs = ["qa", "units", "documents", "todos", "operations"] as const
const defaultTab = "units"
const canViewClientOperations = !clientMode || ["hq", "admin"].includes(identity.role || "")
const availableTabs = computed(() => clientMode ? allTabs.filter(tab => tab !== "qa" && (tab !== "operations" || canViewClientOperations)) : allTabs)
function resolveTab(value: unknown) {
  return typeof value === "string" && availableTabs.value.includes(value as typeof allTabs[number]) ? value : defaultTab
}
const activeTab = ref(resolveTab(route.query.tab))
const selectedUnitId = ref("")
const shareRequested = ref(false)
const overview = ref<Awaited<ReturnType<typeof getOverview>>["data"]>()

if (route.query.tab !== activeTab.value)
  void router.replace({ path: "/knowledge-base", query: { tab: activeTab.value } })

async function refreshOverview() {
  if (clientMode) return
  overview.value = (await getOverview(role.value)).data
}

function openUnit(id: string) {
  shareRequested.value = false
  selectedUnitId.value = id
  switchTab("units")
}

function openShare(id: string) {
  selectedUnitId.value = id
  shareRequested.value = true
  switchTab("units")
}

// 将 Tab 写入 URL，便于子页面返回时恢复位置，也支持主应用直接定位。
function switchTab(tab: string) {
  const nextTab = resolveTab(tab)
  activeTab.value = nextTab
  router.replace({ path: "/knowledge-base", query: { tab: nextTab } })
}

watch(role, () => {
  // 演示身份切换后，清除上一个身份选中的知识并重新取统计数据。
  localStorage.setItem("kb-demo-role", role.value)
  selectedUnitId.value = ""
  shareRequested.value = false
  refreshOverview()
})
watch(() => route.query.tab, (tab) => {
  const nextTab = resolveTab(tab)
  if (activeTab.value !== nextTab) activeTab.value = nextTab
  if (tab !== nextTab) router.replace({ path: "/knowledge-base", query: { tab: nextTab } })
})

function logout() {
  // 嵌入模式不显示退出入口；独立运行时清理当前本地会话。
  mockLogout()
  router.replace("/login")
}

refreshOverview()
</script>

<template>
  <!-- 顶部概览与身份选择在父页；五个业务 Tab 各自管理列表和操作状态。 -->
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
        <el-tag type="info" effect="plain">
          {{ clientMode ? "后端接口" : useMock ? "演示数据" : "已连接后端" }}
        </el-tag>
        <span>当前身份</span>
        <el-select v-if="useMock" v-model="role" style="width: 250px">
          <el-option v-for="item in roles" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
        <strong v-else>{{ roleLabel }}</strong>
        <el-button v-if="!isMicroApp && !clientMode" link @click="logout">
          退出登录
        </el-button>
      </div>
    </div>

    <el-card shadow="never" class="tabs-card">
      <el-tabs v-model="activeTab" class="business-tabs" :class="{ 'fixed-list-active': ['units', 'documents', 'todos'].includes(activeTab) }" @tab-change="tab => switchTab(String(tab))">
        <el-tab-pane v-if="!clientMode" label="智能问答" name="qa" lazy>
          <QaTab v-if="activeTab === 'qa'" :key="role" :role="role" @changed="refreshOverview" />
        </el-tab-pane>
        <el-tab-pane label="知识" name="units" lazy>
          <UnitsTab v-if="activeTab === 'units'" :key="role" :role="role" :selected-id="selectedUnitId" :share-requested="shareRequested" @share-opened="shareRequested = false" @changed="refreshOverview" @open-todos="switchTab('todos')" />
        </el-tab-pane>
        <el-tab-pane label="文档库" name="documents" lazy>
          <DocumentsTab v-if="activeTab === 'documents'" :key="role" :role="role" :initial-source="route.query.source === 'experience' ? '经验成果库' : 'all'" @changed="refreshOverview" />
        </el-tab-pane>
        <el-tab-pane name="todos" lazy>
          <template #label>
            待办 <el-badge v-if="overview?.todoCount" :value="overview.todoCount" />
          </template>
          <TodosTab v-if="activeTab === 'todos'" :key="role" :role="role" @open-unit="openUnit" @changed="refreshOverview" />
        </el-tab-pane>
        <el-tab-pane v-if="canViewClientOperations" label="运营" name="operations" lazy>
          <OperationsAdminTab v-if="clientMode && activeTab === 'operations'" :key="role" />
          <OperationsTab v-else-if="activeTab === 'operations'" :key="role" :role="role" @changed="refreshOverview" @open-todos="switchTab('todos')" @open-units="selectedUnitId = ''; switchTab('units')" @open-unit="openUnit" @open-share="openShare" />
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

  .role-picker {
    gap: 10px;
    color: #425570;
    font-size: 13px;
  }
  .role-picker :deep(.kb-select__wrapper) {
    min-height: 36px;
  }

  .tabs-card,
  .business-tabs {
    min-height: 0;
  }

  .tabs-card {
    padding: 0;
    flex: 1;
    overflow: hidden;
    border-color: var(--kb-line);
    border-radius: 14px;
    box-shadow: 0 3px 16px rgb(23 43 77 / 4%);
  }

  .tabs-card:has(.qa-bg) {
    background: linear-gradient(180deg, #fff 0%, #f2f8ff 55%, #dceaff 100%);
  }

  .tabs-card :deep(.kb-card__body),
  .business-tabs {
    height: 100%;
  }

  .tabs-card :deep(.kb-card__body) {
    display: flex;
    flex-direction: column;
    padding: 8px 14px 14px;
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

  .business-tabs.fixed-list-active :deep(.kb-tabs__content),
  .business-tabs.fixed-list-active :deep(.kb-tab-pane) {
    height: 100%;
    overflow: hidden;
  }

  .business-tabs.fixed-list-active :deep(.kb-tab-pane) {
    min-height: 0;
  }

  .business-tabs :deep(.kb-tab-pane) {
    min-height: 100%;
  }

  .business-tabs :deep(.kb-tabs__header) {
    margin-bottom: 18px;
  }

  .business-tabs :deep(.kb-tabs__item) {
    height: 46px;
    color: #526581;
    font-size: 15px;
  }
  .business-tabs :deep(.kb-tabs__item.is-active) {
    color: #2455c8;
    font-weight: 700;
  }
  .business-tabs :deep(.kb-tabs__active-bar) {
    height: 3px;
    border-radius: 3px;
  }
}

.tab-placeholder {
  display: grid;
  min-height: 320px;
  place-items: center;
  color: #5f718b;
  font-size: 16px;
}

@media (max-width: 900px) {
  .knowledge-base-page .tabs-card :deep(.kb-card__body) {
    padding: 12px 14px 18px;
  }
}
</style>
