<script setup lang="ts">
import type { DocumentRecord } from "./types"
import { getDocuments } from "./api"
import { dateTime, documentStates, fileSize, hostIdentity, libraryName } from "./display"
import { errorText } from "./http"

const router = useRouter()
const docs = ref<DocumentRecord[]>([])
const loading = ref(false)
const issue = ref("")
const keyword = ref("")
const type = ref("")
const library = ref("")
const page = ref(1)
const pageSize = ref(10)
const filtered = computed(() => docs.value.filter(doc => (!type.value || doc.kind === type.value) && (!library.value || doc.workflow?.library === library.value) && (!keyword.value || `${doc.filename} ${doc.scene || ""} ${doc.workflow?.author || ""}`.includes(keyword.value))))
const items = computed(() => filtered.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
const types = computed(() => [...new Set(docs.value.map(doc => doc.kind))])
const libraries = computed(() => [...new Set(docs.value.map(doc => doc.workflow?.library).filter(Boolean))])
const identity = hostIdentity()
const writable = !identity.unknownRole && (!identity.role || ["city", "province", "hq"].includes(identity.role))
function open(doc: DocumentRecord) {
  void router.push({ path: "/knowledge-base/upload", query: { documentId: doc.id } })
}
async function refresh() {
  loading.value = true
  issue.value = ""
  try {
    docs.value = (await getDocuments()).items
    page.value = 1
  } catch (error) {
    issue.value = errorText(error)
  } finally {
    loading.value = false
  }
}
watch([keyword, type, library, pageSize], () => {
  page.value = 1
})
onMounted(refresh)
</script>

<template>
  <section v-loading="loading" class="client-documents">
    <div class="module-heading">
      <h2>文档库</h2><div class="heading-actions">
        <el-button disabled title="后端暂无成果同步接口">
          同步成果（暂不可用）
        </el-button><el-button @click="refresh">
          刷新
        </el-button><el-button type="primary" :disabled="!writable" @click="router.push('/knowledge-base/upload')">
          ＋ 上传文档
        </el-button>
      </div>
    </div>
    <el-alert v-if="issue" :title="issue" type="error" :closable="false" />
    <div class="client-notice">
      仅展示后端接口向当前平台身份开放的文档。成果同步和引用统计暂不可用。
    </div>
    <div class="client-metrics">
      <div><span>可见文档</span><strong>{{ docs.length }}<small> 份</small></strong></div><div><span>可见文档候选</span><strong>{{ docs.reduce((sum, doc) => sum + (doc.count || 0), 0) }}<small> 条</small></strong></div><div><span>可见文档已发布条目</span><strong>{{ docs.reduce((sum, doc) => sum + (doc.review_counts?.published || 0), 0) }}<small> 条</small></strong><small>按接口已返回的审核统计汇总</small></div>
    </div>
    <div class="client-filter">
      <label>库房<el-select v-model="library" clearable placeholder="全部可见库房"><el-option v-for="item in libraries" :key="item" :value="item" :label="libraryName(item)" /></el-select></label><label>类型<el-select v-model="type" clearable placeholder="全部类型"><el-option v-for="item in types" :key="item" :value="item" :label="item" /></el-select></label><el-input v-model="keyword" clearable placeholder="搜索当前可见文档" /><el-button @click="keyword = ''; type = ''; library = ''">
        重置
      </el-button>
    </div>
    <el-table :data="items" class="client-table" empty-text="当前身份暂无可见文档" @row-click="open">
      <el-table-column label="文档" min-width="260">
        <template #default="{ row }">
          <el-button class="filename" link type="primary" @click.stop="open(row as DocumentRecord)">
            {{ row.filename }}
          </el-button><small class="block">{{ fileSize(row.size) }}</small>
        </template>
      </el-table-column>
      <el-table-column prop="kind" label="类型" min-width="100" /><el-table-column label="库房" min-width="100">
        <template #default="{ row }">
          {{ libraryName(row.workflow?.library) }}
        </template>
      </el-table-column><el-table-column prop="scene" label="场景" min-width="120" />
      <el-table-column label="上传人" min-width="110">
        <template #default="{ row }">
          {{ row.workflow?.author || '—' }}
        </template>
      </el-table-column><el-table-column label="上传时间" min-width="170">
        <template #default="{ row }">
          {{ dateTime(row.created) }}
        </template>
      </el-table-column>
      <el-table-column prop="count" label="候选数" width="85" /><el-table-column label="状态" min-width="145">
        <template #default="{ row }">
          <el-tag>{{ documentStates[row.state] || `未知状态：${row.state}` }}</el-tag>
        </template>
      </el-table-column><el-table-column label="操作" width="105">
        <template #default="{ row }">
          <el-button @click.stop="open(row as DocumentRecord)">
            查看详情
          </el-button>
        </template>
      </el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" v-model:page-size="pageSize" :total="filtered.length" :page-sizes="[10, 20, 50]" layout="total, prev, pager, next, sizes" />
    <small class="client-notice">分页与筛选作用于本次返回的可见文档，不代表知识全库。</small>
  </section>
</template>
