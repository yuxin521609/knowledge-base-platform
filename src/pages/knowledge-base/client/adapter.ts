import type { AxiosRequestConfig } from "axios"
import type { DocumentFilters, DocumentView, KnowledgeType, QaActionInput, QaResult, UnitActionInput, UnitFilterOptions, UnitFilters, UnitPage, UnitView } from "../types"
import type { Answer, Candidate, Context, DocumentRecord, Fact, QaChoice } from "./types"
import * as api from "./api"
import { hostIdentity, libraryName } from "./display"
import { citationPath, ClientApiError, saveDownload } from "./http"
import { candidateStatus } from "./review"

export const clientMode = !!import.meta.env.VITE_CLIENT_KNOWLEDGE_BASE
const factCache = new Map<string, Fact>()
const choiceCache = new Map<string, QaChoice>()
const turns = new Map<string, string>()
export const result = <T>(data: T): ApiResponseData<T> => ({ code: 0, data, message: "操作成功" })
export function unavailable(name: string): never {
  throw new ClientApiError(`后端暂未提供${name}接口`)
}
const typeMap: Record<string, KnowledgeType> = { 事实知识: "事实结论", 推理知识: "因素机理", 方法知识: "分析方法", 流程知识: "流程知识", 案例与经验: "研判案例", 问答对: "问答对", 常见问答: "问答对" }
const typeCodes: Record<string, string> = { fact: "事实结论", mechanism: "因素机理", method: "分析方法", process: "流程知识", case: "研判案例", qa: "问答对" }
// 六种知识类型属于后端人工录入的固定协议枚举；不沿用自有后端字典。
export const clientFilterOptions: UnitFilterOptions = { unitType: [{ code: "all", label: "全部", storedValue: "all" }, ...Object.entries(typeCodes).map(([code, storedValue]) => ({ code, storedValue, label: Object.entries(typeMap).find(([, value]) => value === storedValue)?.[0] || storedValue }))], libraryScope: [], qualityLevel: [], unitSource: [], unitStage: [] }
function unitBase(id: string, type: KnowledgeType, title: string, content: string): UnitView {
  return { id, type, title, content, src: "—", scope: "—", until: "—", by: "—", lib: "—", lv: 0, stage: "p", cites: 0, hit: "—", log: [], actions: [], locked: false, accessStatus: "none", canAmend: false, flowStatus: "已发布", client: { status: "已发布" } }
}
export function factView(fact: Fact, index = 0): UnitView {
  const id = fact.id || `citation-${index}`
  factCache.set(id, fact)
  const category = fact.category_path || []
  const unit = unitBase(id, typeMap[category[0]] || ({ analysis: "因素机理", prediction: "因素机理", method: "分析方法", procedure: "流程知识", operation: "流程知识" } as Record<string, KnowledgeType>)[fact.kind] || "事实结论", fact.title || `${fact.subject} · ${fact.relation}`, `${fact.subject} · ${fact.relation} · ${fact.object}`)
  const identity = hostIdentity()
  return { ...unit, src: fact.citations?.map(item => item.filename).filter(Boolean).join("、") || fact.filename || "—", content: fact.quote || unit.content, scope: fact.usage_boundary || fact.region || "—", lib: libraryName(fact.library), subtype: category.slice(1).join(" / ") || "—", analysisDimension: fact.time_text || "—", actions: /^card_[0-9a-f]{64}$/.test(id) && identity.role === "province" && !!identity.province && fact.library === identity.province && !fact.shared_from ? ["request-share", "cite"] : ["cite"], client: { status: "已发布", citations: fact.citations || [], source: fact.source_type === "report" ? "报告" : fact.source_type === "training" ? "培训材料" : "未提供" } }
}
function choiceView(choice: QaChoice): UnitView {
  choiceCache.set(choice.id, choice)
  const unit = unitBase(choice.id, "问答对", choice.question, choice.answer)
  return { ...unit, version: choice.revision, cites: choice.adoption_count || 0, log: choice.updated ? [[choice.updated, "—", "更新", ""]] : [], client: { status: "已审核问答对", similarity: choice.similarity, revision: choice.revision } }
}
export function answerView(raw: Answer, question: string): QaResult {
  const matched = (raw.qa_candidates || []).map(choiceView)
  const references = (raw.facts || []).map(factView)
  const kind = raw.state === "candidates_found" ? "similar" : ["answerable", "partial_answer"].includes(raw.state) ? "generated" : "none"
  const points: [string, string][] = raw.answer_points?.length ? raw.answer_points.map(item => [item.text, item.fact_indices.filter(index => index >= 0 && index < references.length).map(index => `[${index + 1}]`).join("、")]) : raw.answer ? [[raw.answer, ""]] : []
  return { kind, question, matchedUnit: matched[0], matchedUnits: matched, references, answer: { q: question, mode: raw.state, points, refs: references.map(item => item.id) }, client: raw }
}
export async function askQuestion(question: string, context?: Context | null, interaction: "guided" | "generate" = "guided", filters?: Answer["filters"]) {
  return result(answerView(await api.ask({ question, interaction, ...(context ? { context } : {}), ...(filters && Object.keys(filters).length ? { filters } : {}) }), question))
}
export async function listUnits(filters: UnitFilters): Promise<ApiResponseData<UnitPage>> {
  const keyword = filters.keyword?.trim()
  const answer = await api.search({ ...(keyword ? { question: keyword } : {}), top_k: 20 })
  return result({ items: (answer.facts || []).map(factView), total: answer.facts?.length || 0, counts: {}, page: 1, pageSize: 20, hasMore: false })
}
export function documentView(raw: DocumentRecord): DocumentView {
  return { id: raw.id, name: raw.filename, type: raw.kind, lib: libraryName(raw.workflow?.library), scene: raw.scene || "—", by: raw.workflow?.author || "—", uploadedAt: raw.created, extractedCount: raw.review_counts?.published ?? null, status: (raw.state === "uploaded" ? "待抽取" : raw.state === "published" ? "已抽取" : "待逐条校核"), size: raw.size === undefined ? "—" : `${(raw.size / 1048576).toFixed(2)} MB`, source: raw.manual ? "直接录入" : "未提供", tags: [], candidates: (raw.candidates || []).map(item => ({ id: item.id, type: typeMap[item.knowledge_type || item.effective_category?.path[0] || ""] || "事实结论", title: `${item.subject} · ${item.relation}`, content: item.object, src: item.evidence.map(entry => entry.quote).join("\n"), conf: item.confidence === undefined ? "—" : String(item.confidence), need: item.issues?.join("；") || "", status: item.published ? "confirmed" : "pending" })), locked: false, canExtract: true, hasFile: true, accessStatus: "none", client: raw }
}
export function candidateView(doc: DocumentRecord, item: Candidate): UnitView {
  const category = item.effective_category?.path || item.category_path || []
  const type = typeMap[item.knowledge_type || category[0]]
  const singleManual = !!doc.manual && doc.candidates?.length === 1
  const title = singleManual ? doc.manual!.title : `${item.subject} · ${item.relation}`
  const status = candidateStatus(item)
  const base = unitBase(`candidate:${doc.id}:${item.id}`, type || "事实结论", title, singleManual ? doc.manual!.content : `${item.subject} · ${item.relation} · ${item.object}`)
  return { ...base, by: doc.workflow.author || "—", lib: libraryName(doc.workflow.library), scope: item.region || "—", subtype: category.slice(1).join(" / ") || "—", analysisDimension: item.time_text || "—", src: doc.filename, flowStatus: status, log: (item.decision?.history || []).map(entry => [entry.at, entry.reviewer, entry.action, entry.note || ""]), client: { status, source: doc.manual ? "直接录入" : "未提供", review: { document: doc, candidate: item } } }
}
export async function listDocuments(filters: DocumentFilters) {
  const raw = (await api.getDocuments()).items
  const docs = raw.filter(doc => !filters.lib || filters.lib === "all" || doc.workflow?.library === filters.lib).map(documentView).filter(doc => (!filters.type || filters.type === "all" || doc.type === filters.type) && (!filters.keyword || `${doc.name} ${doc.scene} ${doc.by}`.includes(filters.keyword)))
  const page = filters.page || 1
  const pageSize = filters.pageSize || 10
  return result({ items: docs.slice((page - 1) * pageSize, page * pageSize), total: docs.length, page, pageSize, hasMore: page * pageSize < docs.length })
}
export async function unitAction(input: UnitActionInput) {
  if (input.action !== "request-share") return unavailable("该知识操作")
  const fact = factCache.get(input.id)
  if (!fact?.id) throw new Error("请重新检索后申请共享")
  const all = input.shareScope === "全网"
  await api.applySharing({ card_id: fact.id, scope: all ? "all" : "provinces", ...(!all ? { provinces: input.shareScope?.replace(/^指定省份：/, "").split("、").filter(Boolean) || [] } : {}) })
  return result(factView(fact))
}
export async function qaAction(input: QaActionInput) {
  const assignee = input.action === "delegate" ? input.recipients?.[0]?.name.trim() : undefined
  if (input.action === "delegate" && (input.recipients?.length !== 1 || !assignee || assignee.length > 40)) throw new Error("请填写一名补充人姓名（1至40字）")
  let author = hostIdentity().name
  if (!author && input.action !== "bad") {
    try {
      const { ElMessageBox } = await import("element-plus")
      author = (await ElMessageBox.prompt("请填写平台核实的本人姓名", "操作人", { inputValidator: value => (!!value?.trim() && value.trim().length <= 40) || "请填写1至40字姓名" })).value.trim()
    } catch {
      throw new Error("已取消操作")
    }
  }
  if (input.action === "adopt" || input.action === "revise") {
    const choice = choiceCache.get(input.unitId || "")
    if (!choice) throw new Error("请重新提问取得当前问答对版本")
    const latest = await api.getQaPair(choice.id)
    if (latest.state !== "approved" || (latest.revision || 1) !== choice.revision) throw new Error("问答对版本或状态已变化，请重新提问")
    const body = { question: input.question, author, revision: choice.revision, ...(input.action === "revise" ? { answer: input.content } : {}) }
    const key = JSON.stringify([choice.id, body])
    if (!turns.has(key)) turns.set(key, crypto.randomUUID().replaceAll("-", ""))
    const response = await api.adoptQaPair(choice.id, { ...body, turn_id: turns.get(key)! })
    turns.delete(key)
    return result({ evaluationCount: 0, state: response.state })
  }
  const cards = [...new Set([...(input.referenceIds || []).filter(id => /^card_[0-9a-f]{64}$/.test(id)), ...(choiceCache.get(input.unitId || "")?.cards || [])])].slice(0, 20)
  if (input.action === "confirm") {
    if (!cards.length) throw new Error("本轮没有有效已发布卡片，暂不能生成问答对")
    const response = await api.addQaPair({ question: input.question, answer: input.content || "", author, cards })
    return result({ evaluationCount: 0, state: response.state, id: response.id })
  }
  if (input.action === "bad" || input.action === "delegate") {
    const response = await api.submitFeedback({ question: input.question, type: input.action === "bad" ? "回答有误" : "缺少依据", ...(input.content ? { note: input.content } : {}), ...(input.action === "delegate" ? { author, assignee, ...(cards.length ? { cards } : {}) } : {}) })
    return result({ evaluationCount: 0, state: response.state, id: response.id })
  }
  return unavailable(input.action === "good" ? "有帮助反馈" : "独立加入评测集")
}
export async function downloadCitation(unit: UnitView) {
  const citation = unit.client?.citations?.find(item => item.download_url && item.can_download !== false)
  if (citation?.download_url) await saveDownload(citationPath(citation.download_url), citation.filename)
}
export async function legacyRequest<T>(config: AxiosRequestConfig): Promise<ApiResponseData<T>> {
  const path = config.url || ""
  if (path === "knowledge/taxonomy") return result((await api.getTaxonomy()).groups as T)
  if (path === "knowledge/units/filter-options") return result(clientFilterOptions as T)
  if (path === "knowledge/documents/list-page") return await listDocuments(config.data as DocumentFilters) as ApiResponseData<T>
  if (path === "knowledge/qa/ask") return await askQuestion(config.data.question) as ApiResponseData<T>
  if (path === "knowledge/qa/actions") return await qaAction(config.data) as ApiResponseData<T>
  if (/^knowledge\/units\/[^/]+\/actions$/.test(path)) return await unitAction({ ...config.data, id: path.split("/")[2] }) as ApiResponseData<T>
  if (/^knowledge\/documents\/[^/]+\/detail$/.test(path)) return result(documentView(await api.getDocument(path.split("/")[2])) as T)
  return unavailable("此功能")
}
