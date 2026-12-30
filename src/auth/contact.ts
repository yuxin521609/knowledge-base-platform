import type { HostSession } from "./session"
import { getCachedKnowledgeSession, getHostAccessToken, getHostContactSource, getKnowledgeSession, saveKnowledgeSession } from "./session"

type ContactRecord = Record<string, unknown>
type KnowledgeRole = "city" | "province" | "hq" | "expert" | "admin"

const contactUrl = import.meta.env.VITE_CONTACT_API_URL || "https://nemap.sgcc.com.cn/ydfxyc-03yygl-service/contactNew/listNew"
let identityPromise: Promise<HostSession | null> | undefined
let identitySource = ""

function text(...values: unknown[]) {
  return values.find(value => typeof value === "string" && value.trim()) as string | undefined
}

function valueOf(record: ContactRecord, ...keys: string[]) {
  return text(...keys.map(key => record[key]))
}

function fallbackRole(role?: string): KnowledgeRole | undefined {
  if (role === "fj" || role === "md" || role === "province") return "province"
  if (role === "qz" || role === "cf" || role === "city") return "city"
  if (role === "ex" || role === "expert") return "expert"
  if (role === "hq" || role === "admin") return role
  return undefined
}

function contactRole(record: ContactRecord, fallback?: string): KnowledgeRole | undefined {
  const direct = [valueOf(record, "role"), valueOf(record, "roleName"), valueOf(record, "permName")]
    .map(value => value?.toLowerCase())
    .find(value => value && ["city", "province", "hq", "expert", "admin"].includes(value))
  if (direct) return direct as KnowledgeRole
  const expert = valueOf(record, "expertFlag", "roleName", "permName")
  if (expert === "02" || /专家/.test(`${valueOf(record, "roleName")} ${valueOf(record, "permName")}`)) return "expert"
  const labels = `${valueOf(record, "roleName")} ${valueOf(record, "permName")} ${valueOf(record, "orgTypeName")}`
  if (/总管理员|系统管理员/.test(labels)) return "admin"
  if (/总部|知识运营/.test(labels)) return "hq"
  if (/地市|市公司/.test(labels)) return "city"
  if (/省公司|省级/.test(labels)) return "province"
  return fallbackRole(fallback)
}

const regions = ["北京", "天津", "上海", "重庆", "河北", "山西", "辽宁", "吉林", "黑龙江", "江苏", "浙江", "安徽", "福建", "江西", "山东", "河南", "湖北", "湖南", "广东", "海南", "四川", "贵州", "云南", "陕西", "甘肃", "青海", "台湾", "内蒙古", "广西", "西藏", "宁夏", "新疆", "香港", "澳门"]

function regionFrom(record: ContactRecord, host: HostSession | null, field: "province" | "city") {
  const direct = field === "province" ? text(record.provinceName, host?.provinceName) : text(record.cityName, host?.cityName)
  if (direct) return direct
  const organization = valueOf(record, "orgName") || ""
  const knownRegion = regions.find(region => organization.includes(region))
  if (knownRegion || field === "province") return knownRegion
  return organization.match(/^(.{2,4}?)(?:市|供电|电力|公司)/)?.[1]
}

function mapContact(record: ContactRecord, host: HostSession): HostSession {
  const userId = valueOf(record, "persId", "userId", "contactsId") || host.userId
  const userName = valueOf(record, "stfName", "persName") || host.userName
  const role = contactRole(record, host.role)
  const library = valueOf(record, "library", "libraryCode") || text(host.library)
  const provinceName = regionFrom(record, host, "province")
  const cityName = regionFrom(record, host, "city")
  return {
    userId,
    userName,
    role,
    library,
    provinceName,
    cityName
  }
}

function recordsFrom(body: unknown): ContactRecord[] {
  if (!body || typeof body !== "object") return []
  const root = body as ContactRecord
  const data = root.data && typeof root.data === "object" ? root.data as ContactRecord : root
  return Array.isArray(data.records) ? data.records.filter(item => item && typeof item === "object") as ContactRecord[] : []
}

async function loadContact(host: HostSession, persName: string, sourceKey: string) {
  const token = getHostAccessToken()
  const response = await fetch(contactUrl, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ pageIndex: 1, pageSize: 20, queryObject: { stfName: persName } })
  })
  if (!response.ok) throw new Error(`通讯录接口请求失败（${response.status}）`)
  const records = recordsFrom(await response.json())
  const exact = records.filter(item => valueOf(item, "stfName", "persName") === persName)
  if (exact.length !== 1 || getHostContactSource()?.key !== sourceKey) return host
  const identity = mapContact(exact[0], host)
  saveKnowledgeSession(identity, sourceKey)
  window.dispatchEvent(new Event("knowledge-base:identity-ready"))
  return { ...host, ...identity }
}

export function ensureKnowledgeIdentity() {
  const source = getHostContactSource()
  const host = getKnowledgeSession()
  if (!source || !host || getCachedKnowledgeSession(source.key)) return Promise.resolve(host)
  if (identityPromise && identitySource === source.key) return identityPromise
  identitySource = source.key
  identityPromise = loadContact(host, source.name, source.key).catch(() => host)
  return identityPromise
}
