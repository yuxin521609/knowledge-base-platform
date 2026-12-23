export type RoleCode = "fj" | "qz" | "md" | "cf" | "hq" | "ex"
export type KnowledgeType = "事实结论" | "因素机理" | "分析方法" | "问答对" | "研判案例" | "流程知识"
export type UnitTypeCode = "fact" | "mechanism" | "method" | "qa" | "case" | "process"
// c0/c1：地市确认与省级审核；p：省级库；s：共享审核；g：通用库。
export type UnitStage = "c0" | "c1" | "p" | "s" | "g"
// 等级依次为草稿、单位认可、专家认证、后验验证。
export type QualityLevel = 0 | 1 | 2 | 3
export type UnitAction = "confirm-city" | "revise-return" | "discard-city" | "submit-province" | "approve-province" | "approve-province-expert" | "reject-city" | "recognize" | "reject-draft" | "request-expert" | "certify" | "reject-expert" | "accept-expert" | "return-expert" | "verify" | "request-share" | "publish" | "trial" | "reject-share" | "cite" | "request-access"

// 持久化的知识实体；UnitView 额外包含当前身份的授权与操作信息。
export interface KnowledgeUnit {
  id: string
  createdAt?: string
  subtype?: string
  analysisDimension?: string
  industry?: string
  type: KnowledgeType
  title: string
  content: string
  src: string
  scope: string
  until: string
  by: string
  lib: string
  city?: string
  lv: QualityLevel
  stage: UnitStage
  cites: number
  hit: string
  rule?: string
  use?: string
  how?: string
  origin?: string
  trial?: boolean
  returnReason?: string
  expertReviewPending?: boolean
  shareScope?: string
  version?: number
  versions?: { version: number, content: string, at: string }[]
  log: [string, string, string, string][]
}

export interface UnitView extends KnowledgeUnit {
  client?: { status: string, source?: string, similarity?: number, revision?: number, citations?: import("./client/types").Citation[], review?: { document: import("./client/types").DocumentRecord, candidate: import("./client/types").Candidate } }
  flowNodes?: { label: string, state: string }[]
  revisionTarget?: { documentId: string, candidateId: string }
  canReview?: boolean
  canAmend?: boolean
  flowStatus: string
  locked: boolean
  accessStatus: "none" | "pending" | "granted" | "denied"
  actions: UnitAction[]
}

