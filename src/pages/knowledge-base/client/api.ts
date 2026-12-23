import type { Answer, Candidate, Category, Context, Correction, Decision, DocumentRecord, Feedback, Health, Library, ManualEntry, QaPair, Revision, SearchFilters, Sharing, Taxonomy } from "./types"
import { downloadBlob, json, send } from "./http"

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
    items: DocumentPageItem[]
  }>("/pages/documents").then(response => ({
    items: response.items.map(item => ({
      id: item.id,
      filename: item.filename,
      state: item.state,
      kind: item.kind || "",
      scene: item.scene,
      size: item.size,
      count: item.count || 0,
      created: item.created,
      updated: item.updated,
      workflow: { role: "", library: item.library_label || "", author: item.author || "" },
      review_counts: { pending: item.review_counts?.pending || 0, approved: item.review_counts?.approved || 0, rejected: item.review_counts?.rejected || 0, published: item.review_counts?.published || 0 }
    } as DocumentRecord))
  }))
}

export interface FilterOption {
  code: string
  label: string
}

export interface PageFilters {
  categories?: FilterOption[]
  classifications?: Category[]
  dimensions?: string[]
  document_types?: string[]
  industries?: string[]
  origins?: FilterOption[]
  regions?: string[]
  review_levels?: FilterOption[]
  sources?: FilterOption[]
  states?: FilterOption[]
  tasks?: FilterOption[]
  visible_libraries?: { scope: string, library: string, label: string }[]
}

interface FlowEvent {
  stage?: string
  action?: string
  reviewer?: string
  at?: string
  note?: string
}

export interface KnowledgePageItem {
  id: string
  knowledge_id?: string | null
  document_id?: string
  candidate_id?: string
  title?: string
  content?: string
  category_id?: string
  category_path?: string[]
  category_label?: string
  knowledge_type?: string
  origin?: string
  origin_label?: string
  library_label?: string
  source_name?: string
  scope?: string
  dimension?: string
  industry?: string
  author?: string
  published_at?: string
  citation_count?: number
  review_level?: string
  review_level_label?: string
  recognition_level?: string
  recognition_level_label?: string
  actions?: { review?: boolean }
  available_actions?: string[]
  published?: boolean
  held?: boolean
  category_only?: boolean
  knowledge_state?: string
  history?: FlowEvent[]
  flow?: FlowEvent[]
  flow_nodes?: { label: string, state: string }[]
  candidate?: unknown
  sharing?: unknown[]
}

export interface KnowledgePageResponse {
  items: KnowledgePageItem[]
  page: number
  page_size: number
  total: number
  has_more: boolean
  statistics?: { total?: number, category_counts?: Record<string, number>, by_knowledge_type?: Record<string, number> }
  me?: Record<string, unknown>
  menus?: string[]
  pending_count?: number
  filters?: PageFilters
  can_create?: boolean
  create_entries?: unknown[]
  share_provinces?: string[]
  experts?: unknown[]
}

export const getKnowledgePage = (params: Record<string, unknown>) => send<KnowledgePageResponse>("/pages/units", { params })

export interface DocumentPageItem {
  id: string
  filename: string
  state: string
  kind?: string
  scene?: string
  size?: number
  author?: string
  created?: string
  updated?: string
  count?: number
  review_counts?: { pending?: number, approved?: number, rejected?: number, published?: number }
  state_label?: string
  source?: string
  source_label?: string
  library_label?: string
  available_actions?: string[]
}

export interface DocumentPageResponse {
  items: DocumentPageItem[]
  page: number
  page_size: number
  total: number
  has_more: boolean
  statistics?: { synced_documents?: number, extracted_units?: number, monthly_citations?: number, by_type?: { type: string, count: number }[] }
  me?: Record<string, unknown>
  menus?: string[]
  pending_count?: number
  filters?: PageFilters
  can_upload?: boolean
  can_sync?: boolean
  schedule?: Record<string, unknown>
  achievement_config?: Record<string, unknown>
}

export const getDocumentPage = (params: Record<string, unknown>) => send<DocumentPageResponse>("/pages/documents", { params })

export interface TodoPageItem {
  id?: string
  category: string
  source_id: string
  stage?: string
  candidate_id?: string
  version?: string | number
  title: string
  content?: string
  note?: string
  task_label?: string
  action_labels?: Record<string, string>
  sharing?: { updated?: string }
  share_provinces?: string[]
  available_actions?: string[]
  check_results?: unknown[]
  experts?: unknown[]
  updated?: string
  [key: string]: unknown
}

