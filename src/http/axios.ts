import type { AxiosRequestConfig } from "axios"
import axios from "axios"
import { getAuthToken } from "@/auth/session"

const client = axios.create({ baseURL: import.meta.env.VITE_BASE_URL, timeout: 10000 })

client.interceptors.request.use((config) => {
  const token = getAuthToken()
  if (token) config.headers.set("Authorization", `Bearer ${token}`)
  return config
})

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
    return Promise.reject(error)
  }
)

export function request<T>(config: AxiosRequestConfig): Promise<T> {
  return client.request<T, T>(config)
}