export interface UnitFilters {
  role: RoleCode
  lib?: string
  type?: string
  level?: string
  source?: string
  knowledgeStatus?: string
  knowledgeSource?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface UnitFilterOptions {
  unitType: { code: string, label: string, storedValue: string }[]
  libraryScope: { code: string, label: string, storedValue: string }[]
  qualityLevel: { code: string, label: string, storedValue: string }[]
  unitSource: { code: string, label: string, storedValue: string }[]
  unitStage: { code: string, label: string, storedValue: string }[]
}

export interface UnitPage {
  items: UnitView[]
  total: number
  filters?: import("./client/api").PageFilters
  overviewTotal?: number
  counts: Partial<Record<UnitTypeCode, number>>
  page: number
  pageSize: number
  hasMore: boolean
}

export interface CreateUnitInput {
  role: RoleCode
  type: KnowledgeType
  title: string
  content: string
  src: string
  scope: string
  categoryBranch?: string
  attachmentName?: string
}

export interface UnitActionInput {
  id: string
  role: RoleCode
  action: UnitAction | "amend"
  reason?: string
  shareScope?: string
  experts?: string[]
}

export interface Candidate {
  id: string
  type: KnowledgeType
  title: string
  content: string
  src: string
  conf: string
  need: string
  status: "pending" | "confirmed" | "discarded"
  discardReason?: string
}

// 文档抽取按“待抽取 → 待逐条校核 → 已抽取”流转。
export interface KnowledgeDocument {
  id: string
  name: string
  type: string
  lib: string
  scene: string
  by: string
  uploadedAt?: string
  extractedCount: number | null
  status: "待抽取" | "待逐条校核" | "已抽取"
  size: string
  source: string
  tags: string[]
  candidates: Candidate[]
  extractionMode?: "ai" | "template"
}

export interface DocumentFilters {
  role: RoleCode
  lib?: string
  type?: string
  source?: string
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface Page<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

export interface DocumentView extends KnowledgeDocument {
  client?: import("./client/types").DocumentRecord
  statusLabel?: string
  locked: boolean
  canExtract: boolean
  hasFile?: boolean
  accessStatus?: "none" | "pending" | "granted" | "denied"
}

export interface UploadDocumentInput {
  role: RoleCode
  name: string
  size: string
  type: string
  tags: string[]
  scene: string
}

export interface SampleFile {
  k: string
  name: string
  type: string
  scene: string
}

export interface QaAnswer {
  q: string
  mode: string
  points: [string, string][]
  refs: string[]
  usedRule?: string
  usedSrc?: string
}

export interface DocumentStatistics {
  documents: number
  extracted: number
  citations: number
  byType: { type: KnowledgeType, count: number }[]
}

export interface QaResult {
  client?: import("./client/types").Answer
  kind: "similar" | "generated" | "none"
  question: string
  answer?: QaAnswer
  matchedUnit?: UnitView
  matchedUnits?: UnitView[]
  references: UnitView[]
}

export interface QaActionInput {
  role: RoleCode
  question: string
  action: "adopt" | "revise" | "confirm" | "good" | "bad" | "evaluate" | "delegate"
  unitId?: string
  content?: string
  referenceIds?: string[]
  assignee?: RoleCode
  assignees?: RoleCode[]
  assigneeNames?: string[]
  recipients?: { name: string, role: RoleCode }[]
}

export interface TodoTag {
  k: string
  v: string
}

export interface TodoItem {
  id: string
  title: string
  category: string
  categoryLabel?: string
  sourceId: string
  candidateId?: string
  version?: string | number
  updated?: string
  rawActions?: string[]
  reviewDecision?: "approve_publish"
  shareProvinces?: string[]
  actionLabels?: Record<string, string>
  actions: UnitAction[] | ("grant-access" | "deny-access" | "grant-document-access" | "deny-document-access" | "complete-supplement" | "confirm-supplement" | "confirm-tag" | "merge-tag" | "submit-reply" | "transfer-expert" | "approve-tag" | "keep-tag" | "approve-type" | "reject-type")[]
  status: string
  owner: string
  province?: string
  content?: string
  note?: string
  checks?: string[]
  tags?: TodoTag[]
}

export interface OperationsData {
  home: { title: string, documentCount: number, unitCount: number, ruleCount: number }
  reminders: { id: string, title: string, action: "todos" | "share" | "unit" | "contribution", label: string, sourceId: string }[]
  rules: { id: string, name: string, category: string, object: string, description: string, expression: string, scope: string, version: string, status: string, source: string, parameters: string[][] }[]
  kpis: { label: string, value: string, note: string }[]
  rank: { name: string, unit: string, count: string | number, cites: number, hit: string }[]
  tasks: { id: string, title: string, action: string, done: string }[]
  taxonomy: Record<string, string[]>
  extensions: { t: string, parent: string, unit: string, prov: string, n: number, st: string, mergedInto?: string }[]
  taxonomyVersions?: string[]
  typeRequests?: { name: string, unit: string, status: string }[]
}

export interface TaxonomyActionInput {
  role: RoleCode
  action: "add-unified" | "rename-unified" | "merge-unified" | "add-extension" | "request-type" | "request-unified" | "confirm-extension" | "include-unified" | "keep-provincial" | "approve-type" | "reject-type"
  group?: string
  name: string
  province?: string
  target?: string
  description?: string
  templates?: KnowledgeType[]
}

export interface LibrarySummary {
  name: string
  description: string
  documents: number
  units: number
  verified: number
  mine?: boolean
  permission?: string
}

export interface PermissionRole {
  id: string
  name: string
  type: string
  desc: string
  funcs: string[]
  libs: string[]
  orgs: string[]
  flows: string[]
}

export interface PermissionUser {
  id: string
  username?: string
  name: string
  org: string
  role: string
  until: string
  status: string
}

export interface PermissionAudit {
  time: string
  by: string
  act: string
  change: string
  reason: string
}

export interface PermissionData {
  roles: PermissionRole[]
  users: PermissionUser[]
  audit: PermissionAudit[]
}

export interface Factor {
  id: string
  name: string
  cat: string
  scenes: string[]
  inds: string[]
  rule?: string
  mechs: { obj: string, rel: string, lib: string, lv: number, area: string, scale: string[] }[]
}
