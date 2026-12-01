<script setup lang="ts">
import zhCn from "element-plus/es/locale/lang/zh-cn"
</script>

<template>
  <el-config-provider namespace="kb" :locale="zhCn">
    <div class="kb-app">
      <router-view />
    </div>
  </el-config-provider>
</template>
