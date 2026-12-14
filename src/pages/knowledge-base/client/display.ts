import type { Candidate, DocumentRecord, Role } from "./types"
import { getHostSession } from "@/auth/session"

export const knowledgeTypes = ["事实知识", "方法知识", "流程知识", "推理知识", "案例与经验", "问答对"] as const
export const kinds = { observation: "事实观测", analysis: "分析", prediction: "预测", definition: "定义", method: "方法", rule: "规则", procedure: "流程", operation: "操作" } as const
export const stages: Record<string, string> = { city: "地市确认", province: "省级审核", hq: "总部审核", expert: "专家认证", ready: "待发布", published: "已发布" }
export const documentStates: Record<string, string> = { uploaded: "待抽取", extracting: "正在抽取", partial: "部分完成，待续跑", failed: "抽取失败", review: "待校核 / 审核", publishing: "发布中", published: "已发布" }
export const answerStates: Record<string, string> = { answerable: "可回答", partial_answer: "部分结果", needs_clarification: "请补充问题", insufficient_evidence: "依据不足", tool_unavailable: "服务暂不可用", candidates_found: "找到相似答案" }
export const libraryName = (value?: string) => value === "common" ? "通用库" : value || "未提供"
export const dateTime = (value?: string) => !value ? "—" : Number.isNaN(Date.parse(value)) ? value : new Date(value).toLocaleString("zh-CN", { hour12: false })
export const fileSize = (bytes?: number) => bytes === undefined ? "—" : `${(bytes / 1024 / 1024).toFixed(2)} MB`
export function hostIdentity() {
  const session = getHostSession()
  const roles: Record<string, Role> = { province: "province", city: "city", hq: "hq", expert: "expert", admin: "admin", fj: "province", md: "province", qz: "city", cf: "city", ex: "expert" }
  const suppliedRole = String(session?.role || "")
  return { role: roles[suppliedRole], unknownRole: !!suppliedRole && !roles[suppliedRole], name: typeof session?.userName === "string" ? session.userName : "", province: typeof session?.provinceName === "string" ? session.provinceName : "" }
}
export const knownDocument = (doc: DocumentRecord) => Object.hasOwn(documentStates, doc.state)
export function knownCandidate(item: Candidate) {
  return !!item.stage && Object.hasOwn(stages, item.stage) && Object.hasOwn(kinds, item.kind)
    && (!item.decision?.status || ["pending", "approved", "rejected"].includes(item.decision.status))
    && (!item.correction || ["pending", "approved", "rejected", "published"].includes(item.correction.status))
}
