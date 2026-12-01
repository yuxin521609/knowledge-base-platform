import type { Router } from "vue-router"
import { setRouteChange } from "@@/composables/useRouteListener"
import { useTitle } from "@@/composables/useTitle"
import NProgress from "nprogress"
import { usePermissionStore } from "@/pinia/stores/permission"
import { useUserStore } from "@/pinia/stores/user"
import { routerConfig } from "@/router/config"

NProgress.configure({ showSpinner: false })

const { setTitle } = useTitle()

export function registerNavigationGuard(router: Router) {
  // 全局前置守卫
  router.beforeEach(async (to, _from) => {
    NProgress.start()
    const userStore = useUserStore()
    const permissionStore = usePermissionStore()
    // 架构演示无需登录，旧的登录地址直接进入首页
    if (to.path === "/login") return "/"
    // 如果用户已经获得其权限信息
    if (userStore.isGotUserInfo) return true
    // 使用本地演示角色生成菜单
    try {
      await userStore.getInfo()
      // 注意：角色和权限必须是数组！ 例如: ["admin"] 或 ["permission:page-level"]
      const { roles, permissions } = userStore
      // 生成可访问的 Routes
      routerConfig.dynamic ? permissionStore.setRoutes({ roles, permissions }) : permissionStore.setAllRoutes()
      // 将 "有访问权限的动态路由" 添加到 Router 中
      permissionStore.addRoutes.forEach(route => router.addRoute(route))
      // 设置 replace: true, 因此导航将不会留下历史记录
      return { ...to, replace: true }
    } catch (error) {
      // 本地演示数据初始化失败时显示错误页
      ElMessage.error((error as Error).message || "路由守卫发生错误")
      return "/404"
    }
  })

  // 全局后置钩子
  router.afterEach((to) => {
    setRouteChange(to)
    setTitle(to.meta.title)
    NProgress.done()
  })
}
