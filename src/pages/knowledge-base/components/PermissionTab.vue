<script lang="ts" setup>
import type { PermissionData, PermissionUser, RoleCode } from "../types"
import { getPermissions, revokePermissionUser, savePermissionUser, togglePermission } from "../api"
import { confirmAction } from "../confirm"

const props = defineProps<{ role: RoleCode }>()
const emit = defineEmits<{ changed: [] }>()

const permission = ref<PermissionData>()
const loading = ref(false)
const tab = ref("roles")
const selectedRole = ref("hq_ops")
const permQuery = ref("")
const permCat = ref("全部")
const previewId = ref("")
const userDialog = ref(false)
const editingId = ref("")
const userForm = reactive({ name: "", org: "总部", role: "prov", until: "2026-12-31", reason: "" })
const untilLong = ref(false)
const isHq = computed(() => props.role === "hq")

const tabs = [{ key: "roles", label: "角色模板" }, { key: "scope", label: "数据范围" }, { key: "users", label: "人员授权" }, { key: "preview", label: "权限查询" }, { key: "audit", label: "操作日志" }]
const itemGroups = {
  funcs: ["智能问答", "知识", "文档库", "待办", "运营", "规则库", "分析工具箱", "分类与标签", "权限管理", "全平台查看"],
  libs: ["通用库·上传", "通用库·维护", "通用库·只读", "省知识库·上传", "省知识库·维护", "省知识库·只读"],
  orgs: ["总部", "省公司", "地市公司", "专家组"],
  flows: ["地市录入", "地市确认", "省级审核", "专家认证", "入省级库", "后验验证", "申请共享", "总部审核", "入通用库"]
}
const roleLabels: Record<string, string> = { hq_admin: "国网总部·知识运营组", hq_ops: "国网总部·知识运营组", prov: "省公司·分析专责", city: "地市公司·分析专责", expert: "柔性专家" }
const roleOptions = [{ id: "hq_ops", label: "国网总部·知识运营组" }, { id: "prov", label: "省公司·分析专责" }, { id: "city", label: "地市公司·分析专责" }, { id: "expert", label: "柔性专家" }]
const orgOptions = ["总部", "福建省公司", "蒙东省公司", "泉州市公司", "赤峰市公司", "柔性专家 · 纺织、外贸"]
const permCats = ["全部", "总部", "省公司", "地市公司", "专家组"]
const matrixTip = "点击权限项即可勾选或取消；变更会写入操作日志。"

const selectedRoleData = computed(() => permission.value?.roles.find(item => item.id === selectedRole.value))
const roleRows = computed(() => permission.value?.roles.map(item => ({ ...item, selected: item.id === selectedRole.value })) || [])
const funcItems = computed(() => (selectedRoleData.value ? itemGroups.funcs.map(label => ({ label, on: selectedRoleData.value!.funcs.includes(label) })) : []))
const scopeGroups = computed(() => {
  const cfg = selectedRoleData.value
  if (!cfg) return []
  const itemsOf = (key: "libs" | "orgs" | "flows") => itemGroups[key].map(label => ({ label, on: cfg[key].includes(label) }))
  return [
    { title: "库房范围", desc: "按库房分类选择上传、维护、只读权限", groups: [{ title: "通用库", items: itemsOf("libs").filter(item => item.label.startsWith("通用库·")) }, { title: "省知识库", items: itemsOf("libs").filter(item => item.label.startsWith("省知识库·")) }], items: [] as { label: string, on: boolean }[] },
    { title: "组织范围", desc: "可管理哪些组织的人员与知识", groups: [] as { title: string, items: { label: string, on: boolean }[] }[], items: itemsOf("orgs") },
    { title: "流程环节", desc: "地市公司→录入/确认；省公司→审核/入库/共享；柔性专家→认证；总部知识运营→后验/审核/入库", groups: [] as { title: string, items: { label: string, on: boolean }[] }[], items: itemsOf("flows") }
  ]
})
const userRows = computed(() => permission.value?.users.map(item => ({ ...item, roleLabel: roleLabels[item.role] || item.role })) || [])

