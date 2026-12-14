<script setup lang="ts">
import type { Health, Library } from "./types"
import { getHealth, getLibrary } from "./api"
import { hostIdentity } from "./display"
import ClientDocuments from "./Documents.vue"
import { errorText } from "./http"
import ClientKnowledge from "./Knowledge.vue"
import ClientQuestion from "./Question.vue"
import ClientTaxonomy from "./Taxonomy.vue"
import "./client.scss"

const route = useRoute()
const router = useRouter()
const health = ref<Health>()
const library = ref<Library>()
const issue = ref("")
const loading = ref(false)
const identity = hostIdentity()
const labels: Record<string, string> = { qa: "智能问答", units: "知识", documents: "文档库", todos: "待办", operations: "运营" }
const active = computed({ get: () => typeof route.query.tab === "string" && labels[route.query.tab] ? route.query.tab : "units", set: (tab) => {
  void router.replace({ path: "/knowledge-base", query: { tab } })
} })
const allowed = (tab: string) => !identity.role || !library.value?.role_menus?.[identity.role] || library.value.role_menus[identity.role].includes(labels[tab])
async function connect() {
  if (loading.value)
    return
  loading.value = true
  issue.value = ""
  const results = await Promise.allSettled([getHealth(), getLibrary()])
  health.value = results[0].status === "fulfilled" ? results[0].value : undefined
  library.value = results[1].status === "fulfilled" ? results[1].value : undefined
  issue.value = results.filter(item => item.status === "rejected").map(item => errorText((item as PromiseRejectedResult).reason)).join("；")
  loading.value = false
}
onMounted(connect)
</script>

<template>
  <div class="app-container knowledge-base-page knowledge-client">
    <header class="client-nav">
      <h1>知识库</h1>
      <el-tabs v-model="active">
        <el-tab-pane v-for="(label, tab) in labels" :key="tab" :label="label" :name="tab" :disabled="tab === 'todos' || !allowed(tab)" />
      </el-tabs>
      <div class="client-connection">
        <el-tag :type="health?.status === 'ready' && health?.database === 'ready' ? 'success' : 'info'">
          {{ loading ? '检查后端接口…' : health?.status === 'ready' && health?.database === 'ready' ? '后端服务就绪' : '后端服务待连接' }}
        </el-tag><span v-if="identity.name">{{ identity.name }}</span><el-button link :loading="loading" @click="connect">
          刷新连接
        </el-button>
      </div>
    </header>
    <el-alert v-if="issue" :title="issue" type="warning" show-icon :closable="false" />
    <main class="client-content">
      <el-empty v-if="!allowed(active)" description="平台菜单未向当前角色开放此模块" />
      <ClientQuestion v-else-if="active === 'qa'" />
      <ClientKnowledge v-else-if="active === 'units'" :library="library" />
      <ClientDocuments v-else-if="active === 'documents'" />
      <ClientTaxonomy v-else-if="active === 'operations'" />
      <el-empty v-else description="后端尚未提供完整待办列表接口，当前入口已关闭。文档审核请进入文档详情。" />
    </main>
  </div>
</template>
