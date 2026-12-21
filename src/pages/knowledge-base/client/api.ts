import type { Answer, Category, Context, Correction, Decision, DocumentRecord, Feedback, Health, Library, ManualEntry, QaPair, Revision, SearchFilters, Sharing, Taxonomy } from "./types"
import { json, send } from "./http"

function resource(id: string, length = 64) {
  if (!new RegExp(`^[0-9a-f]{${length}}$`).test(id))
    throw new Error(`请输入后端返回的 ${length} 位资源编号`)
  return id
}
const docPath = (id: string) => `/documents/${resource(id)}`
export const getHealth = () => send<Health>("/health")
export const getLibrary = () => send<Library>("/library")
export function getCategories() {
  return send<{
    nodes: Category[]
  }>("/categories")
}
export const getTaxonomy = () => send<Taxonomy>("/taxonomy")
export function updateTaxonomy(body: {
  action: "add" | "rename" | "merge" | "extend" | "recognize" | "apply" | "unify" | "request-type"
  name: string
  group?: string
  target?: string
  description?: string
}) {
  return json<Taxonomy>("/taxonomy", body)
}
export function getDocuments() {
  return send<{
    items: DocumentRecord[]
  }>("/documents")
}
export function upload(file: File, kind: string, scene?: string) {
  if (!/\.(docx|pdf|xlsx)$/i.test(file.name) || file.size < 1 || file.size > 15728640)
    throw new Error("请选择 1 字节至 15 MiB 的 DOCX、带文本层 PDF 或 XLSX 文件")
  if (file.name.length > 160)
    throw new Error("文件名不能超过160字")
  const query = new URLSearchParams({ filename: file.name, kind, ...(scene ? { scene } : {}) })
  return send<DocumentRecord>(`/documents?${query}`, { method: "POST", data: file, transformRequest: [data => data], headers: { "Content-Type": "application/octet-stream" }, timeout: 160000 })
}
export const extract = (id: string, provider: Library["extract_provider"], restart = false) => json<DocumentRecord>(`${docPath(id)}/extract`, { provider, restart }, 12000, 180000)
export const getDocument = (id: string) => send<DocumentRecord>(`${docPath(id)}/workspace`)
export function previewDocument(id: string) {
  return send<{
    text: string
    truncated: boolean
  }>(`${docPath(id)}/preview`)
}
export const originalPath = (id: string) => `${docPath(id)}/original`
export const manualEntry = (body: ManualEntry) => json<DocumentRecord>("/manual-form", body)
export function reviewCandidate(id: string, body: {
  candidate: string
  version: string
  decision: string
  category_id?: string | null
  note?: string
}) {
  return json<Decision>(`${docPath(id)}/review`, body)
}
export const reviseCandidate = (id: string, body: Revision) => json<DocumentRecord>(`${docPath(id)}/revise`, body, 262144)
export function reviewCorrection(id: string, body: {
  candidate: string
  submitted_at: string
  decision: "approved" | "rejected"
  note?: string
}) {
  return json<Correction>(`${docPath(id)}/correction-review`, body)
}
export const publishDocument = (id: string) => json<DocumentRecord>(`${docPath(id)}/publish`, {})
export function ask(body: {
  question: string
  interaction?: "automatic" | "guided" | "generate"
  context?: Context | null
  filters?: SearchFilters
  top_k?: number
}) {
  return json<Answer>("/ask", body, 16000, 180000)
}
export function search(body: {
  question?: string
  filters?: SearchFilters
  context?: Context | null
  top_k?: number
}) {
  return json<Answer>("/search", body, 16000, 180000)
}
export function submitFeedback(body: {
  question: string
  type: "回答有误" | "缺少依据"
  answer?: string
  note?: string
  author?: string
  assignee?: string
  cards?: string[]
}) {
  return json<{
    id: string
    state: string
    submitted_at?: string
  }>("/feedback", body, 16000)
}
export const getFeedback = (id: string) => send<Feedback>(`/feedback/${resource(id, 32)}`)
export function replyFeedback(id: string, body: {
  reviewer: string
  resolution: string
}) {
  return json<Feedback>(`/feedback/${resource(id, 32)}/reply`, body, 16000)
}
export function confirmFeedback(id: string, body: {
  author: string
  cards?: string[]
}) {
  return json<{
    id: string
    state: string
  }>(`/feedback/${resource(id, 32)}/confirm`, body, 16000)
}
export function addQaPair(body: {
  question: string
  answer: string
  author: string
  cards: string[]
}) {
  return json<{
    id: string
    state: string
  }>("/qa-pairs", body, 16000)
}
export const getQaPair = (id: string) => send<QaPair>(`/qa-pairs/${resource(id, 32)}`)
export function adoptQaPair(id: string, body: {
  question: string
  author: string
  turn_id: string
  revision: number
  answer?: string
}) {
  return json<{
    id: string
    state: string
    revision: number
    adoption_count: number
    pending_revision?: number
  }>(`/qa-pairs/${resource(id, 32)}/adopt`, body, 16000)
}
export function reviewQaPair(id: string, body: {
  reviewer: string
  decision: "approved" | "rejected"
  note?: string
  revision?: number
}) {
  return json<{
    id: string
    state: string
  }>(`/qa-pairs/${resource(id, 32)}/review`, body, 16000)
}
export function getSharing() {
  return send<{
    items: Sharing[]
  }>("/sharing")
}
export function applySharing(body: {
  card_id: string
  scope: "all" | "provinces"
  provinces?: string[]
  note?: string
}) {
  return json<Sharing>("/sharing", body)
}
export function reviewSharing(id: string, body: {
  updated: string
  decision: "approved" | "rejected"
  note?: string
}) {
  return json<Sharing>(`/sharing/${resource(id)}/review`, body)
}
