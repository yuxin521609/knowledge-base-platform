import type { RouteLocationGeneric, RouterHistory } from "vue-router"

import { createRouter, createWebHashHistory, createWebHistory } from "vue-router"
import { isMicroApp } from "@/auth/session"

// 业务路由只保留登录、知识库主页面和两个流程页，避免主应用菜单混入模板示例。
const routes = [
  { path: "/", redirect: "/knowledge-base" },
  { path: "/login", redirect: "/knowledge-base" },
  { path: "/knowledge-base", component: () => import("@/pages/knowledge-base/index.vue") },
  { path: "/knowledge-base/new", component: () => import("@/pages/knowledge-base/new.vue") },
  { path: "/knowledge-base/upload", redirect: (to: RouteLocationGeneric) => ({ path: "/knowledge-base", query: { tab: "documents", flow: "upload", ...to.query } }) },
  { path: "/:pathMatch(.*)*", redirect: "/knowledge-base" }
]

/**
 * 创建路由实例。
 * 子应用嵌入时使用主项目路由，直接访问 HTML 时使用 hash。
 */
export function createKnowledgeRouter(history?: RouterHistory) {
  const directAccess = import.meta.env.MODE === "qiankun" && !(window as Window & { __POWERED_BY_QIANKUN__?: boolean }).__POWERED_BY_QIANKUN__
  const router = createRouter({
    history: history ?? (isMicroApp && !directAccess
      ? createWebHistory(import.meta.env.VITE_MICRO_ROUTE_BASE || "/eb/")
      : createWebHashHistory(directAccess ? undefined : import.meta.env.VITE_PUBLIC_PATH)),
    routes
  })

  // 平台登录态由网关校验。知识服务401不触发自有登录或循环重定向。
  return router
}
