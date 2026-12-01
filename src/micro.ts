import type { App as VueApp } from "vue"
import { createApp } from "vue"
import App from "@/App.vue"
import { createKnowledgeRouter } from "@/router"
import "@/styles/element.scss"
import "@/styles/base.scss"

export interface MicroAppProps {
  domElement: Element
}

let app: VueApp | undefined
let root: HTMLElement | undefined
let stylesheet: HTMLLinkElement | undefined

export async function bootstrap() {}

export async function mount(props: MicroAppProps) {
  if (!props.domElement) throw new Error("知识库子应用需要 domElement 挂载容器")

  stylesheet = document.createElement("link")
  stylesheet.rel = "stylesheet"
  stylesheet.href = new URL(/* @vite-ignore */ "./knowledge-base.css", import.meta.url).href
  document.head.append(stylesheet)

  root = document.createElement("div")
  root.style.height = "100%"
  props.domElement.append(root)
  app = createApp(App)
  const router = createKnowledgeRouter()
  app.use(router)
  await router.isReady()
  app.mount(root)
}

export async function unmount() {
  app?.unmount()
  root?.remove()
  stylesheet?.remove()
  app = undefined
  root = undefined
  stylesheet = undefined
}
