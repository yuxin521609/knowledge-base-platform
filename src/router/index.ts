import type { RouterHistory } from "vue-router"
import { createRouter, createWebHashHistory, createWebHistory } from "vue-router"
import { isAuthenticated, isMicroApp } from "@/auth/session"

// 业务路由只保留登录、知识库主页面和两个流程页，避免主应用菜单混入模板示例。
const routes = [
  { path: "/", redirect: "/knowledge-base" },
  { path: "/login", component: () => import("@/pages/login/index.vue") },
  { path: "/knowledge-base", component: () => import("@/pages/knowledge-base/index.vue") },
  { path: "/knowledge-base/new", component: () => import("@/pages/knowledge-base/new.vue") },
  { path: "/knowledge-base/upload", component: () => import("@/pages/knowledge-base/upload.vue") },
  { path: "/:pathMatch(.*)*", redirect: "/knowledge-base" }
]

/**
 * 创建路由实例。
 * 独立运行使用 hash，single-spa 使用 /eb/ 下的 history 路由；测试可传入 memory history。
 */
export function createKnowledgeRouter(history?: RouterHistory) {
  const router = createRouter({
    history: history ?? (isMicroApp
      ? createWebHistory(import.meta.env.VITE_MICRO_ROUTE_BASE || "/eb/")
      : createWebHashHistory(import.meta.env.VITE_PUBLIC_PATH)),
    routes
  })

  // 登录守卫只负责判断是否有身份，不在子应用内复制主应用的权限体系。
  router.beforeEach((to) => {
    if (to.path === "/login") return isAuthenticated() ? "/knowledge-base" : true
    if (!isAuthenticated()) return { path: "/login", query: { redirect: to.fullPath } }
    return true
  })
  return router
}
