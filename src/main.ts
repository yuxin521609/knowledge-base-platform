import { createApp } from "vue"
import App from "@/App.vue"
import { isMicroApp, mockLogout } from "@/auth/session"
import { createKnowledgeRouter } from "@/router"
import "@/styles/element.scss"
import "@/styles/base.scss"
import "@/styles/standalone.scss"

// 独立站点入口：创建根组件和路由后挂载到 index.html 的 #app。
const app = createApp(App)
const router = createKnowledgeRouter()
app.use(router)
// 独立运行时后端 Token 失效后清理会话并返回登录页。
if (!isMicroApp && import.meta.env.VITE_KB_MOCK === "false") {
  window.addEventListener("knowledge-base:unauthorized", () => {
    mockLogout()
    router.replace("/login")
  })
}
// 等待首个路由完成，避免页面先显示空白再跳转。
router.isReady().then(() => app.mount("#app"))
