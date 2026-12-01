/** 主应用会话字段的唯一适配点。实际字段确定后只需修改这里。 */
export interface HostSession {
  userId?: string
  userName?: string
  token?: string
  [key: string]: unknown
}

const HOST_KEYS = ["user_info", "USERMODEL"] as const
const MOCK_TOKEN_KEY = "knowledge-base-mock-token"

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

export const isMicroApp = import.meta.env.VITE_APP_MODE === "micro"

export function isAuthenticated() {
  return isMicroApp ? !!getHostSession() : !!localStorage.getItem(MOCK_TOKEN_KEY)
}

export function getAuthToken() {
  if (!isMicroApp) return localStorage.getItem(MOCK_TOKEN_KEY)
  const session = getHostSession()
  const token = session?.token ?? session?.accessToken ?? session?.access_token
  return typeof token === "string" ? token : null
}

export function mockLogin(username: string, password: string) {
  if ((username !== "admin" && username !== "editor") || password !== "12345678") throw new Error("用户名或密码错误")
  localStorage.setItem(MOCK_TOKEN_KEY, `kb-mock-${username}-${Date.now()}`)
  localStorage.setItem("knowledge-base-auth-role", username)
}

export function mockLogout() {
  localStorage.removeItem(MOCK_TOKEN_KEY)
}
