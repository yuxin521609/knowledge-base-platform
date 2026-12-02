import { beforeEach, expect, it, vi } from "vitest"
import { createMemoryHistory } from "vue-router"
import { getHostSession, mockLogin, mockLogout } from "@/auth/session"
import { createKnowledgeRouter } from "@/router"

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
})

it("主应用会话优先读取 user_info，无效时回退 USERMODEL", () => {
  sessionStorage.setItem("user_info", "invalid JSON")
  sessionStorage.setItem("USERMODEL", JSON.stringify({ userId: "u1", userName: "演示用户", token: "host-token" }))
  expect(getHostSession()).toMatchObject({ userId: "u1", token: "host-token" })
  sessionStorage.setItem("user_info", JSON.stringify({ userId: "u2" }))
  expect(getHostSession()?.userId).toBe("u2")
})

it("独立运行时只开放登录与知识库路由", async () => {
  const router = createKnowledgeRouter(createMemoryHistory())
  await router.push("/knowledge-base/new")
  expect(router.currentRoute.value.path).toBe("/login")
  expect(router.currentRoute.value.query.redirect).toBe("/knowledge-base/new")

  mockLogin("admin", "12345678")
  await router.push("/knowledge-base/new")
  expect(router.currentRoute.value.path).toBe("/knowledge-base/new")
  expect(router.getRoutes().map(route => route.path)).not.toContain("/demo")

  mockLogout()
  await router.push("/knowledge-base")
  expect(router.currentRoute.value.path).toBe("/login")
}, 60000)

it("真实后端模式只使用后端会话和登录角色", async () => {
  vi.stubEnv("VITE_KB_MOCK", "false")
  vi.resetModules()
  try {
    const session = await import("@/auth/session")
    const { getKnowledgeRole } = await import("@/pages/knowledge-base/role")
    localStorage.setItem("knowledge-base-mock-token", "demo-token")
    expect(session.isAuthenticated()).toBe(false)

    session.saveBackendSession({ token: "backend-token", user: { id: "u1", username: "admin", role: "hq" } })
    expect(session.isAuthenticated()).toBe(true)
    expect(session.getAuthToken()).toBe("backend-token")
    expect(getKnowledgeRole()).toBe("hq")

    session.mockLogout()
    expect(session.isAuthenticated()).toBe(false)
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
  }
})

it("子应用会话要求后端令牌和匹配的角色", async () => {
  vi.stubEnv("VITE_APP_MODE", "micro")
  vi.stubEnv("VITE_KB_MOCK", "false")
  vi.resetModules()
  try {
    const session = await import("@/auth/session")
    const { getKnowledgeRole } = await import("@/pages/knowledge-base/role")
    sessionStorage.setItem("user_info", JSON.stringify({ token: "host-token" }))
    expect(session.isAuthenticated()).toBe(false)
    sessionStorage.setItem("user_info", JSON.stringify({ token: "host-token", role: "hq" }))
    expect(session.isAuthenticated()).toBe(true)
    expect(getKnowledgeRole()).toBe("hq")
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
  }
})