function categoryOf(user: PermissionUser) {
  if (user.role === "hq_ops" || user.role === "hq_admin") return "总部"
  if (user.role === "prov") return "省公司"
  if (user.role === "city") return "地市公司"
  return "专家组"
}
const hasFilter = computed(() => !!permQuery.value.trim() || permCat.value !== "全部")
const matchedUsers = computed(() => (permission.value?.users || []).filter(item => {
  const query = permQuery.value.trim()
  return (!query || item.name.includes(query) || item.org.includes(query)) && (permCat.value === "全部" || categoryOf(item) === permCat.value)
}))
const previewUser = computed(() => (permission.value?.users || []).find(item => item.id === previewId.value))
const previewConfig = computed(() => previewUser.value ? permission.value?.roles.find(item => item.id === previewUser.value!.role) : undefined)
const previewSummary = computed(() => {
  const user = previewUser.value
  const cfg = previewConfig.value
  if (!user || !cfg) return "暂无授权用户"
  const scope = user.role === "hq_ops" ? "通用库维护 · 省知识库只读" : user.role === "prov" ? "省知识库维护" : user.role === "city" ? "省知识库上传" : "通用库只读 · 省知识库只读"
  return `最终权限 = 功能权限 ∩ 数据权限 ∩ 流程权限。${user.name} 可见 ${cfg.funcs.length} 个功能、${cfg.libs.length} 类库房，可参与 ${cfg.flows.length} 个流程环节；数据范围限定为“${scope}”。`
})

const myRoleId = computed(() => props.role === "ex" ? "expert" : props.role === "qz" || props.role === "cf" ? "city" : props.role === "hq" ? "hq_ops" : "prov")
const myConfig = computed(() => permission.value?.roles.find(item => item.id === myRoleId.value))
// const myScope = computed(() => props.role === "ex" ? "通用库只读 · 省知识库只读" : props.role === "qz" || props.role === "cf" ? "省知识库上传" : props.role === "hq" ? "通用库维护 · 省知识库只读" : "省知识库维护")
const myCards = computed(() => [
  { title: "功能权限", tone: "green", items: myConfig.value?.funcs || [] },
  { title: "库房", tone: "green", items: myConfig.value?.libs || [] },
  { title: "组织范围", tone: "gray", items: myConfig.value?.orgs || [] },
  { title: "可参与流程", tone: "flow", items: myConfig.value?.flows || [] }
])

async function refresh() {
  loading.value = true
  try {
    permission.value = (await getPermissions()).data
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    loading.value = false
  }
}

async function pickTab(key: string) {
  tab.value = key
}

