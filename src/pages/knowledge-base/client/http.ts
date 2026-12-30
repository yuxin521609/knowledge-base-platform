import type { AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from "axios"
import axios from "axios"
import { ensureKnowledgeIdentity } from "@/auth/contact"
import { getHostAccessToken, getKnowledgeSession } from "@/auth/session"

export const apiPrefix = "/api/v1/knowledge"
const baseURL = (import.meta.env.VITE_CLIENT_KNOWLEDGE_BASE || apiPrefix).replace(/\/$/, "")
const debugToken = import.meta.env.DEV ? import.meta.env.VITE_CLIENT_DEBUG_TOKEN?.trim().replace(/^Bearer\s+/i, "") : undefined
const workflowToken = import.meta.env.DEV ? import.meta.env.VITE_CLIENT_DEBUG_WORKFLOW_TOKEN?.trim().replace(/^Bearer\s+/i, "") : undefined
const client = axios.create({ baseURL, timeout: 30000, withCredentials: true })
export async function applyKnowledgeHeaders(config: InternalAxiosRequestConfig) {
  await ensureKnowledgeIdentity()
  const workflow = /^\/(?:library|categories|taxonomy|pages(?:\/|$)|documents|manual-form|sharing|cards|duplicates|collaboration|feedback|qa-pairs|experts|achievements|operations)(?:[/?]|$)/.test(`/${(config.url || "").replace(/^\//, "")}`)
  const token = getHostAccessToken() || (workflow ? workflowToken || debugToken : debugToken)
  if (token) config.headers.set("Authorization", `Bearer ${token}`)
  const session = getKnowledgeSession()
  const encodeHeader = (value: unknown) => typeof value === "string" && value ? encodeURIComponent(value) : undefined
  const role: string | undefined = session?.role === "fj" || session?.role === "md" ? "province" : session?.role === "qz" || session?.role === "cf" ? "city" : session?.role === "ex" ? "expert" : session?.role
  for (const name of ["Role", "Actor", "Identity", "Province", "City", "Library"]) config.headers.delete(`X-Knowledge-${name}`)
  if (role) config.headers.set("X-Knowledge-Role", role)
  const actor = encodeHeader(session?.userName ?? session?.persName ?? session?.username)
  const identity = encodeHeader(session?.userId)
  const province = encodeHeader(session?.provinceName)
  const city = encodeHeader(session?.cityName)
  const library = encodeHeader(session?.library)
  const provinceRequired = ["province", "city"].includes(String(role)) || (role === "expert" && session?.library !== "common")
  if (actor) config.headers.set("X-Knowledge-Actor", actor)
  if (role === "expert" && identity) config.headers.set("X-Knowledge-Identity", identity)
  if (provinceRequired && province) config.headers.set("X-Knowledge-Province", province)
  if (role === "city" && city) config.headers.set("X-Knowledge-City", city)
  if (role === "hq") config.headers.set("X-Knowledge-Library", library || "hq")
  if (role === "expert" && library) config.headers.set("X-Knowledge-Library", library)
  return config
}
client.interceptors.request.use(applyKnowledgeHeaders)
export class ClientApiError extends Error {
  constructor(message: string, public status?: number, public code?: string, public requestId?: string) {
    super(message)
  }
}
/** 优先使用平台登录令牌，开发时可配置联调令牌。 */
async function exchange<T>(path: string, config: AxiosRequestConfig = {}): Promise<AxiosResponse<T>> {
  try {
    return await client.request<T>({ ...config, url: path })
  } catch (error) {
    if (error instanceof ClientApiError)
      throw error
    if (!axios.isAxiosError(error))
      throw error
    let data = error.response?.data
    if (data instanceof Blob) {
      try {
        data = JSON.parse(await data.text())
      } catch {
        data = undefined
      }
    }
    const status = error.response?.status
    const requestId = data?.request_id || error.response?.headers["x-request-id"]
    const message = data?.error?.message || (status === 401 ? "知识服务凭据无效，请联系平台网关管理员" : status === 403 ? "当前平台身份无权访问，请检查平台会话及网关组织配置" : error.code === "ECONNABORTED" ? "请求超时，写入结果可能尚未确认，请先刷新记录" : "无法连接后端接口，请检查网关地址或网络")
    throw new ClientApiError(message, status, data?.error?.code || error.code, requestId)
  }
}
export async function send<T>(path: string, config: AxiosRequestConfig = {}): Promise<T> {
  const response = await exchange<{
    data: T
  }>(path, config)
  if (!response.data || !Object.hasOwn(response.data, "data"))
    throw new ClientApiError("后端接口未返回 data，请检查网关响应", response.status, undefined, response.headers["x-request-id"])
  return response.data.data
}
export function errorText(error: unknown) {
  const message = error instanceof Error ? error.message : "请求失败"
  const hint = error instanceof ClientApiError && error.status === 409 ? "；记录已发生变化，请刷新核对后再操作" : ""
  return error instanceof ClientApiError && error.requestId ? `${message}${hint}（请求编号：${error.requestId}）` : message + hint
}

export const writeOutcomeUnknown = (error: unknown) => error instanceof ClientApiError && (error.status === undefined || error.status === 408 || error.status >= 500 || (error.status >= 200 && error.status < 300))
export function json<T>(path: string, body: object, limit = 12000, timeout?: number) {
  if (new TextEncoder().encode(JSON.stringify(body)).byteLength > limit)
    return Promise.reject(new ClientApiError(`请求内容超过 ${limit} 字节，请缩短内容`))
  return send<T>(path, { method: "POST", data: body, headers: { "Content-Type": "application/json" }, timeout })
}
/** 引用地址按文档原样使用，限制在知识服务 sources 路径，保留 case_id。 */
export function citationPath(url: string) {
  const parsed = new URL(url, "https://knowledge.invalid")
  if (parsed.origin !== "https://knowledge.invalid" || !new RegExp(`^${apiPrefix}/sources/[0-9a-f]{64}$`).test(parsed.pathname))
    throw new ClientApiError("引用下载地址无效，请刷新引用")
  return parsed.pathname.slice(apiPrefix.length) + parsed.search
}
export async function saveDownload(path: string, filename: string) {
  const response = await exchange<Blob>(path, { responseType: "blob" })
  const blob = response.data
  const disposition = String(response.headers["content-disposition"] || "")
  if (!disposition.includes("attachment"))
    throw new ClientApiError("服务未返回原件附件，请检查平台会话或网关响应", response.status, undefined, response.headers["x-request-id"])
  const encoded = disposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1]
  if (encoded) {
    try {
      filename = decodeURIComponent(encoded.trim().replace(/^"|"$/g, ""))
    } catch { /* 使用已知文件名 */ }
  } else {
    filename = disposition.match(/filename\s*=\s*"([^"]+)"/i)?.[1] || filename
  }
  const href = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = href
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(href), 30000)
}

export async function downloadBlob(path: string) {
  const response = await exchange<Blob>(path, { responseType: "blob" })
  if (!String(response.headers["content-disposition"] || "").toLowerCase().includes("attachment"))
    throw new ClientApiError("服务未返回原件附件，请检查平台会话或网关响应", response.status, undefined, response.headers["x-request-id"])
  return response.data
}
