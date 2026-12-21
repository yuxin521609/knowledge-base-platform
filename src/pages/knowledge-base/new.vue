<script lang="ts" setup>
import type { Category, ManualEntry } from "./client/types"
import type { UnitFilterOptions, UnitTypeCode } from "./types"
import { useRoute, useRouter } from "vue-router"
import { clientMode, createKnowledgeUnit, getTaxonomy, getUnitFilterOptions } from "./api"
import { getCategories } from "./client/api"
import { errorText } from "./client/http"
import { confirmAction } from "./confirm"
import { unitFilterOptions } from "./constants"
import { getKnowledgeRole, getOwnRegion } from "./role"

defineOptions({ name: "KnowledgeBaseNew" })

const router = useRouter()
const route = useRoute()
const role = getKnowledgeRole()
const entry = ref(route.query.mode === "manual" ? "manual" : "")
const manualMode = computed(() => entry.value === "manual")
const type = ref<UnitTypeCode | "">(clientMode ? "" : unitFilterOptions.unitType.find(option => option.code === route.query.type || option.label === route.query.type)?.code as UnitTypeCode || "case")
const categoryCode = ref("")
const typeOptions = ref<UnitFilterOptions["unitType"]>([])
const values = ref<string[]>([])
const taxonomy = ref<Record<string, string[]>>({})
const saving = ref(false)
const attachment = ref<File>()
const clientFields = reactive({ title: "", subject: "", relation: "", object: "", content: "", time_text: "", source: "", scene: "", category_branch: "", scope: "全网" })
const manualFile = ref<File>()
const manualFileInput = ref<HTMLInputElement>()
const categories = ref<Category[]>([])
const manualCategories = computed(() => categories.value.filter(node => node.level === 1))
const manualBranchOptions = computed(() => categories.value.filter(node => node.level === 2 && node.path[0] === categories.value.find(item => item.code === categoryCode.value)?.path[0]))
const manualScopeOptions = ["全网", "福建", "蒙东", "江苏", "浙江", "广东", "山东", "河南", "河北", "安徽", "江西", "湖北", "湖南", "四川", "辽宁", "吉林", "黑龙江", "山西", "陕西", "重庆", "北京", "上海", "天津", "广西", "云南", "贵州", "甘肃", "新疆", "海南"]
const manualIndustryOptions = ["全社会用电", "第一产业", "第二产业", "第三产业", "城乡居民生活", "工业", "制造业", "采矿业", "煤炭开采和洗选业", "石油和天然气开采业", "黑色金属矿采选业", "有色金属矿采选业", "农副食品加工业", "食品制造业", "酒、饮料和精制茶制造业", "烟草制品业", "纺织", "纺织服装、服饰业", "皮革、毛皮及制鞋业", "木材加工", "家具制造业", "造纸和纸制品业", "印刷业", "文教工美体育用品制造业", "石油、煤炭及其他燃料加工业", "化工", "化学原料和化学制品制造业", "医药制造业", "化学纤维制造业", "橡胶和塑料制品业", "非金属矿物制品业", "水泥制造", "平板玻璃制造", "钢铁（黑色金属）", "有色金属冶炼和压延加工业", "电解铝", "金属制品业", "通用设备制造业", "专用设备制造业", "汽车制造业", "新能源整车制造", "铁路、船舶、航空航天设备", "电气机械和器材制造业", "光伏设备及元器件制造", "锂离子电池制造", "计算机、通信和电子设备制造业", "仪器仪表制造业", "电力、热力生产和供应业", "燃气生产和供应业", "水的生产和供应业", "建筑业", "交通运输、仓储和邮政业", "充换电服务业", "信息传输、软件和信息技术服务业", "数据中心", "批发和零售业", "住宿和餐饮业", "金融业", "房地产业", "租赁和商务服务业", "公共服务及管理组织"]
const clientTypes: Record<string, ManualEntry["type"]> = { fact: "事实知识", method: "方法知识", process: "流程知识", mechanism: "推理知识", case: "案例与经验", qa: "问答对" }
getCategories().then((data) => {
  categories.value = data.nodes
  const requested = manualCategories.value.find(option => option.code === route.query.type || option.path[0] === route.query.type) || manualCategories.value[0]
  categoryCode.value = requested?.code || ""
  type.value = Object.entries(clientTypes).find(([, label]) => label === requested?.path[0])?.[0] as UnitTypeCode || ""
}).catch(error => ElMessage.error(errorText(error)))
watch(type, () => {
  clientFields.category_branch = ""
})
watch(categoryCode, (code) => {
  clientFields.category_branch = ""
  const category = categories.value.find(item => item.code === code)
  type.value = Object.entries(clientTypes).find(([, label]) => label === category?.path[0])?.[0] as UnitTypeCode || ""
})

