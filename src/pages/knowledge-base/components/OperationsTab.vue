<script lang="ts" setup>
import type { LibrarySummary, OperationsData, RoleCode } from "../types"
import { getOperations, getOverview, runOperationTask } from "../api"

const props = defineProps<{ role: RoleCode }>()
const emit = defineEmits<{ changed: [] }>()
const active = ref("overview")
const operations = ref<OperationsData>()
const libraries = ref<LibrarySummary[]>([])
const loading = ref(false)

async function refresh() {
  loading.value = true
  try {
    const [ops, overview] = await Promise.all([getOperations(props.role), getOverview(props.role)])
    operations.value = ops.data
    libraries.value = overview.data.libraries
  } catch (error) { ElMessage.error((error as Error).message) } finally { loading.value = false }
}

async function runTask(id: string) {
  try {
    await runOperationTask(id, props.role)
    ElMessage.success("运营任务已处理")
    await refresh()
    emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

watch(() => props.role, refresh, { immediate: true })
</script>

<template>
  <div v-loading="loading">
    <div class="kb-toolbar"><span class="kb-toolbar-title">知识运营</span><span class="kb-muted">资产规模、分类体系、贡献与治理</span><el-button @click="refresh">刷新</el-button></div>
    <el-radio-group v-model="active" style="margin-bottom: 20px">
      <el-radio-button label="概览" value="overview" /><el-radio-button label="分类与标签" value="taxonomy" /><el-radio-button label="贡献与运营" value="contribution" />
    </el-radio-group>

    <template v-if="operations && active === 'overview'">
      <div class="kb-grid"><div v-for="item in operations.kpis" :key="item.label" class="kb-metric"><span>{{ item.label }}</span><strong>{{ item.value }}</strong><span class="kb-muted">{{ item.note }}</span></div></div>
      <div class="kb-toolbar"><span class="kb-toolbar-title">库房分布</span><span class="kb-muted">总部统一平台 · 1 个通用库 + 27 个省级库</span></div>
      <el-table :data="libraries" border><el-table-column prop="name" label="库房" min-width="120" /><el-table-column prop="description" label="说明" min-width="170" /><el-table-column prop="documents" label="文档" width="100" align="right" /><el-table-column prop="units" label="知识单元" width="120" align="right" /><el-table-column prop="verified" label="后验验证" width="120" align="right" /></el-table>
    </template>

    <template v-if="operations && active === 'taxonomy'">
      <div class="kb-list">
        <div v-for="(items, group) in operations.taxonomy" :key="group" class="kb-card">
          <div class="kb-card-head"><h3>{{ group }}</h3><el-tag type="info">总部统一分类</el-tag></div>
          <div class="kb-tags"><el-tag v-for="item in items" :key="item" effect="plain">{{ item }}</el-tag></div>
        </div>
      </div>
      <h3 class="section-heading">省级扩展标签</h3>
      <el-table :data="operations.extensions" border><el-table-column prop="t" label="标签" /><el-table-column prop="parent" label="所属分类" /><el-table-column prop="unit" label="提出单位" /><el-table-column prop="prov" label="所属省" /><el-table-column prop="n" label="使用次数" /><el-table-column prop="st" label="状态" /></el-table>
    </template>

    <template v-if="operations && active === 'contribution'">
      <div class="kb-toolbar"><span class="kb-toolbar-title">贡献者排行</span></div>
      <el-table :data="operations.rank" border><el-table-column type="index" label="#" width="55" /><el-table-column prop="name" label="贡献者" min-width="160" /><el-table-column prop="unit" label="单位" min-width="135" /><el-table-column prop="count" label="知识单元" width="110" align="right" /><el-table-column prop="cites" label="被引用" width="100" align="right" /><el-table-column prop="hit" label="平均命中率" width="120" align="right" /></el-table>
      <div class="kb-toolbar section-heading"><span class="kb-toolbar-title">本月运营任务</span></div>
      <div class="kb-list">
        <div v-for="task in operations.tasks" :key="task.id" class="kb-card task-row">
          <span>{{ task.title }}</span>
          <el-button v-if="!task.done && role === 'hq'" type="primary" size="small" @click="runTask(task.id)">{{ task.action }}</el-button>
          <el-tag v-else type="info">{{ task.done || '待处理' }}</el-tag>
        </div>
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.section-heading { margin-top: 24px; }
.task-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
</style>
