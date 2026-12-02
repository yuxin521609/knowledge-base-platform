<script setup lang="ts">
// Element Plus 语言包只在根组件配置一次，业务页面无需重复处理。
import zhCn from "element-plus/es/locale/lang/zh-cn"
</script>

<template>
  <el-config-provider namespace="kb" :locale="zhCn">
    <div class="kb-app">
      <router-view />
    </div>
  </el-config-provider>
</template>