async function toggleItem(group: "funcs" | "libs" | "orgs" | "flows", label: string) {
  if (!isHq.value) {
    ElMessage.info("仅总部可修改权限配置")
    return
  }
  const on = selectedRoleData.value?.[group].includes(label)
  if (!await confirmAction(on ? "取消权限项" : "勾选权限项", `${selectedRoleData.value?.name || "角色"} · ${label}`)) return
  try {
    permission.value = (await togglePermission(props.role, selectedRole.value, group, label)).data
    emit("changed")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

function openAdd() {
  editingId.value = ""
  untilLong.value = false
  Object.assign(userForm, { name: "", org: "总部", role: "prov", until: "2026-12-31", reason: "" })
  userDialog.value = true
}

function openEdit(user: PermissionUser) {
  editingId.value = user.id
  untilLong.value = user.until === "长期"
  Object.assign(userForm, { name: user.name, org: user.org, role: user.role, until: user.until === "长期" ? "2026-12-31" : user.until, reason: "" })
  userDialog.value = true
}

async function saveUser() {
  if (!userForm.name.trim() || !userForm.org.trim()) {
    ElMessage.warning("请填写姓名与所属组织")
    return
  }
  if (!await confirmAction(editingId.value ? "修改授权" : "分配角色", `${userForm.name.trim()} → ${roleLabels[userForm.role] || userForm.role}`)) return
  try {
    const payload: PermissionUser & { reason?: string } = { id: editingId.value, name: userForm.name, org: userForm.org, role: userForm.role, until: untilLong.value ? "长期" : userForm.until, status: "生效", reason: userForm.reason }
    permission.value = (await savePermissionUser(props.role, payload)).data
    userDialog.value = false
    ElMessage.success(editingId.value ? "授权已更新" : "授权已保存")
    emit("changed")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

async function revoke(user: PermissionUser) {
  if (!await confirmAction("收回授权", `${user.name} · ${roleLabels[user.role] || user.role}`)) return
  try {
    permission.value = (await revokePermissionUser(props.role, user.id)).data
    ElMessage.success(`已收回 ${user.name} 的授权`)
    emit("changed")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

watch(() => props.role, refresh, { immediate: true })
</script>

<template>
  <div class="permission-root" v-loading="loading">
    <template v-if="isHq">
      <div class="perm-chips"><button v-for="item in tabs" :key="item.key" type="button" class="perm-chip" :class="{ on: tab === item.key }" @click="pickTab(item.key)">{{ item.label }}</button></div>

      <template v-if="tab === 'roles'">
        <div class="perm-columns">
          <section class="kb-card perm-card"><h3>角色模板（内置）</h3><div class="perm-table-wrap"><table class="perm-table"><thead><tr><th>角色</th><th>类型</th><th>功能</th><th>范围</th><th>流程</th></tr></thead><tbody><tr v-for="item in roleRows" :key="item.id" :class="{ picked: item.selected }"><td><button type="button" class="perm-link" @click="selectedRole = item.id">{{ item.name }}</button><div class="perm-desc">{{ item.desc }}</div></td><td>{{ item.type }}</td><td>{{ item.funcs.length }}</td><td>{{ item.libs.length + item.orgs.length }}</td><td>{{ item.flows.length }}</td></tr></tbody></table></div></section>
          <section class="kb-card perm-card"><h3>{{ selectedRoleData?.name }} · 功能权限</h3><p class="perm-desc">{{ selectedRoleData?.desc }}</p><div class="perm-pills"><button v-for="item in funcItems" :key="item.label" type="button" class="perm-pill" :class="{ on: item.on }" @click="toggleItem('funcs', item.label)">{{ item.on ? '✓' : '○' }} {{ item.label }}</button></div><p class="perm-tip">{{ matrixTip }}</p></section>
        </div>
      </template>

      <template v-else-if="tab === 'scope'">
        <section class="kb-card perm-card">
          <h3>数据范围配置</h3>
          <p class="perm-desc">选择角色后配置库房、组织和流程范围；点击即可勾选或取消。</p>
          <div class="perm-pills"><button v-for="item in roleRows" :key="item.id" type="button" class="perm-chip" :class="{ on: item.selected }" @click="selectedRole = item.id">{{ item.name }}</button></div>
          <div v-for="group in scopeGroups" :key="group.title" class="perm-scope-group"><div class="perm-scope-title">{{ group.title }} <span>· {{ group.desc }}</span></div><template v-if="group.groups.length"><div v-for="sub in group.groups" :key="sub.title" class="perm-sub-group"><span class="perm-desc">{{ sub.title }}</span><div class="perm-pills"><button v-for="item in sub.items" :key="item.label" type="button" class="perm-pill" :class="{ on: item.on }" @click="toggleItem('libs', item.label)">{{ item.on ? '✓' : '○' }} {{ item.label }}</button></div></div></template><div v-else class="perm-pills"><button v-for="item in group.items" :key="item.label" type="button" class="perm-pill" :class="{ on: item.on }" @click="toggleItem(group.title === '组织范围' ? 'orgs' : 'flows', item.label)">{{ item.on ? '✓' : '○' }} {{ item.label }}</button></div></div>
          <p class="perm-tip">{{ matrixTip }}</p>
        </section>
      </template>

      <template v-else-if="tab === 'users'">
        <section class="kb-card perm-card"><div class="perm-heading"><h3>人员授权</h3><el-button type="primary" size="small" @click="openAdd">＋ 新增授权</el-button></div><el-table :data="userRows"><el-table-column prop="name" label="姓名" min-width="120" /><el-table-column prop="org" label="所属组织" min-width="200" /><el-table-column prop="roleLabel" label="角色" min-width="180" /><el-table-column prop="until" label="有效期至" min-width="130" /><el-table-column prop="status" label="状态" width="90" /><el-table-column label="操作" width="150"><template #default="{ row }"><el-button size="small" @click="openEdit(row as PermissionUser)">编辑</el-button><el-button size="small" @click="revoke(row as PermissionUser)">收回</el-button></template></el-table-column></el-table></section>
        <section class="kb-card perm-card perm-note"><b>授权判定顺序：</b>用户级显式拒绝 → 用户级显式允许 → 组织继承角色 → 角色模板默认权限 → 系统默认拒绝。跨省授权、修改角色模板、分配超级管理员需二次确认。</section>
      </template>

      <template v-else-if="tab === 'preview'">
        <section class="kb-card perm-card"><h3>权限查询</h3><div class="perm-search"><el-input v-model="permQuery" placeholder="输入人名搜索" style="width: 220px" /><button v-for="item in permCats" :key="item" type="button" class="perm-chip" :class="{ on: permCat === item }" @click="permCat = item; previewId = ''">{{ item }}</button></div><template v-if="hasFilter"><div class="perm-pills"><button v-for="item in matchedUsers" :key="item.id" type="button" class="perm-chip" :class="{ on: previewId === item.id }" @click="previewId = item.id">{{ item.name }} · {{ roleLabels[item.role] || item.role }}</button></div><span v-if="!matchedUsers.length" class="perm-desc">未找到匹配人员，请调整关键词或分类</span></template><p v-else class="perm-desc">请输入人名，或选择人员分类进行查询</p><template v-if="previewUser"><div class="perm-summary">{{ previewSummary }}</div><div class="perm-preview-grid"><div class="kb-card perm-card"><h4>可见菜单 / 按钮</h4><div class="perm-pills"><span v-for="label in previewConfig?.funcs || []" :key="label" class="perm-pill green">{{ label }}</span></div></div><div class="kb-card perm-card"><h4>库房范围</h4><div class="perm-pills"><span v-for="label in previewConfig?.libs || []" :key="label" class="perm-pill green">{{ label }}</span></div></div><div class="kb-card perm-card"><h4>可处理流程环节</h4><div class="perm-pills"><span v-for="label in previewConfig?.flows || []" :key="label" class="perm-pill green">{{ label }}</span></div></div></div></template></section>
      </template>

      <template v-else-if="tab === 'audit'">
        <section class="kb-card perm-card"><h3>操作日志</h3><el-table :data="permission?.audit || []"><el-table-column prop="time" label="时间" min-width="170" /><el-table-column prop="by" label="操作人" min-width="150" /><el-table-column prop="act" label="动作" min-width="120" /><el-table-column prop="change" label="变更内容" min-width="280" /><el-table-column prop="reason" label="原因" min-width="140" /></el-table></section>
      </template>
    </template>

    <template v-else>
      <section class="kb-card perm-card"><h3>我的权限</h3><p class="perm-desc">以下为当前身份拥有的权限；角色与授权范围由总部统一配置，如需变更请联系总部。</p><div class="my-perm-grid"><div v-for="card in myCards" :key="card.title" class="kb-card perm-card"><h4>{{ card.title }}</h4><div class="perm-pills"><span v-for="label in card.items" :key="label" class="perm-pill" :class="card.tone">{{ label }}</span></div></div></div></section>
    </template>

    <el-dialog v-model="userDialog" :title="editingId ? '编辑授权' : '新增授权'" width="560px">
      <div class="perm-form"><label>姓名</label><el-input v-model="userForm.name" placeholder="请输入姓名" /><label>所属组织</label><el-select v-model="userForm.org" filterable allow-create><el-option v-for="item in orgOptions" :key="item" :label="item" :value="item" /></el-select><label>角色</label><el-select v-model="userForm.role"><el-option v-for="item in roleOptions" :key="item.id" :label="item.label" :value="item.id" /></el-select><p class="perm-desc">角色决定该人员的操作范围，无需单独配置</p><label>有效期至</label><div class="perm-until"><el-date-picker v-model="userForm.until" type="date" value-format="YYYY-MM-DD" placeholder="选择有效期" :disabled="untilLong" style="width: 100%" /><el-checkbox v-model="untilLong">长期</el-checkbox></div><label>{{ editingId ? '变更原因' : '备注' }}</label><el-input v-model="userForm.reason" type="textarea" :rows="3" :placeholder="editingId ? '请填写变更原因' : '备注信息（可选）'" /></div>
      <template #footer><el-button @click="userDialog = false">取消</el-button><el-button type="primary" @click="saveUser">保存授权</el-button></template>
    </el-dialog>
  </div>
</template>

<style scoped>
.permission-root { display: flex; flex-direction: column; gap: 14px; }
.perm-chips, .perm-pills, .perm-search { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.perm-chip, .perm-pill { border: 1px solid #cbd2dc; background: #fff; color: #3a4655; border-radius: 16px; padding: 5px 11px; font-size: 12px; cursor: pointer; }
.perm-chip.on { background: #2F6FE4; border-color: #2F6FE4; color: #fff; }
.perm-pill.on { background: #E8F1FE; border-color: #B6D2F7; color: #2563EB; }
.perm-pill.green { background: #ebf6f0; border-color: #d3eadc; color: #0a5b46; cursor: default; }
.perm-pill.flow { background: #e6f6f1; border-color: #cdeae0; color: #1b9e84; cursor: default; }
.perm-columns, .my-perm-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.perm-preview-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-top: 12px; }
.my-perm-grid { margin-top: 4px; }
.perm-until { display: flex; align-items: center; gap: 12px; }
.perm-until :deep(.el-checkbox) { white-space: nowrap; }
.perm-card { padding: 16px 18px; min-width: 0; }
.perm-card h3 { margin: 0 0 10px; font-size: 16px; }
.perm-card h4 { margin: 0 0 8px; font-size: 13px; }
.perm-heading { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.perm-desc { margin: 0 0 10px; color: #56616f; font-size: 12px; line-height: 1.6; }
.perm-tip { margin: 14px 0 0; color: #56616f; font-size: 12px; }
.perm-table-wrap { overflow-x: auto; }
.perm-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.perm-table th { text-align: left; color: #56616f; background: #f7f8fa; font-weight: 600; padding: 9px 12px; border-bottom: 1px solid #e3e7ed; }
.perm-table td { padding: 10px 12px; border-bottom: 1px solid #edf0f4; vertical-align: middle; }
.perm-table tr.picked { background: #F2F7FF; font-weight: 600; }
.perm-link { border: 0; background: transparent; color: #2F6FE4; font-weight: 600; cursor: pointer; padding: 0; font-size: 13px; }
.perm-scope-group { border-top: 1px solid #edf0f4; margin-top: 14px; padding-top: 12px; }
.perm-scope-title { font-size: 13px; font-weight: 600; }
.perm-scope-title span { font-weight: 400; color: #56616f; }
.perm-sub-group { margin-top: 8px; }
.perm-note { font-size: 13px; line-height: 1.8; }
.perm-summary { background: #f7f8fa; border-radius: 10px; padding: 10px 14px; margin-top: 12px; font-size: 13px; line-height: 1.7; }
.perm-form { display: flex; flex-direction: column; gap: 8px; }
.perm-form label { font-size: 13px; font-weight: 600; color: #17212e; margin-top: 4px; }
.perm-form .perm-desc { margin: 0; }
@media (max-width: 1200px) {
  .perm-columns, .perm-preview-grid, .my-perm-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
