<script setup lang="ts">
import { clientMode } from "../api"

const expertActionsAvailable = computed(() => !clientMode)
interface Expert { name: string, organization: string, role: string }
const experts = ref<Expert[]>([
  { name: "张明", organization: "国家电网有限公司", role: "柔性专家" },
  { name: "李静", organization: "国网福建省电力有限公司", role: "柔性专家" },
  { name: "王强", organization: "国网福建省电力有限公司泉州供电公司", role: "柔性专家" },
  { name: "王教授", organization: "国网福建省电力有限公司", role: "柔性专家" }
])
const expertDialog = ref<"add" | "edit" | "import">()
const editingExpert = ref<Expert>()
const expertForm = reactive<Expert>({ name: "", organization: "国家电网有限公司", role: "柔性专家" })
const importFile = ref<File>()
const organizations = ["国家电网有限公司", "国网福建省电力有限公司", "国网福建省电力有限公司泉州供电公司"]

function openExpertDialog(mode: "add" | "edit", expert?: Pick<Expert, "name" | "organization" | "role">) {
  expertDialog.value = mode
  editingExpert.value = expert
  expertForm.name = expert?.name || ""
  expertForm.organization = expert?.organization || "国家电网有限公司"
  expertForm.role = expert?.role || "柔性专家"
}

function saveExpert() {
  if (!expertForm.name.trim()) return ElMessage.warning("请输入专家姓名")
  if (editingExpert.value) Object.assign(editingExpert.value, { ...expertForm, name: expertForm.name.trim() })
  else experts.value.push({ ...expertForm, name: expertForm.name.trim() })
  expertDialog.value = undefined
  ElMessage.success(editingExpert.value ? "已保存专家信息" : "已新增专家")
}

function importExperts() {
  if (!importFile.value) return ElMessage.warning("请选择 Excel 文件")
  experts.value.push({ name: "导入专家", organization: "国网福建省电力有限公司", role: "柔性专家" })
  expertDialog.value = undefined
  importFile.value = undefined
  ElMessage.success("已导入 Mock 专家数据")
}

function downloadTemplate() {
  const content = "姓名,所属组织,角色\n张三,国家电网有限公司,柔性专家\n李四,国网福建省电力有限公司,省公司分析专责\n"
  const url = URL.createObjectURL(new Blob([`\ufeff${content}`], { type: "text/csv;charset=utf-8" }))
  const link = document.createElement("a")
  link.href = url
  link.download = "专家导入模板.csv"
  link.click()
  URL.revokeObjectURL(url)
}

async function removeExpert(name: string) {
  await ElMessageBox.confirm(`确定回收专家“${name}”吗？`, "回收确认", { type: "warning", confirmButtonText: "确认回收", cancelButtonText: "取消" })
  experts.value = experts.value.filter(item => item.name !== name)
  ElMessage.success("已移除 Mock 专家")
}
</script>

