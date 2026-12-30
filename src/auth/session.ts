/** 主应用会话字段的唯一适配点。实际字段确定后只需修改这里。 */
export interface HostSession {
  userId?: string
  userName?: string
  persId?: string
  persName?: string
  token?: string
  role?: BackendSession["user"]["role"]
  [key: string]: unknown
}

export interface BackendSession {
  token: string
  user: { id: string, username: string, role: "fj" | "qz" | "md" | "cf" | "hq" | "ex" | "expert" | "admin" | "province" | "city", organizationCode?: string, organizationName?: string, provinceCode?: string, provinceName?: string, cityCode?: string, cityName?: string }
}

const CONTACT_SESSION_KEY = "user_data"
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

function readHostSession(key: "USERMODEL" | "user_info"): HostSession | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) || "null")
    return value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length ? value as HostSession : null
  } catch {
    return null
  }
}

export function getHostSession(): HostSession | null {
  const userModel = readHostSession("USERMODEL")
  const userInfo = readHostSession("user_info")
  return userModel && userInfo ? { ...userModel, ...userInfo } : userInfo || userModel
}

export function getHostContactSource() {
  const userModel = readHostSession("USERMODEL")
  const userInfo = readHostSession("user_info")
  const name = [userModel?.persName, userInfo?.name, userInfo?.cnName].find((value): value is string => typeof value === "string" && !!value.trim())?.trim()
  if (!name) return null
  const key = JSON.stringify([name, userModel?.persId ?? userModel?.userId, userModel?.loginId ?? userModel?.account, userInfo?.id ?? userInfo?.uid, userInfo?.username])
  return { name, key }
}

export function getCachedKnowledgeSession(sourceKey: string): HostSession | null {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CONTACT_SESSION_KEY) || "null") as { sourceKey: string, identity: HostSession } | null
    return cached?.sourceKey === sourceKey ? cached.identity ?? null : null
  } catch {
    return null
  }
}

export function getKnowledgeSession(): HostSession | null {
  const host = getHostSession()
  const source = getHostContactSource()
  if (!host || !source) return host
  return { ...host, userName: source.name, ...getCachedKnowledgeSession(source.key) }
}

export function saveKnowledgeSession(identity: HostSession, sourceKey: string) {
  sessionStorage.setItem(CONTACT_SESSION_KEY, JSON.stringify({ sourceKey, identity }))
}

/** 主应用角色必须与后端授权代码一致，避免页面显示的身份与接口权限不同。 */
export function getHostRole(): BackendSession["user"]["role"] | null {
  const role = getKnowledgeSession()?.role
  return role && ["fj", "qz", "md", "cf", "hq", "ex", "expert", "admin", "province", "city"].includes(role) ? role : null
}

// 子应用由主应用提供会话；独立站点按环境使用演示或后端登录。
export const isMicroApp = import.meta.env.VITE_APP_MODE === "micro"

/** 判断当前页面是否已经具备访问知识库的身份。 */
export function isAuthenticated() {
  return isMicroApp ? !!getAuthToken() && !!getHostRole() : useMock ? !!localStorage.getItem(MOCK_TOKEN_KEY) : !!getBackendSession()
}

export function getHostAccessToken() {
  const session = getHostSession()
  for (const value of [sessionStorage.getItem("access_token"), session?.token, session?.accessToken, session?.access_token]) {
    const token = typeof value === "string" ? value.trim().replace(/^Bearer(?:\s+|$)/i, "") : ""
    if (token) return token
  }
  return null
}

/** 独立站点读取自己的令牌，子应用读取平台登录令牌。 */
export function getAuthToken() {
  if (!isMicroApp) return useMock ? localStorage.getItem(MOCK_TOKEN_KEY) : getBackendSession()?.token || null
  return getHostAccessToken()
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
