import type { Candidate, DocumentRecord, Revision } from "./types"
import { knownCandidate, knownDocument, stages } from "./display"

export function candidateRevision(item: Candidate, object = item.object, note = ""): Revision {
  return {
    candidate: item.id,
    version: item.version,
    subject: item.subject,
    relation: item.relation,
    object,
    kind: item.kind,
    time_text: item.time_text || "",
    region: item.region || "",
    category_id: item.effective_category?.code || item.category_id || null,
    quotes: item.evidence?.map(entry => entry.quote) || [],
    note
  }
}

export function candidateReviewOptions(doc: DocumentRecord, item: Candidate) {
  const options = [{ value: "approved", label: item.stage === "city" ? "送省级审核" : item.stage === "hq" ? "送专家认证" : "审核通过，待发布" }, { value: "pending", label: "保持当前环节" }]
  if (item.stage === "city") options.unshift({ value: "confirm", label: "地市确认（尚未送审）" })
  if (item.stage === "province" && doc.workflow.role === "province" && item.actions?.refer) options.push({ value: "expert", label: "提请专家认证" })
  if (["province", "hq", "expert"].includes(item.stage || "")) options.push({ value: "rejected", label: "退回修改" })
  if (item.stage === doc.workflow.role && !item.decision?.city_confirmed && !item.decision?.history?.some(entry => ["approved", "confirm"].includes(entry.action))) options.push({ value: "discard", label: "丢弃" })
  return item.decision?.discarded ? [{ value: "restore", label: "恢复丢弃的条目" }] : options
}

export function canReviewCandidate(doc: DocumentRecord, item: Candidate) {
  return knownDocument(doc) && doc.state === "review" && !doc.restart_id && knownCandidate(item)
    && doc.actions?.review !== false && /^[0-9a-f]{64}$/.test(item.version || "")
    && ["city", "province", "hq", "expert"].includes(item.stage || "") && item.actions?.review === true
    && !item.published && (!item.held || !!item.category_only)
}

export function canPublishDocument(doc: DocumentRecord) {
  return knownDocument(doc) && ["review", "published"].includes(doc.state) && !doc.restart_id && doc.actions?.publish === true
    && !!doc.candidates?.some(item => knownCandidate(item) && ((item.stage === "ready" && !item.published && !item.held) || item.correction?.status === "approved"))
}

export function candidateStatus(item: Candidate) {
  if (item.published) return "已发布"
  if (item.decision?.discarded) return "已丢弃"
  if (item.held) return "待核实"
  if (item.decision?.history?.at(-1)?.action === "rejected") return "退回待修改"
  return item.stage === "ready" ? "待发布" : stages[item.stage || ""] ? `待${stages[item.stage!]}` : "阶段未提供"
}
