import type { RoleCode } from "./types"
import { getBackendSession, getHostRole, getKnowledgeSession, isMicroApp } from "@/auth/session"

export const roles: { value: RoleCode, label: string }[] = [
  { value: "fj", label: "福建省公司 · 分析专责" },
  { value: "qz", label: "泉州市公司 · 分析专责" },
  { value: "md", label: "蒙东省公司 · 分析专责" },
  { value: "cf", label: "赤峰市公司 · 分析专责" },
  { value: "hq", label: "国网总部 · 知识运营组" },
  { value: "ex", label: "柔性专家 · 王教授" }
]

/** 真实后端使用登录用户角色；演示模式沿用手动选择的身份。 */
export function getKnowledgeRole(): RoleCode {
  if (import.meta.env.VITE_CLIENT_KNOWLEDGE_BASE) {
    const role = String(getKnowledgeSession()?.role || "")
    return ({ city: "qz", province: "fj", hq: "hq", expert: "ex", admin: "hq", fj: "fj", md: "md", qz: "qz", cf: "cf", ex: "ex" } as Record<string, RoleCode>)[role] || "fj"
  }
  const backendRole = isMicroApp ? getHostRole() : import.meta.env.VITE_KB_MOCK === "false" ? getBackendSession()?.user.role : undefined
  if (backendRole) return ({ province: "fj", city: "qz", expert: "ex", admin: "hq" } as Record<string, RoleCode>)[backendRole] || backendRole as RoleCode
  const saved = localStorage.getItem("kb-demo-role")
  return roles.some(item => item.value === saved) ? saved as RoleCode : "fj"
}

export function getOwnRegion() {
  if (import.meta.env.VITE_CLIENT_KNOWLEDGE_BASE) {
    const session = getKnowledgeSession()
    return session ? { organizationName: typeof session.organizationName === "string" ? session.organizationName : undefined, provinceName: typeof session.provinceName === "string" ? session.provinceName : undefined, cityName: typeof session.cityName === "string" ? session.cityName : undefined } : null
  }
  if (!isMicroApp) {
    if (import.meta.env.VITE_KB_MOCK !== "false") return null
    const user = getBackendSession()?.user
    return user ? { ...user, provinceName: user.role === "hq" || user.role === "ex" ? undefined : user.provinceName } : null
  }
  const session = getKnowledgeSession()
  return session
    ? {
        organizationName: typeof session.organizationName === "string" ? session.organizationName : undefined,
        provinceName: session.role !== "hq" && session.role !== "ex" && typeof session.provinceName === "string" ? session.provinceName : undefined,
        cityName: typeof session.cityName === "string" ? session.cityName : undefined
      }
    : null
}
