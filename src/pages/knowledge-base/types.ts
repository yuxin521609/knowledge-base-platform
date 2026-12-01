export type RoleCode = "fj" | "qz" | "md" | "cf" | "hq" | "ex"
export type KnowledgeType = "事实结论" | "因素机理" | "分析方法" | "问答对" | "研判案例"
export type UnitStage = "c0" | "c1" | "p" | "s" | "g"
export type QualityLevel = 0 | 1 | 2 | 3
export type UnitAction = "confirm-city" | "submit-province" | "approve-province" | "reject-city" | "recognize" | "request-expert" | "certify" | "verify" | "request-share" | "publish" | "trial" | "reject-share" | "cite" | "request-access"

export interface KnowledgeUnit {
  id: string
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
  shareScope?: string
  version?: number
  versions?: { version: number, content: string, at: string }[]
  log: [string, string, string, string][]
}

export interface UnitView extends KnowledgeUnit {
  locked: boolean
  accessStatus: "none" | "pending" | "granted" | "denied"
  actions: UnitAction[]
}

export interface UnitFilters {
  role: RoleCode
  lib?: "all" | "pub" | "mine" | "other"
  type?: string
  level?: string
  source?: string
  keyword?: string
}

export interface CreateUnitInput {
  role: RoleCode
  type: KnowledgeType
  title: string
  content: string
  src: string
  scope: string
}

export interface UnitActionInput {
  id: string
  role: RoleCode
  action: UnitAction
  reason?: string
  shareScope?: string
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

export interface KnowledgeDocument {
  id: string
  name: string
  type: string
  lib: string
  scene: string
  by: string
  extractedCount: number
  status: "待抽取" | "待逐条校核" | "已抽取"
  size: string
  source: string
  tags: string[]
  candidates: Candidate[]
}

export interface DocumentFilters {
  role: RoleCode
  lib?: UnitFilters["lib"]
  type?: string
  source?: string
  keyword?: string
}

export interface DocumentView extends KnowledgeDocument {
  locked: boolean
  canExtract: boolean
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
}

export interface QaResult {
  kind: "similar" | "generated" | "none"
  question: string
  answer?: QaAnswer
  matchedUnit?: UnitView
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
}

export interface TodoItem {
  id: string
  title: string
  category: string
  sourceId: string
  actions: UnitAction[] | ("grant-access" | "deny-access" | "complete-supplement")[]
  status: string
  owner: string
}

export interface OperationsData {
  kpis: { label: string, value: string, note: string }[]
  rank: { name: string, unit: string, count: string | number, cites: number, hit: string }[]
  tasks: { id: string, title: string, action: string, done: string }[]
  taxonomy: Record<string, string[]>
  extensions: { t: string, parent: string, unit: string, prov: string, n: number, st: string }[]
}

export interface LibrarySummary {
  name: string
  description: string
  documents: number
  units: number
  verified: number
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
