<script lang="ts" setup>
import type { Factor, KnowledgeType, RoleCode, UnitAction, UnitView } from "../types"
import { createKnowledgeUnit, getFactors, getKnowledgeUnit, getKnowledgeUnits, runKnowledgeAction } from "../api"
import { actionLabels, knowledgeTypes, qualityLabel, qualityLabels, stageLabel } from "../constants"

const props = defineProps<{ role: RoleCode, selectedId?: string }>()
const emit = defineEmits<{ changed: [] }>()

const loading = ref(false)
const units = ref<UnitView[]>([])
const type = ref("all")
const lib = ref<"all" | "pub" | "mine" | "other">("all")
const level = ref("all")
const source = ref("all")
const keyword = ref("")
const detail = ref<UnitView>()
const detailVisible = ref(false)
const createVisible = ref(false)
const shareVisible = ref(false)
const shareId = ref("")
const shareScope = ref("同类省份")
const desensitized = ref(false)
const factorVisible = ref(false)
const factors = ref<Factor[]>([])
const form = reactive({ type: "事实结论" as KnowledgeType, title: "", content: "", src: "", scope: "" })

const displayed = computed(() => type.value === "all" ? units.value : units.value.filter(unit => unit.type === type.value))
const countOf = (name: string) => name === "all" ? units.value.length : units.value.filter(unit => unit.type === name).length

async function refresh() {
  loading.value = true
  try {
    units.value = (await getKnowledgeUnits({ role: props.role, lib: lib.value, level: level.value, source: source.value, keyword: keyword.value })).data
    if (detailVisible.value && detail.value) detail.value = (await getKnowledgeUnit(detail.value.id, props.role)).data
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    loading.value = false
  }
}

