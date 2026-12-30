import { bootstrap, mount, unmount } from "./micro"

Object.assign(window, {
  "knowledge-base": {
    bootstrap,
    mount({ container }: { container: HTMLElement }) {
      const domElement = container.querySelector("#knowledge-base-root")
      if (!domElement) throw new Error("知识库 qiankun 入口缺少挂载节点")
      container.style.height = "100%"
      return mount({ domElement }, false)
    },
    unmount
  }
})
