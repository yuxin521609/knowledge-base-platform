import { createApp } from "vue"
import App from "@/App.vue"
import { createKnowledgeRouter } from "@/router"
import "@/styles/element.scss"
import "@/styles/base.scss"
import "@/styles/standalone.scss"

const app = createApp(App)
const router = createKnowledgeRouter()
app.use(router)
router.isReady().then(() => app.mount("#app"))
