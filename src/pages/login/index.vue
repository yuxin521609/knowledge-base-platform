<script setup lang="ts">
import { ElMessage } from "element-plus"
import { ref } from "vue"
import { useRoute, useRouter } from "vue-router"
import { isMicroApp, mockLogin } from "@/auth/session"

const route = useRoute()
const router = useRouter()
const username = ref("admin")
const password = ref("12345678")

function login() {
  try {
    mockLogin(username.value, password.value)
    const redirect = typeof route.query.redirect === "string" ? route.query.redirect : ""
    router.replace(redirect.startsWith("/") && !redirect.startsWith("//") ? redirect : "/knowledge-base")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}
</script>

<template>
  <div class="login-page">
    <div class="login-card">
      <h1>用电需求分析知识库</h1>
      <template v-if="isMicroApp">
        <p>主应用尚未提供登录会话，请先在主应用登录后再打开知识库。</p>
      </template>
      <template v-else>
        <p>演示登录</p>
        <el-input v-model.trim="username" placeholder="用户名" @keyup.enter="login" />
        <el-input v-model="password" type="password" show-password placeholder="密码" @keyup.enter="login" />
        <p class="hint">
          admin / 12345678 或 editor / 12345678
        </p>
        <el-button type="primary" @click="login">
          登录
        </el-button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.login-page {
  flex: 1;
  display: grid;
  place-items: center;
  padding: 24px;
}
.login-card {
  width: min(420px, 100%);
  padding: 36px;
  border: 1px solid #dce4ef;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 8px 30px #1d3e7012;
}
h1 {
  margin: 0 0 16px;
  font-size: 22px;
  color: #172b4d;
}
p {
  color: #62748e;
}
.kb-input {
  margin: 8px 0;
}
.hint {
  font-size: 12px;
}
.kb-button {
  width: 100%;
  margin-top: 12px;
}
</style>
