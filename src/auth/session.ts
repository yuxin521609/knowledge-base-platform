/** 主应用会话字段的唯一适配点。实际字段确定后只需修改这里。 */
export interface HostSession {
  userId?: string
  userName?: string
  token?: string
  role?: BackendSession["user"]["role"]
  [key: string]: unknown
}

export interface BackendSession {
  token: string
  user: { id: string, username: string, role: "fj" | "qz" | "md" | "cf" | "hq" | "ex" | "province" | "city", organizationCode?: string, organizationName?: string, provinceCode?: string, provinceName?: string, cityCode?: string, cityName?: string }
}

// 主应用约定的会话键。字段结构不确定时，按顺序尝试两个键。
const HOST_KEYS = ["user_info", "USERMODEL"] as const
// 独立运行时只把演示令牌写入本项目自己的 localStorage 键。
const MOCK_TOKEN_KEY = "knowledge-base-mock-token"
const BACKEND_SESSION_KEY = "knowledge-base-backend-session"
const useMock = import.meta.env.VITE_KB_MOCK !== "false"

/** 本地后端登录态单独保存，避免演示令牌被发送给真实接口。 */
export function getBackendSession(): BackendSession | null {
  try {
    const value = JSON.parse(localStorage.getItem(BACKEND_SESSION_KEY) || "null") as BackendSession | null
    return value?.token && value.user?.role ? value : null
  } catch {
    return null
  }
}

export function saveBackendSession(session: BackendSession) {
  localStorage.setItem(BACKEND_SESSION_KEY, JSON.stringify(session))
}

/**
 * 从宿主页面读取登录用户信息。
 * 返回非空 JSON 对象；无效值会被跳过，不会影响另一个候选键。
 */
export function getHostSession(): HostSession | null {
  for (const key of HOST_KEYS) {
    const value = sessionStorage.getItem(key)
    if (!value) continue
    try {
      const parsed: unknown = JSON.parse(value)
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && Object.keys(parsed).length) {
        return parsed as HostSession
      }
    } catch { /* 跳过无效 JSON，继续检查另一个键 */ }
  }
  return null
}

/** 主应用角色必须与后端授权代码一致，避免页面显示的身份与接口权限不同。 */
export function getHostRole(): BackendSession["user"]["role"] | null {
  const role = getHostSession()?.role
  return role && ["fj", "qz", "md", "cf", "hq", "ex", "province", "city"].includes(role) ? role : null
}

// 子应用由主应用提供会话；独立站点按环境使用演示或后端登录。
export const isMicroApp = import.meta.env.VITE_APP_MODE === "micro"

/** 判断当前页面是否已经具备访问知识库的身份。 */
export function isAuthenticated() {
  return isMicroApp ? !!getAuthToken() && !!getHostRole() : useMock ? !!localStorage.getItem(MOCK_TOKEN_KEY) : !!getBackendSession()
}

/** 独立站点读取当前令牌；子应用兼容主应用三种常见 Token 字段名。 */
export function getAuthToken() {
  if (!isMicroApp) return useMock ? localStorage.getItem(MOCK_TOKEN_KEY) : getBackendSession()?.token || null
  const session = getHostSession()
  const token = session?.token ?? session?.accessToken ?? session?.access_token
  return typeof token === "string" ? token : null
}

/**
 * 独立运行模式的演示登录。
 * 正式接入主应用时不会调用这里，而是读取 sessionStorage 会话。
 */
export function mockLogin(username: string, password: string) {
  if ((username !== "admin" && username !== "editor") || password !== "12345678") throw new Error("用户名或密码错误")
  localStorage.setItem(MOCK_TOKEN_KEY, `kb-mock-${username}-${Date.now()}`)
  localStorage.setItem("knowledge-base-auth-role", username)
}

/** 清理独立运行模式的登录态。 */
export function mockLogout() {
  localStorage.removeItem(MOCK_TOKEN_KEY)
  localStorage.removeItem(BACKEND_SESSION_KEY)
}
