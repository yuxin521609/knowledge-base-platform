import type { AxiosRequestConfig } from "axios"
import axios from "axios"
import { getAuthToken } from "@/auth/session"

// 所有业务接口共用一个 Axios 实例，地址由环境变量控制。
const client = axios.create({ baseURL: import.meta.env.VITE_BASE_URL, timeout: 10000 })

// 请求发送前注入宿主会话或独立演示登录产生的 Bearer Token。
client.interceptors.request.use((config) => {
  const token = getAuthToken()
  if (token) config.headers.set("Authorization", `Bearer ${token}`)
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
    const message = error.response?.data?.message
    if (typeof message === "string" && message.trim()) error.message = message
    return Promise.reject(error)
  }
)

/** 发起一个带统一鉴权和错误处理的接口请求。 */
export function request<T>(config: AxiosRequestConfig): Promise<T> {
  return client.request<T, T>(config)
}
