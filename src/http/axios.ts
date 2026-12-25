import type { AxiosRequestConfig } from "axios"
import axios from "axios"
import { getAuthToken, getBackendSession, getHostSession } from "@/auth/session"
import { applyKnowledgeHeaders } from "@/pages/knowledge-base/client/http"

// 所有业务接口共用一个 Axios 实例，地址由环境变量控制。
const client = axios.create({ baseURL: import.meta.env.VITE_BASE_URL, timeout: 10000 })

// 请求发送前注入宿主会话或独立演示登录产生的 Bearer Token。
client.interceptors.request.use((config) => {
  if (import.meta.env.VITE_CLIENT_KNOWLEDGE_BASE) return applyKnowledgeHeaders(config)
  const token = getAuthToken()
  if (token) config.headers.set("Authorization", `Bearer ${token}`)
  const session = getHostSession() || getBackendSession()?.user
  const role = session?.role
  if (role) config.headers.set("X-Knowledge-Role", role === "province" ? "province" : role === "city" ? "city" : role)
  if (session && "userName" in session && typeof session.userName === "string") config.headers.set("X-Knowledge-Actor", session.userName)
  if (session && !config.headers.has("X-Knowledge-Actor") && "persName" in session && typeof session.persName === "string") config.headers.set("X-Knowledge-Actor", session.persName)
  if (session && !config.headers.has("X-Knowledge-Actor") && "username" in session && typeof session.username === "string") config.headers.set("X-Knowledge-Actor", session.username)
  if (session && "userId" in session && typeof session.userId === "string") config.headers.set("X-Knowledge-Identity", session.userId)
  if (session && "id" in session && typeof session.id === "string") config.headers.set("X-Knowledge-Identity", session.id)
  if (session && "provinceName" in session && typeof session.provinceName === "string") config.headers.set("X-Knowledge-Province", session.provinceName)
  if (session && "cityName" in session && typeof session.cityName === "string") config.headers.set("X-Knowledge-City", session.cityName)
  return config
})

// 统一处理业务错误和 401；401 通过事件交给主应用决定如何重新登录。
client.interceptors.response.use(
  (response) => {
    const data = response.data
    if (typeof data?.code === "number" && data.code !== 0) {
      if (data.code === 401) window.dispatchEvent(new Event("knowledge-base:unauthorized"))
      return Promise.reject(new Error(data.message || "请求失败"))
    }
    return data
  },
  (error) => {
    if (error.response?.status === 401) window.dispatchEvent(new Event("knowledge-base:unauthorized"))
    const body = error.response?.data
    const message = body?.error?.message || body?.message
    if (typeof message === "string" && message.trim()) error.message = message
    return Promise.reject(error)
  }
)

/** 发起一个带统一鉴权和错误处理的接口请求。 */
export function request<T>(config: AxiosRequestConfig): Promise<T> {
  return client.request<T, T>(config)
}