// 不同知识类型复用一套录入表单；字段顺序也决定保存时的正文顺序。
const fields: Partial<Record<UnitTypeCode, { label: string, placeholder?: string, multiline?: boolean }[]>> = {
  fact: [
    { label: "时间", placeholder: "如 2026 年 11 月上旬" },
    { label: "地区与对象", placeholder: "如 泉州 · 工业" },
    { label: "指标与数值", placeholder: "如 工业用电同比 −2.5%" },
    { label: "结论（一句话）" },
    { label: "出处", placeholder: "报告、系统或调研" }
  ],
  method: [
    { label: "方法名称" },
    { label: "适用场景与时间尺度", placeholder: "如 月度运行分析 · 月" },
    { label: "步骤（每行一步）", multiline: true },
    { label: "所需数据" },
    { label: "注意事项", multiline: true }
  ],
  qa: [
    { label: "问题", placeholder: "领导原话" },
    { label: "标准回答", multiline: true },
    { label: "所用数据与技能" },
    { label: "出处", placeholder: "最终答复报告" }
  ],
  case: [
    { label: "标题" },
    { label: "现象", multiline: true },
    { label: "原因", multiline: true },
    { label: "证据", multiline: true },
    { label: "数据" },
    { label: "出处" }
  ],
  process: [
    { label: "流程名称" },
    { label: "适用范围", placeholder: "如 月度运行分析 · 省级" },
    { label: "前置条件", multiline: true },
    { label: "执行步骤（每行一步）", multiline: true },
    { label: "产出与出处", multiline: true }
  ]
}

const hints: Partial<Record<UnitTypeCode, string>> = {
  fact: "某时某地发生了什么。写清时间、地区、指标和数值，便于问答引用。",
  method: "一类问题怎么分析。写成步骤，按场景调用。",
  qa: "领导常问的问题和标准回答。入库后进入问题库和评测集。",
  case: "按“现象—原因—证据—数据”四段写，会商时作为相似案例推送。",
  process: "把可复用的业务流程拆成前置条件、执行步骤和产出，便于后续调用。",
  mechanism: "按“场景 → 因素 → 指标 → 作用关系”结构化录入。"
}

const currentFields = computed(() => type.value ? fields[type.value] || [] : [])
const backToUnits = () => router.push({ path: "/knowledge-base", query: { tab: "units" } })
const flowNote = role === "qz" || role === "cf"
  ? `保存后：地市确认 → 提交${getOwnRegion()?.provinceName || (role === "qz" ? "福建" : "蒙东")}省审核`
  : role === "hq" ? "保存后进入通用库" : `保存后入${getOwnRegion()?.provinceName || (role === "fj" ? "福建" : "蒙东")}省级库（本单位认可）`

getTaxonomy().then(({ data }) => {
  taxonomy.value = data
}).catch(error => ElMessage.error(errorText(error)))
if (!clientMode) {
  getUnitFilterOptions().then(({ data }) => {
    typeOptions.value = data.unitType.filter(option => option.code !== "all")
    const requested = data.unitType.find(option => option.code === route.query.type || option.label === route.query.type)
    if (requested) type.value = requested.code as UnitTypeCode
  }).catch(error => ElMessage.error(errorText(error)))
}

function selectType(value: UnitTypeCode) {
  // 切换类型时清空旧表单，避免把上一类型的字段保存进新类型。
  type.value = value
  values.value = []
  attachment.value = undefined
}

function pickAttachment(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (!/\.(xlsx|docx|pdf)$/i.test(file.name)) {
    ElMessage.warning("仅支持 .xlsx、.docx、.pdf")
    return
  }
  attachment.value = file
}

function pickManualFile(event: Event) {
  manualFile.value = (event.target as HTMLInputElement).files?.[0]
}

function openManualFilePicker() {
  manualFileInput.value?.click()
}

function showUnconfigured() {
  ElMessage.info("暂未配置其他菜单：因素图谱")
}