export interface TodoPageResponse {
  items: TodoPageItem[]
  page: number
  page_size: number
  total: number
  has_more: boolean
  statistics?: Record<string, unknown>
  me?: Record<string, unknown>
  menus?: string[]
  pending_count?: number
  filters?: PageFilters
}

export const getTodoPage = (params: Record<string, unknown>) => send<TodoPageResponse>("/pages/todos", { params })

export function getOperationsPage() {
  return send<{
    total: number
    items: Record<string, unknown>[]
    organizations?: string[]
    roles?: (string | { code: string, label: string })[]
    default_role?: string
    available_actions?: string[]
    me?: Record<string, unknown>
    menus?: string[]
    pending_count?: number
  }>("/pages/operations")
}

export function saveOperations(items: Array<{ id?: string, version?: string, name?: string, org?: string, role?: string, remark?: string, change_reason?: string, enabled?: boolean }>) {
  return json<{
    ids: string[]
    success_count: number
    failure_count: number
  }> ("/operations/save", { items })
}

export function previewOperations(file: File) {
  return send<{
    total: number
    valid_count: number
    failure_count: number
    items: Record<string, unknown>[]
    errors: unknown[]
  }>("/operations/preview", { method: "POST", data: file, headers: { "Content-Type": "application/octet-stream" } })
}

export const downloadOperationsTemplate = () => downloadBlob("/operations/template")
export function upload(file: File, kind: string, scene?: string) {
  if (!/\.(docx|pdf|xlsx)$/i.test(file.name) || file.size < 1 || file.size > 15728640)
    throw new Error("请选择 1 字节至 15 MiB 的 DOCX、带文本层 PDF 或 XLSX 文件")
  if (file.name.length > 160)
    throw new Error("文件名不能超过160字")
  const query = new URLSearchParams({ filename: file.name, kind, ...(scene ? { scene } : {}) })
  return send<DocumentRecord>(`/documents?${query}`, { method: "POST", data: file, transformRequest: [data => data], headers: { "Content-Type": "application/octet-stream" }, timeout: 160000 })
}
export const extract = (id: string, provider: Library["extract_provider"], restart = false, keepPublished = false) => json<DocumentRecord>(`${docPath(id)}/extract`, { provider, restart, ...(keepPublished ? { keep_published: true } : {}) }, 12000, 180000)
export const getDocument = (id: string) => send<DocumentRecord>(`${docPath(id)}/workspace`)
export function previewDocument(id: string) {
  return send<{
    text: string
    truncated: boolean
  }>(`${docPath(id)}/preview`)
}
export const originalPath = (id: string) => `${docPath(id)}/original`
interface ManualEntryResult extends DocumentRecord {
  next_view?: string
  review_warning?: string
  candidate?: Candidate
  review_level?: string
}

export const manualEntry = (body: Omit<ManualEntry, "type" | "subject" | "relation" | "object"> & { type: string } & Partial<Pick<ManualEntry, "subject" | "relation" | "object">>) => json<ManualEntryResult>("/manual-form", body)
export function reviewCandidate(id: string, body: {
  candidate: string
  version: string
  decision: string
  category_id?: string | null
  note?: string
  expert_assignees?: string[]
}) {
  return json<Decision>(`${docPath(id)}/review`, body)
}
export function batchReviewCandidates(id: string, items: (NonNullable<DocumentRecord["bulk_items"]>[number] & { revision?: Omit<Revision, "candidate" | "version"> })[]) {
  return json<{ success_count: number, failure_count: number }>(`${docPath(id)}/batch-review`, { items }, 262144)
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
export const runAchievements = () => json<{ library: string, minutes?: number, status: string, items: { source_id: string, document_id: string }[] }>("/achievements/run", {})
export const getExperts = (params?: { keyword?: string, page?: number, page_size?: number }) => send<{ items: { id: string, name: string, org: string, region?: string, specialty?: string, certification_count_365d?: number, hit_rate?: number | null }[], total: number, page: number, page_size: number, has_more: boolean }>("/experts", { params })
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
  provinces?: string[]
}) {
  return json<Sharing>(`/sharing/${resource(id)}/review`, body)
}
