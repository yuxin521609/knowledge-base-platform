import { createApp } from "vue"
import App from "@/App.vue"
import { createKnowledgeRouter } from "@/router"
import "@/styles/element.scss"
import "@/styles/base.scss"
import "@/styles/standalone.scss"

// 独立站点入口：创建根组件和路由后挂载到 index.html 的 #app。
const app = createApp(App)
const router = createKnowledgeRouter()
app.use(router)
// 平台会话与服务凭据由后端网关处理，前端不调用自有登录接口。
// 等待首个路由完成，避免页面先显示空白再跳转。
router.isReady().then(() => app.mount("#app"))
