<script setup lang="ts">
const expertActionsAvailable = false
const experts = [
  { name: "张明", organization: "国家电网有限公司", role: "柔性专家" },
  { name: "李静", organization: "国网福建省电力有限公司", role: "柔性专家" },
  { name: "王强", organization: "国网福建省电力有限公司泉州供电公司", role: "柔性专家" },
  { name: "王教授", organization: "国网福建省电力有限公司", role: "柔性专家" }
]
</script>

<template>
  <div class="operations-admin-page">
    <div class="operations-admin-nav">
      <span class="operations-admin-nav__item is-active">专家管理</span>
    </div>

    <el-alert
      title="专家目录接口尚未提供，当前仅展示运营页面结构；新增、导入、编辑和收回功能待后端接口开放后启用。"
      type="info"
      :closable="false"
      show-icon
    />

    <section class="expert-card">
      <div class="expert-card__heading">
        <h2>专家管理</h2>
        <div class="expert-card__actions">
          <el-button type="primary" :disabled="!expertActionsAvailable">
            +新增专家
          </el-button>
          <el-button :disabled="!expertActionsAvailable">
            一键导入
          </el-button>
        </div>
      </div>

      <el-table :data="experts" class="expert-table" min-height="280">
        <el-table-column prop="name" label="姓名" min-width="180" />
        <el-table-column prop="organization" label="所属组织" min-width="360" />
        <el-table-column prop="role" label="角色" min-width="180" />
        <el-table-column label="操作" min-width="180">
          <template #default>
            <span class="expert-table__hint">后端接口接入后可操作</span>
          </template>
        </el-table-column>
      </el-table>
    </section>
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
