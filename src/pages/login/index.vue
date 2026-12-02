<script setup lang="ts">
import type { BackendSession } from "@/auth/session"
import { ElMessage } from "element-plus"
import { ref } from "vue"
import { useRoute, useRouter } from "vue-router"
import { isMicroApp, mockLogin, saveBackendSession } from "@/auth/session"
import { request } from "@/http/axios"

const route = useRoute()
const router = useRouter()
const useMock = import.meta.env.VITE_KB_MOCK !== "false"
const username = ref("admin")
const password = ref(useMock ? "12345678" : "")

// 独立运行按环境选择演示登录或后端登录；跳转只接受站内路径。
async function login() {
  try {
    if (useMock) {
      mockLogin(username.value, password.value)
    } else {
      const { data } = await request<ApiResponseData<BackendSession>>({ url: "auth/login", method: "post", data: { username: username.value, password: password.value } })
      saveBackendSession(data)
    }
    const redirect = typeof route.query.redirect === "string" ? route.query.redirect : ""
    router.replace(redirect.startsWith("/") && !redirect.startsWith("//") ? redirect : "/knowledge-base")
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}
</script>

<template>
  <!-- 嵌入模式由主应用提供会话，因此这里只提示宿主先完成登录。 -->
  <div class="login-page">
    <div class="login-card">
      <h1>用电需求分析知识库</h1>
      <template v-if="isMicroApp">
        <p>主应用尚未提供有效的 token 和 role，请先在主应用登录后再打开知识库。</p>
      </template>
      <template v-else>
        <p>{{ useMock ? "演示登录" : "后端账号登录" }}</p>
        <el-input v-model.trim="username" placeholder="用户名" @keyup.enter="login" />
        <el-input v-model="password" type="password" show-password placeholder="密码" @keyup.enter="login" />
        <p class="hint">
          {{ useMock ? "admin / 12345678 或 editor / 12345678" : "请使用本地后端配置的账号密码" }}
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
