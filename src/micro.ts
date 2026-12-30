import type { App as VueApp } from "vue"
import { createApp } from "vue"
import App from "@/App.vue"
import { createKnowledgeRouter } from "@/router"
import "@/styles/element.scss"
import "@/styles/base.scss"

export interface MicroAppProps {
  /** single-spa 主应用提供的挂载容器。 */
  domElement: Element
}

// 生命周期状态只属于当前子应用实例，卸载时全部释放。
let app: VueApp | undefined
let root: HTMLElement | undefined
let stylesheet: HTMLLinkElement | undefined

/** single-spa 初始化阶段；当前没有需要预加载的资源。 */
export async function bootstrap() {}

/** 创建样式、Vue 根节点和子应用路由，并挂载到主应用容器。 */
export async function mount(props: MicroAppProps, loadStylesheet = true) {
  if (!props.domElement) throw new Error("知识库子应用需要 domElement 挂载容器")

  if (loadStylesheet) {
    stylesheet = document.createElement("link")
    stylesheet.rel = "stylesheet"
    stylesheet.href = new URL(/* @vite-ignore */ "./knowledge-base.css", import.meta.url).href
    document.head.append(stylesheet)
  }

  root = document.createElement("div")
  root.style.height = "100%"
  props.domElement.append(root)
  app = createApp(App)
  const router = createKnowledgeRouter()
  app.use(router)
  await router.isReady()
  app.mount(root)
}

/** 卸载 Vue 实例、挂载节点和动态加载的 CSS。 */
export async function unmount() {
  app?.unmount()
  root?.remove()
  stylesheet?.remove()
  app = undefined
  root = undefined
  stylesheet = undefined
}
