import type { RouterHistory } from "vue-router"
import { createRouter, createWebHashHistory, createWebHistory } from "vue-router"
import { isAuthenticated, isMicroApp } from "@/auth/session"

const routes = [
  { path: "/", redirect: "/knowledge-base" },
  { path: "/login", component: () => import("@/pages/login/index.vue") },
  { path: "/knowledge-base", component: () => import("@/pages/knowledge-base/index.vue") },
  { path: "/knowledge-base/new", component: () => import("@/pages/knowledge-base/new.vue") },
  { path: "/knowledge-base/upload", component: () => import("@/pages/knowledge-base/upload.vue") },
  { path: "/:pathMatch(.*)*", redirect: "/knowledge-base" }
]

export function createKnowledgeRouter(history?: RouterHistory) {
  const router = createRouter({
    history: history ?? (isMicroApp
      ? createWebHistory(import.meta.env.VITE_MICRO_ROUTE_BASE || "/eb/")
      : createWebHashHistory(import.meta.env.VITE_PUBLIC_PATH)),
    routes
  })

  router.beforeEach((to) => {
    if (to.path === "/login") return isAuthenticated() ? "/knowledge-base" : true
    if (!isAuthenticated()) return { path: "/login", query: { redirect: to.fullPath } }
    return true
  })
  return router
}