async function showDetail(id: string) {
  try {
    detail.value = (await getKnowledgeUnit(id, props.role)).data
    detailVisible.value = true
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

async function doAction(unit: UnitView, action: UnitAction) {
  if (action === "request-share") {
    shareId.value = unit.id
    desensitized.value = false
    shareVisible.value = true
    return
  }
  let reason = ""
  if (["reject-city", "reject-share", "certify", "verify"].includes(action)) {
    try {
      reason = (await ElMessageBox.prompt(action === "verify" ? "请填写后验命中或验证结果" : action === "certify" ? "请填写专家认证意见或参数区间" : "请填写退回原因", actionLabels[action], { inputValidator: value => !!value.trim() || "处理意见不能为空" })).value
    } catch { return }
  }
  try {
    await runKnowledgeAction({ id: unit.id, role: props.role, action, reason })
    if (action === "cite") {
      await navigator.clipboard?.writeText(`${unit.title}（${unit.src}）`).catch(() => {})
    }
    ElMessage.success(action === "cite" ? "已记录引用" : "操作成功")
    await refresh()
    emit("changed")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

async function submitShare() {
  if (!desensitized.value) {
    ElMessage.warning("请先确认已脱敏并保留本省版本")
    return
  }
  try {
    await runKnowledgeAction({ id: shareId.value, role: props.role, action: "request-share", shareScope: shareScope.value })
    shareVisible.value = false
    ElMessage.success("已提交总部审核")
    await refresh()
    emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

async function submitCreate() {
  try {
    await createKnowledgeUnit({ role: props.role, ...form })
    createVisible.value = false
    Object.assign(form, { type: "事实结论", title: "", content: "", src: "", scope: "" })
    ElMessage.success("知识已录入")
    await refresh()
    emit("changed")
  } catch (error) { ElMessage.error((error as Error).message) }
}

async function showFactors() {
  factors.value = (await getFactors()).data
  factorVisible.value = true
}

watch([lib, level, source, keyword, () => props.role], refresh, { immediate: true })
watch(() => props.selectedId, id => { if (id) showDetail(id) }, { immediate: true })
</script>

<template>
  <div v-loading="loading">
    <div class="kb-toolbar">
      <span class="kb-toolbar-title">知识单元</span>
      <span class="kb-muted">通用库与本省库叠加调用，本地优先</span>
      <el-button @click="showFactors">因素图谱</el-button>
      <el-button type="primary" :disabled="role === 'ex'" @click="createVisible = true">＋ 新增知识</el-button>
    </div>

    <div class="kb-grid">
      <button v-for="name in ['all', ...knowledgeTypes]" :key="name" class="type-card" :class="{ selected: type === name }" @click="type = name">
        <span>{{ name === "all" ? "全部" : name }}</span>
        <strong>{{ countOf(name) }}</strong>
      </button>
    </div>

    <div class="kb-filter">
      <el-select v-model="lib" style="width: 132px">
        <el-option label="全部库房" value="all" /><el-option label="通用库" value="pub" />
        <el-option label="本省库" value="mine" /><el-option label="他省库" value="other" />
      </el-select>
      <el-select v-model="level" style="width: 150px">
        <el-option label="全部等级" value="all" />
        <el-option v-for="(label, index) in qualityLabels" :key="label" :label="label" :value="String(index)" />
      </el-select>
      <el-select v-model="source" style="width: 145px">
        <el-option label="全部来源" value="all" /><el-option label="文档抽取" value="文档抽取" />
        <el-option label="人工录入" value="人工录入" /><el-option label="流程沉淀" value="流程沉淀" />
      </el-select>
      <el-input v-model="keyword" clearable placeholder="搜索标题或正文" style="width: 230px" />
    </div>

    <div v-if="displayed.length" class="kb-list">
      <article v-for="unit in displayed" :key="unit.id" class="kb-card">
        <div class="kb-card-head">
          <el-tag effect="plain">{{ unit.type }}</el-tag>
          <h3>{{ unit.title }}</h3>
          <el-tag :type="unit.locked ? 'warning' : 'info'">{{ unit.locked ? '内容需授权' : unit.lib + '库' }}</el-tag>
        </div>
        <div class="kb-tags">
          <el-tag size="small" type="success" effect="plain">{{ stageLabel(unit.stage) }}</el-tag>
          <el-tag size="small" type="info" effect="plain">{{ qualityLabel(unit.lv) }}</el-tag>
          <span class="kb-muted">{{ unit.how || '文档抽取' }} · {{ unit.scope }}</span>
        </div>
        <p v-if="!unit.locked" class="kb-pre">{{ unit.content }}</p>
        <p v-else class="kb-muted">他省目录可见。申请授权后才能查看正文、出处和引用。</p>
        <div v-if="!unit.locked" class="kb-muted">出处：{{ unit.src }} · 贡献人：{{ unit.by }} · 有效期：{{ unit.until }} · 引用 {{ unit.cites }} 次 · 后验 {{ unit.hit }}</div>
        <div class="kb-actions">
          <el-button size="small" @click="showDetail(unit.id)">详情 / 流转记录</el-button>
          <el-button v-for="action in unit.actions" :key="action" size="small" :type="action === 'request-access' || action === 'request-share' ? 'primary' : 'default'" @click="doAction(unit, action)">{{ actionLabels[action] }}</el-button>
          <el-tag v-if="unit.accessStatus === 'pending'" type="warning">授权申请中</el-tag>
          <el-tag v-if="unit.accessStatus === 'denied'" type="danger">授权未通过</el-tag>
          <el-tag v-if="unit.stage === 's' && role !== 'hq'" type="warning">总部审核中</el-tag>
          <el-tag v-if="unit.stage === 'c1' && role !== 'fj' && role !== 'md'" type="warning">省级审核中</el-tag>
        </div>
      </article>
    </div>
    <el-empty v-else description="当前筛选条件下暂无知识单元" />

    <el-drawer v-model="detailVisible" title="知识详情" size="min(620px, 95vw)">
      <template v-if="detail">
        <h3>{{ detail.title }}</h3>
        <div class="kb-tags"><el-tag>{{ detail.type }}</el-tag><el-tag type="info">{{ stageLabel(detail.stage) }}</el-tag><el-tag type="success">{{ qualityLabel(detail.lv) }}</el-tag></div>
        <p v-if="detail.locked" class="kb-muted">内容需要所属省份授权。</p>
        <template v-else>
          <p class="kb-pre">{{ detail.content }}</p>
          <el-descriptions :column="1" border>
            <el-descriptions-item label="出处">{{ detail.src }}</el-descriptions-item>
            <el-descriptions-item label="适用范围">{{ detail.scope }}</el-descriptions-item>
            <el-descriptions-item label="调用方">{{ detail.use || '—' }}</el-descriptions-item>
            <el-descriptions-item label="关联规则">{{ detail.rule || '—' }}</el-descriptions-item>
          </el-descriptions>
          <h4>质量等级</h4>
          <el-steps :active="detail.lv + 1" finish-status="success" simple>
            <el-step v-for="label in qualityLabels" :key="label" :title="label" />
          </el-steps>
          <h4>流转记录</h4>
          <el-timeline>
            <el-timeline-item v-for="(entry, index) in detail.log" :key="index" :timestamp="entry[0]">
              {{ entry[1] }} · {{ entry[2] }} <span class="kb-muted">{{ entry[3] }}</span>
            </el-timeline-item>
          </el-timeline>
          <template v-if="detail.versions?.length">
            <h4>历史版本</h4>
            <p v-for="version in detail.versions" :key="version.version" class="kb-muted">v{{ version.version }} · {{ version.at }} · {{ version.content }}</p>
          </template>
        </template>
      </template>
    </el-drawer>

    <el-dialog v-model="createVisible" title="新增知识" width="min(620px, 95vw)">
      <el-form label-width="90px">
        <el-form-item label="知识类型"><el-select v-model="form.type"><el-option v-for="item in knowledgeTypes" :key="item" :label="item" :value="item" /></el-select></el-form-item>
        <el-form-item label="标题"><el-input v-model="form.title" /></el-form-item>
        <el-form-item label="正文"><el-input v-model="form.content" type="textarea" :rows="5" /></el-form-item>
        <el-form-item label="出处"><el-input v-model="form.src" /></el-form-item>
        <el-form-item label="适用范围"><el-input v-model="form.scope" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="createVisible = false">取消</el-button><el-button type="primary" @click="submitCreate">保存</el-button></template>
    </el-dialog>

    <el-dialog v-model="shareVisible" title="申请全网共享" width="min(500px, 95vw)">
      <p class="kb-muted">后验验证的省级知识可申请共享；总部审核后决定发布、试用或退回。</p>
      <el-select v-model="shareScope" style="width: 100%; margin: 12px 0">
        <el-option v-for="item in ['全网', '同类省份', '沿海省份', '指定省份']" :key="item" :label="item" :value="item" />
      </el-select>
      <el-checkbox v-model="desensitized">已脱敏，并保留本省版本优先调用</el-checkbox>
      <template #footer><el-button @click="shareVisible = false">取消</el-button><el-button type="primary" @click="submitShare">提交总部审核</el-button></template>
    </el-dialog>

    <el-drawer v-model="factorVisible" title="因素图谱" size="min(740px, 95vw)">
      <p class="kb-muted">场景 → 因素 → 指标 → 机理关系</p>
      <div class="kb-list">
        <div v-for="factor in factors" :key="factor.id" class="kb-card">
          <div class="kb-card-head"><h3>{{ factor.name }}</h3><el-tag>{{ factor.cat }}</el-tag></div>
          <div class="kb-muted">场景：{{ factor.scenes.join('、') }} · 指标：{{ factor.inds.join('、') }} · 规则：{{ factor.rule || '—' }}</div>
          <p v-for="(mech, index) in factor.mechs" :key="index" class="kb-pre">{{ mech.lib }} · {{ mech.obj }}：{{ mech.rel }}</p>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<style lang="scss" scoped>
.type-card {
  text-align: left;
  padding: 14px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color);
  cursor: pointer;
  strong { display: block; font-size: 22px; margin-top: 8px; }
  &.selected { border: 2px solid var(--el-color-primary); }
}
</style>