<template>
  <div class="operations-admin-page">
    <div class="operations-admin-nav">
      <span class="operations-admin-nav__item is-active">专家管理</span>
    </div>

    <el-alert
      :title="clientMode ? '专家目录接口尚未提供，当前仅展示运营页面结构。' : '当前使用 Mock 专家数据，可直接测试新增、导入和移除流程。'"
      type="info"
      :closable="false"
      show-icon
    />

    <section class="expert-card">
      <div class="expert-card__heading">
        <h2>专家管理</h2>
        <div class="expert-card__actions">
          <el-button type="primary" :disabled="!expertActionsAvailable" @click="openExpertDialog('add')">
            +新增专家
          </el-button><el-button :disabled="!expertActionsAvailable" @click="expertDialog = 'import'">
            一键导入
          </el-button>
        </div>
      </div>

      <el-table :data="experts" class="expert-table" min-height="280">
        <el-table-column prop="name" label="姓名" min-width="180" />
        <el-table-column prop="organization" label="所属组织" min-width="360" />
        <el-table-column prop="role" label="角色" min-width="180" />
        <el-table-column label="操作" min-width="180">
          <template #default="{ row }">
            <template v-if="expertActionsAvailable">
              <el-button link @click="openExpertDialog('edit', row as Expert)">
                编辑
              </el-button>
              <el-button link type="danger" @click="removeExpert(row.name)">
                回收
              </el-button>
            </template>
            <span v-else class="expert-table__hint">后端接口接入后可操作</span>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-dialog class="expert-dialog" :model-value="!!expertDialog" :title="expertDialog === 'add' ? '新增专家' : expertDialog === 'edit' ? '编辑专家' : '一键导入专家'" width="1020px" @close="expertDialog = undefined">
      <template v-if="expertDialog === 'import'">
        <el-upload class="expert-upload" drag :auto-upload="false" :show-file-list="true" accept=".xlsx,.xls,.csv" :limit="1" @change="file => importFile = file.raw">
          <div class="expert-upload__icon">
            ↑
          </div>
          <strong>点击选择 Excel 文件（.xlsx / .xls）</strong>
          <p>上传后自动解析，请在列表中核对后再导入</p>
        </el-upload>
      </template>
      <el-form v-else label-position="top">
        <el-form-item label="姓名">
          <el-input v-model="expertForm.name" />
        </el-form-item>
        <el-form-item label="所属组织">
          <el-select v-model="expertForm.organization" style="width: 100%">
            <el-option v-for="item in organizations" :key="item" :label="item" :value="item" />
          </el-select>
        </el-form-item>
        <el-form-item label="角色">
          <el-select v-model="expertForm.role" style="width: 100%">
            <el-option label="国网总部·知识运营组" value="国网总部·知识运营组" /><el-option label="省公司·分析专责" value="省公司·分析专责" /><el-option label="地市公司·分析专责" value="地市公司·分析专责" /><el-option label="柔性专家" value="柔性专家" />
          </el-select>
        </el-form-item>
        <el-form-item :label="expertDialog === 'edit' ? '变更原因' : '备注'">
          <el-input type="textarea" />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="expert-dialog__footer">
          <el-button v-if="expertDialog === 'import'" @click="downloadTemplate">
            下载导入模板
          </el-button>
          <span v-else />
          <div>
            <el-button @click="expertDialog = undefined">
              取消
            </el-button>
            <el-button type="primary" @click="expertDialog === 'import' ? importExperts() : saveExpert()">
              {{ expertDialog === 'import' ? '批量导入' : '保存' }}
            </el-button>
          </div>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped lang="scss">
.operations-admin-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 100%;
  padding: 16px 0 24px;
  background: #fff;
}

.operations-admin-nav {
  display: flex;
  align-items: center;
}

.operations-admin-nav__item {
  padding: 9px 20px;
  border-radius: 22px;
  color: #fff;
  background: #2f6fe4;
  font-size: 15px;
  line-height: 1;
}

.expert-card {
  padding: 24px 28px 28px;
  border: 1px solid #dce4ef;
  border-radius: 14px;
  background: #fff;
}

.expert-card__heading {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 18px;
}

.expert-card__heading h2 {
  margin: 0;
  color: #172b4d;
  font-size: 22px;
}

.expert-card__actions {
  display: flex;
  gap: 10px;
  margin-left: auto;
}

.expert-table :deep(.kb-table__header-wrapper th) {
  background: #f5f7fa;
  color: #334e72;
}

.expert-table__hint {
  color: #8e99a8;
  font-size: 12px;
}

.expert-upload {
  width: 100%;
}

.expert-upload :deep(.el-upload-dragger) {
  width: 100%;
  padding: 34px 20px 26px;
  border: 1px dashed #b9c9e5;
  border-radius: 12px;
  background: #fbfdff;
}

.expert-upload__icon {
  margin-bottom: 8px;
  color: #168b72;
  font-size: 38px;
  line-height: 1;
}

.expert-upload strong {
  display: block;
  color: #334e72;
  font-size: 16px;
}

.expert-upload p {
  margin: 8px 0 0;
  color: #8e99a8;
}

.expert-dialog__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.expert-dialog__footer > div {
  display: flex;
  gap: 10px;
}

@media (max-width: 720px) {
  .expert-card {
    padding: 18px;
  }

  .expert-card__heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .expert-card__actions {
    margin-left: 0;
  }
}
</style>