async function save() {
  if (saving.value) return
  if (clientMode) {
    if (!type.value || !typeOptions.value.some(option => option.code === type.value)) {
      ElMessage.warning("请从后端分类字典选择知识类型")
      return
    }
    if (![clientFields.title, clientFields.content].every(value => value.trim())) {
      ElMessage.warning("请填写知识单元标题和内容")
      return
    }
    saving.value = true
    try {
      if (!await confirmAction("保存并进入审核", clientFields.title)) return
      await createKnowledgeUnit({
        role,
        type: type.value as UnitTypeCode,
        title: clientFields.title,
        content: clientFields.content,
        src: clientFields.source || "人工录入",
        scope: clientFields.scope,
        categoryBranch: clientFields.category_branch
      })
      ElMessage.success("已保存材料，请继续审核")
      await router.push({ path: "/knowledge-base", query: { tab: "units" } })
    } catch (error) {
      ElMessage.error(errorText(error))
    } finally {
      saving.value = false
    }
    return
  }
  // 将动态字段整理为“字段名：内容”，提交后返回知识单元列表。
  if (!type.value || !typeOptions.value.some(option => option.code === type.value)) {
    ElMessage.warning("知识类型选项尚未加载")
    return
  }
  const title = type.value === "fact" ? (values.value[3] || values.value[2]) : values.value[0]
  if (!title?.trim()) {
    ElMessage.warning("请至少填写标题或结论")
    return
  }
  const content = currentFields.value.map((field, index) => values.value[index]?.trim() ? `${field.label}：${values.value[index].trim()}` : "").filter(Boolean).join("\n")
  const sourceIndex = currentFields.value.findIndex(field => field.label === "出处")
  const src = sourceIndex >= 0 ? values.value[sourceIndex] || "人工录入" : "人工录入"
  if (!await confirmAction("保存知识", title)) return
  saving.value = true
  try {
    await createKnowledgeUnit({ role, type: type.value, title, content, src, scope: "", attachmentName: type.value === "case" ? attachment.value?.name : undefined })
    ElMessage.success("知识已录入")
    await backToUnits()
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <!-- 先选择录入方式，再按知识类型展示字段和保存入口。 -->
  <div class="app-container knowledge-flow-page">
    <div class="flow-topbar">
      <div class="flow-breadcrumb">
        <el-button link @click="backToUnits">
          知识单元
        </el-button><span>/</span><span>{{ manualMode ? '手动录入' : '新增知识' }}</span>
      </div><el-button class="flow-back" @click="backToUnits">
        ← 返回知识列表
      </el-button>
    </div>
    <h2>{{ manualMode ? '手动录入' : '新增知识：选一种方式' }}</h2>
    <div v-if="!manualMode" class="entry-grid">
      <button class="entry-card" @click="router.push({ path: '/knowledge-base', query: { tab: 'documents', flow: 'upload', from: 'new' } })">
        <strong>上传文档 <el-tag size="small">推荐</el-tag></strong><span>主入口。月报、专题、智能问答记录、常态分析；按模板抽成知识单元，逐条确认</span>
      </button>
      <button class="entry-card" :class="{ selected: entry === 'manual' }" @click="entry = 'manual'">
        <strong>直接录入</strong><span>没有现成文档时用，比如基层刚跟踪到的情况、一条经验；按类目表单填</span>
      </button>
      <button class="entry-card" :disabled="clientMode" title="后端暂无成果同步接口" @click="router.push({ path: '/knowledge-base', query: { tab: 'documents', source: 'experience' } })">
        <strong>从经验成果库选</strong><span>已发布成果不重复上传，选中后按模板抽取</span>
      </button>
    </div>

    <template v-if="entry === 'manual'">
      <div v-if="!clientMode" class="type-options">
        <el-button v-for="item in typeOptions" :key="item.code" :type="type === item.code ? 'primary' : 'default'" @click="selectType(item.code as UnitTypeCode)">
          {{ item.label }}
        </el-button>
      </div>
      <section class="manual-card">
        <p v-if="!clientMode" class="flow-hint">
          {{ type ? hints[type] : '请先加载后端知识分类' }}
        </p>
        <el-button v-if="!clientMode && type === 'mechanism'" type="primary" @click="showUnconfigured">
          打开因素机理录入（场景 → 因素 → 指标）
        </el-button>
        <template v-else>
          <el-form v-if="clientMode" label-position="top">
            <div class="manual-category-row">
              <el-form-item label="一级分类">
                <el-select v-model="categoryCode" style="width: 100%">
                  <el-option v-for="item in manualCategories" :key="item.code" :label="item.path[0]" :value="item.code" />
                </el-select>
              </el-form-item>
              <el-form-item label="二级分类">
                <el-select v-model="clientFields.category_branch" style="width: 100%">
                  <el-option v-for="item in manualBranchOptions" :key="item.code" :label="item.path[1]" :value="item.code" />
                </el-select>
              </el-form-item>
            </div>
            <el-form-item label="知识单元标题">
              <el-input v-model="clientFields.title" maxlength="200" placeholder="请输入知识单元标题" />
            </el-form-item>
            <el-form-item label="知识单元内容">
              <el-input v-model="clientFields.content" type="textarea" :rows="7" maxlength="2800" placeholder="请输入知识单元内容" />
            </el-form-item>
            <section class="manual-meta-panel">
              <h3>标签选项</h3>
              <el-form-item label="出处">
                <div class="manual-source-row">
                  <el-input v-model="clientFields.source" maxlength="160" placeholder="未上传文件时，可在此填写文档来源信息" /><el-button class="manual-upload-button" @click="openManualFilePicker">
                    上传文件
                  </el-button><input ref="manualFileInput" type="file" accept=".docx,.pdf,.xlsx" hidden @change="pickManualFile">
                </div>
                <span v-if="manualFile" class="manual-file-name">已选择：{{ manualFile.name }}</span>
              </el-form-item>
              <div class="manual-meta-row">
                <el-form-item label="适用范围">
                  <el-select v-model="clientFields.scope" style="width: 100%">
                    <el-option v-for="item in manualScopeOptions" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
                <el-form-item label="分析维度">
                  <el-select v-model="clientFields.time_text" style="width: 100%">
                    <el-option label="日" value="日" /><el-option label="月" value="月" /><el-option label="季" value="季" /><el-option label="年" value="年" />
                  </el-select>
                </el-form-item>
                <el-form-item label="行业">
                  <el-select v-model="clientFields.scene" filterable clearable style="width: 100%" placeholder="请选择行业">
                    <el-option v-for="item in manualIndustryOptions" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </div>
              <div class="manual-meta-row manual-meta-row--short">
                <el-form-item label="贡献人">
                  <el-input model-value="平台登录人" disabled />
                </el-form-item>
                <el-form-item label="入库时间">
                  <el-input model-value="当前时间" disabled />
                </el-form-item>
              </div>
            </section>
          </el-form>
          <el-form v-else label-position="top">
            <el-form-item v-for="(field, index) in currentFields" :key="field.label" :label="field.label">
              <el-input v-model="values[index]" :type="field.multiline ? 'textarea' : 'text'" :rows="field.multiline ? 3 : undefined" :placeholder="field.placeholder" />
              <div v-if="type === 'case' && field.label === '数据'" class="attachment-picker">
                <label>↑ 上传<input type="file" accept=".xlsx,.docx,.pdf" @change="pickAttachment"></label><span>选填 · 补充上传材料，支持 .xlsx、.docx、.pdf</span><div v-if="attachment">
                  已选材料：{{ attachment.name }} <el-button link @click="attachment = undefined">
                    移除
                  </el-button>
                </div>
              </div>
            </el-form-item>
          </el-form>
          <div class="form-actions">
            <el-button @click="backToUnits">
              取消
            </el-button><el-button type="primary" :loading="saving" @click="save">
              保存
            </el-button><span v-if="!clientMode" class="flow-hint">{{ flowNote }}</span>
          </div>
        </template>
      </section>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.knowledge-flow-page {
  --kb-ink: #172b4d;
  --kb-muted: #5f718b;
  --kb-line: #dce4ef;
  --kb-color-primary: #2455c8;
  --kb-color-primary-light-9: #eef3ff;
  width: 100%;
  padding: 0 0 18px;
  color: var(--kb-ink);
}

.flow-topbar,
.flow-breadcrumb,
.type-options,
.tag-options,
.form-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.flow-topbar {
  justify-content: space-between;
  min-height: 36px;
}

.flow-breadcrumb,
.flow-hint {
  color: var(--kb-muted);
  font-size: 13px;
  line-height: 1.6;
}

.flow-breadcrumb :deep(.kb-button) {
  font-size: 13px;
}
.flow-back {
  border-color: #b8c9e9;
  color: #2455c8;
  background: #fff;
  font-weight: 600;
}
.flow-back:hover {
  background: #eef3ff;
}
h2 {
  margin: 12px 0 16px;
  font-size: 18px;
  line-height: 1.35;
}

.entry-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.entry-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 138px;
  padding: 22px 24px;
  text-align: left;
  color: var(--kb-ink);
  border: 1px solid var(--kb-line);
  border-radius: 14px;
  background: #fff;
  cursor: pointer;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.entry-card:hover,
.entry-card:focus-visible {
  border-color: #8eaae4;
  box-shadow: 0 5px 18px rgb(31 79 196 / 9%);
}
.entry-card.selected {
  border: 2px solid #2455c8;
  padding: 21px 23px;
}
.entry-card strong {
  font-size: 17px;
  line-height: 1.4;
}
.entry-card span {
  color: #425570;
  font-size: 14px;
  line-height: 1.65;
}
.entry-card :deep(.kb-tag) {
  --kb-tag-bg-color: #eef3ff;
  --kb-tag-border-color: #d2dff8;
  --kb-tag-text-color: #2455c8;
  margin-left: 4px;
  color: #2455c8;
}
.entry-grid + .flow-hint {
  margin: 16px 0 22px;
}

.type-options {
  margin: 0 0 18px;
}
.type-options :deep(.kb-button) {
  min-width: 88px;
  height: 38px;
  margin: 0;
  border-radius: 22px;
}
.manual-card {
  width: min(100%, 920px);
  padding: 20px;
  border: 1px solid var(--kb-line);
  border-radius: 14px;
  background: #fff;
}

.manual-card > .flow-hint {
  margin: 0 0 18px;
  color: #425570;
}
.manual-card :deep(.kb-form-item) {
  margin-bottom: 14px;
}
.manual-card :deep(.kb-form-item__label) {
  margin-bottom: 6px;
  color: var(--kb-ink);
  font-size: 14px;
  font-weight: 600;
}
.manual-card :deep(.kb-input__wrapper) {
  min-height: 35px;
}
.manual-card :deep(.kb-textarea__inner) {
  min-height: 160px;
}
.manual-category-row,
.manual-meta-row {
  display: grid;
  grid-template-columns: minmax(0, 200px) minmax(0, 220px);
  gap: 16px;
}
.manual-meta-panel {
  margin-top: 8px;
  padding: 16px;
  border: 1px solid var(--kb-line);
  border-radius: 12px;
}
.manual-meta-panel h3 {
  margin: 0 0 18px;
  font-size: 16px;
}
.manual-meta-row {
  grid-template-columns: minmax(0, 160px) minmax(0, 120px) minmax(0, 236px);
  gap: 16px;
}
.manual-meta-row--short {
  grid-template-columns: repeat(2, minmax(0, 180px));
}
.manual-source-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.manual-source-row :deep(.kb-input) {
  flex: 0 0 600px;
  width: 600px;
}
.manual-upload-button {
  flex: 0 0 auto;
}
.manual-file-name {
  display: block;
  margin-top: 6px;
  color: var(--kb-muted);
  font-size: 12px;
}
.attachment-picker {
  width: 100%;
  margin-top: 8px;
  color: var(--kb-muted);
  font-size: 12px;
}
.attachment-picker label {
  position: relative;
  display: inline-block;
  margin-right: 8px;
  padding: 5px 12px;
  border: 1px solid var(--kb-line);
  border-radius: 6px;
  color: #2455c8;
  cursor: pointer;
}
.attachment-picker label input {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  cursor: pointer;
}
.tag-options {
  margin: 6px 0 0;
  color: var(--kb-ink);
  font-size: 14px;
  font-weight: 600;
}
.tag-options :deep(.kb-button) {
  margin: 0;
  border-radius: 20px;
}
.form-actions {
  margin-top: 14px;
}
.form-actions :deep(.kb-button) {
  min-width: 76px;
  margin: 0;
}
.form-actions .flow-hint {
  margin-left: 2px;
}

@media (max-width: 900px) {
  .entry-grid {
    grid-template-columns: 1fr;
  }
  .entry-card {
    min-height: 0;
  }
  .manual-card {
    padding: 18px;
  }
  .manual-category-row,
  .manual-meta-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
