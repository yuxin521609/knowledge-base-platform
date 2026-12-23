export type Role = "city" | "province" | "hq" | "expert" | "admin"
export type KnowledgeKind = "observation" | "analysis" | "prediction" | "definition" | "method" | "rule" | "procedure" | "operation"
export type KnowledgeType = "事实知识" | "方法知识" | "流程知识" | "推理知识" | "案例与经验" | "问答对"
export type Stage = "city" | "province" | "hq" | "expert" | "ready" | "published"
export interface Health {
  status: string
  api_version: string
  database: string
  model_understanding: boolean
  harness?: boolean
}
export interface Library {
  provinces: string[]
  roles: Record<string, string>
  role_menus: Record<string, string[]>
  stages: Record<string, string>
  extract_provider: "intranet" | "deepseek" | "ollama"
}
export interface Category {
  code: string
  path: string[]
  level?: number
}
export interface Taxonomy {
  groups: Record<string, string[]>
  details?: Record<string, Record<string, string>>
  tags: {
    id: string
    name: string
    parent: string
    library: string
    city: string
    author: string
    state: string
  }[]
  versions?: {
    at: string
    author: string
    action: string
    name: string
    target?: string
    library: string
  }[]
  type_requests?: {
    name: string
    library: string
    author: string
  }[]
}
export interface Evidence {
  quote: string
  context_quote?: string
  section_path?: string[]
  page_number?: number
}
export interface Decision {
  status?: string
  stage?: string
  city_confirmed?: boolean
  discarded?: boolean
  reviewer?: string
  note?: string
  at?: string
  category_id?: string
  history?: {
    stage: string
    action: string
    reviewer: string
    note?: string
    at: string
  }[]
}
export interface Correction {
  author: string
  submitted_at: string
  note?: string
  status: string
  reviewer?: string
  review_note?: string
  proposal: Partial<Candidate>
  quotes?: string[]
  reviewed_at?: string
  release?: string
}
export interface Candidate {
  id: string
  version: string
  subject: string
  relation: string
  object: string
  kind: KnowledgeKind
  time_text?: string
  region?: string
  knowledge_type?: string
  category_id?: string | null
  category_path?: string[]
  effective_category?: Category | null
  suggested_category?: Category | null
  confidence?: number
  stage?: string | null
  actions?: {
    review?: boolean
    refer?: boolean
    manage?: boolean
  } | null
  available_actions?: string[]
  action_labels?: Record<string, string>
  published: boolean
  held: boolean
  issues?: string[]
  category_only?: boolean
  category_reason?: string
  decision: Decision
  evidence: Evidence[]
  correction?: Correction | null
  correction_history?: Correction[]
}
export interface Progress {
  completed_chunks?: number
  total_chunks?: number
  failed_chunks?: {
    number: number | null
    reason: string
  }[]
}
export interface DocumentRecord extends Progress {
  id: string
  filename: string
  state: string
  kind: string
  scene?: string
  sha256?: string
  size?: number
  count: number
  created?: string
  updated?: string
  workflow: {
    role: string
    library: string
    city?: string
    author: string
  }
  provider?: Library["extract_provider"]
  restart_id?: string
  restart_provider?: Library["extract_provider"]
  restart_progress?: Progress
  message?: string
  actions?: {
    review?: boolean
    extract?: boolean
    publish?: boolean
  }
  candidates?: Candidate[]
  bulk_items?: { candidate: string, version: string, decision: string }[]
  can_finish?: boolean
  review_categories?: Category[]
  classification_level?: number | null
  review_counts?: {
    pending: number
    approved: number
    rejected: number
    published: number
  }
  review_stages?: Record<string, number>
  pending_corrections?: number
  receipts?: {
    count: number
    published_at: string
    release: string
    review_scope?: string
  }[]
  manual?: {
    title: string
    type: string
    content: string
    source?: string
    category_branch?: string
    attachment_id?: string
  }
}
export interface Citation extends Evidence {
  filename: string
  sha256?: string
  download_url?: string
  can_download?: boolean
}
export interface Fact {
  id?: string
  title?: string
  subject: string
  relation: string
  object: string
  kind: string
  region?: string
  time_text?: string
  citations: Citation[]
  quote?: string
  filename?: string | null
  source_type?: string
  library?: string
  shared_from?: string | null
  usage_boundary?: string
  category_id?: string | null
  category_path?: string[]
  revision?: number
  review_scope?: string
}
export interface Context {
  region: string
  subject: string
  period: string
  kind: string
  metrics: string[]
}
export interface SearchFilters {
  region?: string
  subject?: string
  metric?: string
  period?: string
  kind?: KnowledgeKind
  source_type?: "report" | "training"
}
export interface QaChoice {
  id: string
  question: string
  answer: string
  similarity: number
  revision: number
  adoption_count?: number
  updated?: string
  context?: Context | null
  cards: string[]
}
export interface Answer {
  state: string
  answer?: string
  notice?: string | null
  clarification?: string | null
  qa_candidates?: QaChoice[]
  answer_points?: {
    text: string
    fact_indices: number[]
  }[]
  facts: Fact[]
  interpreted_question?: string
  filters?: SearchFilters
  context?: Context | null
  knowledge_path?: string | null
  scope?: string
  qa_pair_id?: string | null
  case_id?: string | null
  standard_answer?: string | null
  source_answer?: string | null
  case_answer?: string | null
  error_id?: string
}
export interface Feedback {
  id: string
  state: string
  question: string
  answer?: string
  author?: string
  assignee?: string
  reviewer?: string
  type?: string
  note?: string
  resolution?: string
  cards?: string[]
  library?: string
  updated?: string
  qa_pair_id?: string
}
export interface QaPair {
  id: string
  state: string
  question: string
  answer: string
  author: string
  library?: string
  cards: string[]
  revision?: number
  updated?: string
  reviewer?: string
  note?: string
  pending_revision?: {
    revision: number
    question: string
    author: string
    answer: string
    submitted_at: string
  } | null
  versions?: {
    revision: number
    answer: string
    updated: string
  }[]
  evaluation_cases?: {
    revision: number
    question: string
    answer: string
    cards: string[]
    enrolled_at: string
  }[]
}
export interface Sharing {
  id: string
  card_id: string
  title: string
  author: string
  note?: string
  created?: string
  source_library: string
  scope: string
  targets: string[]
  state: string
  updated: string
  copies?: {
    library: string
    card: string
    collection?: string
    release?: string
  }[]
  evidence?: Evidence[]
  history?: {
    decision: string
    reviewer: string
    review_note?: string
    at: string
  }[]
}
export interface ManualEntry {
  type: KnowledgeType
  title: string
  subject: string
  relation: string
  object: string
  content: string
  time_text?: string
  source?: string
  scene?: string
  category_branch?: string
  attachment_id?: string
  manual_meta?: { scope?: string, dimension?: string, entry_date?: string, industry?: string }
}
export interface Revision {
  candidate: string
  version: string
  subject: string
  relation: string
  object: string
  kind: KnowledgeKind
  time_text: string
  region: string
  category_id: string | null
  quotes: string[]
  note: string
}
