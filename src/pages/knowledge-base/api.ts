import type { AxiosRequestConfig } from "axios"
import type { CreateUnitInput, DocumentFilters, DocumentStatistics, DocumentView, Factor, KnowledgeDocument, KnowledgeType, LibrarySummary, OperationsData, Page, PermissionData, PermissionUser, QaActionInput, QaResult, RoleCode, SampleFile, TaxonomyActionInput, TodoItem, UnitAction, UnitActionInput, UnitFilterOptions, UnitFilters, UnitPage, UnitStage, UnitTypeCode, UnitView, UploadDocumentInput } from "./types"
import { request } from "@/http/axios"
import * as clientAdapter from "./client/adapter"
import * as backendApi from "./client/api"
import { originalPath } from "./client/api"
import { downloadBlob } from "./client/http"
import { unitFilterOptions } from "./constants"
import * as mock from "./mock"
import { displayStorageTime } from "./presentation"

export const clientMode = clientAdapter.clientMode

/** 独立开发模式走本地后端；演示与子应用模式仍可使用本地 Mock。 */
const useMock = import.meta.env.VITE_KB_MOCK !== "false"
export const mockDocuments = useMock

/** Mock 与后端使用相同的业务响应结构。 */
function call<T>(config: AxiosRequestConfig, _local: () => Promise<ApiResponseData<T>>) {
  return request<ApiResponseData<T>>(config)
}

/** 演示数据沿用真实接口的分页结构，切换环境后页面逻辑保持一致。 */
function localPage<T>(items: T[], page = 1, pageSize = 10): ApiResponseData<Page<T>> {
  const offset = (page - 1) * pageSize
  return { code: 0, data: { items: items.slice(offset, offset + pageSize), total: items.length, page, pageSize, hasMore: offset + pageSize < items.length }, message: "操作成功" }
}

const typeByCode: Record<string, KnowledgeType> = { fact: "事实结论", mechanism: "因素机理", method: "分析方法", process: "流程知识", case: "研判案例", qa: "问答对" }
const typeByLabel: Record<string, KnowledgeType> = { 事实知识: "事实结论", 事实结论: "事实结论", 推理知识: "因素机理", 因素机理: "因素机理", 方法知识: "分析方法", 分析方法: "分析方法", 流程知识: "流程知识", 案例与经验: "研判案例", 研判案例: "研判案例", 常见问答: "问答对", 问答对: "问答对" }
const statusStage: Record<string, UnitStage> = { draft: "c0", city_recognized: "c1", province_recognized: "p", expert_certified: "p", published: "g", duplicate_review: "s" }
const typeCodeAliases: Record<string, UnitTypeCode> = { F: "fact", M: "method", P: "process", I: "mechanism", C: "case", QA: "qa", 事实知识: "fact", 方法知识: "method", 流程知识: "process", 推理知识: "mechanism", 案例与经验: "case", 常见问答: "qa" }
const actionMap: Record<string, UnitAction> = { sharing: "request-share" }
const documentStatusCodes: Record<string, string> = { "待抽取": "uploaded", "正在抽取": "extracting", "部分完成，待续跑": "partial", "抽取失败": "failed", "待逐条校核": "review", "发布中": "publishing", "已抽取": "published" }

function unitFromBackend(item: backendApi.KnowledgePageItem, filters?: backendApi.PageFilters): UnitView {
  const category = (item.category_path?.length ? item.category_path : item.category_label?.split("/") || []).map(label => label.trim()).filter(label => !!label && label !== "—")
  const categoryType = typeCodeAliases[item.category_id?.split(".")[0] || ""]
  const businessType = item.knowledge_type || ""
  const type = typeByCode[categoryType] || typeByLabel[category[0]] || typeByCode[typeCodeAliases[businessType] || businessType] || "事实结论"
  const subtype = (category.length > 1 || typeByLabel[category[0]] ? category.slice(1) : category).join(" / ")
  const actions = (item.available_actions || []).map(action => actionMap[action]).filter(Boolean) as UnitAction[]
  const availableActions = item.available_actions || []
  const published = item.published === true || item.review_level === "published" || item.knowledge_state === "published"
  const log = (item.history?.length ? item.history : item.flow || []).map(entry => [entry.at || "", entry.reviewer || "", entry.action || "", entry.note || ""] as [string, string, string, string])
  return {
    id: item.id,
    type,
    title: item.title || "未提供标题",
    content: item.content || "",
    src: item.source_name || "—",
    scope: item.scope || "—",
    until: item.published_at || "—",
    createdAt: item.published_at || undefined,
    by: item.author || "—",
    lib: item.library_label?.trim() || "—",
    subtype,
    analysisDimension: item.dimension || "—",
    industry: item.industry,
    lv: item.recognition_level === "expert" ? 2 : item.recognition_level === "province" ? 1 : 0,
    stage: statusStage[item.review_level || ""] || "p",
    cites: item.citation_count || 0,
    hit: "—",
    log,
    actions,
    locked: false,
    accessStatus: "none",
    canReview: !published && (!item.held || item.category_only === true) && (item.available_actions
      ? availableActions.some(action => ["review", "recognize", "rejected", "approve_publish", "expert", "confirm", "approve", "approved", "submit_province"].includes(action))
      : item.actions?.review === true),
    revisionTarget: published && availableActions.includes("revise") && item.document_id && item.candidate_id
      ? { documentId: item.document_id, candidateId: item.candidate_id }
      : undefined,
    flowNodes: item.flow_nodes,
    canAmend: false,
    flowStatus: item.review_level_label || item.recognition_level_label || "未提供",
    client: {
      status: item.review_level_label || filters?.review_levels?.find(option => option.code === item.review_level)?.label || "未提供",
      source: item.origin_label || filters?.origins?.find(option => option.code === item.origin)?.label || "未提供"
    }
  }
}

function documentFromBackend(item: backendApi.DocumentPageItem, filters?: backendApi.PageFilters): DocumentView {
  const status: KnowledgeDocument["status"] = item.state === "uploaded" ? "待抽取" : item.state === "published" ? "已抽取" : "待逐条校核"
  const actions = item.available_actions || []
  return {
    id: item.id,
    name: item.filename,
    type: item.kind || "未提供",
    lib: item.library_label || "未提供",
    scene: item.scene || "—",
    by: item.author || "—",
    uploadedAt: item.created,
    extractedCount: item.review_counts?.published ?? item.count ?? null,
    status,
    size: item.size === undefined ? "—" : `${(item.size / 1048576).toFixed(2)} MB`,
    statusLabel: item.state_label || filters?.states?.find(option => option.code === item.state)?.label,
    source: item.source_label || filters?.sources?.find(option => option.code === item.source)?.label || "未提供",
    tags: [],
    candidates: [],
    locked: false,
    canExtract: actions.includes("extract") || actions.includes("rerun_extract") || actions.includes("restart_extract") || item.state === "uploaded",
    hasFile: true,
    accessStatus: "none",
    client: item as unknown as import("./client/types").DocumentRecord
  }
}

export async function getPageFilters() {
  const { filters } = await backendApi.getDocumentPage({ page: 1, page_size: 1 })
  return filters ?? {}
}

// 概览、分类和文档模板数据。
export function getOverview(role: RoleCode) {
  return call<{ unitCount: number, documentCount: number, todoCount: number, scope: string }>(
    { url: "knowledge/overview", method: "get" },
    async () => {
      const { data: { libraries: _libraries, ...data }, ...response } = await mock.getOverviewApi(role)
      return { ...response, data }
    }
  )
}

export function getLibraries(role: RoleCode, page = 1) {
  return call<Page<LibrarySummary>>(
    { url: "knowledge/libraries/list-page", method: "post", data: { page, pageSize: 10 } },
    async () => localPage((await mock.getOverviewApi(role)).data.libraries, page)
  )
}

export function getSampleQuestions(page = 1) {
  return call<Page<string>>(
    { url: "knowledge/questions/samples/list-page", method: "post", data: { page, pageSize: 20 } },
    async () => localPage((await mock.getQuestionsApi()).data, page, 20)
  )
}

export function getSampleFiles(page = 1) {
  return call<Page<SampleFile>>(
    { url: "knowledge/documents/sample-files/list-page", method: "post", data: { page, pageSize: 10 } },
    async () => localPage((await mock.getSampleFilesApi()).data, page)
  )
}

export function getTaxonomy() {
  return call<Record<string, string[]>>(
    { url: "knowledge/taxonomy", method: "get" },
    mock.getTaxonomyApi
  )
}

export function getDocumentTypeTemplates() {
  return call<Record<string, KnowledgeType[]>>(
    { url: "knowledge/taxonomy/document-templates", method: "get" },
    mock.getDocumentTypeTemplatesApi
  )
}

export function manageTaxonomy(input: TaxonomyActionInput) {
  if (clientMode) return Promise.reject(new Error("最新接口文档未提供分类维护操作接口"))
  return call<Record<string, string[]>>(
    { url: "knowledge/taxonomy/actions", method: "post", data: input },
    () => mock.manageTaxonomyApi(input)
  )
}

// 知识单元查询和操作。
export function getUnitFilterOptions(): Promise<ApiResponseData<UnitFilterOptions>> {
  return useMock
    ? Promise.resolve({ code: 0, data: unitFilterOptions, message: "操作成功" })
    : Promise.reject(new Error("当前后端未提供知识筛选字典"))
}

export async function getKnowledgeUnits(filters: UnitFilters): Promise<ApiResponseData<UnitPage>> {
  if (clientMode) {
    const source = filters.knowledgeSource && filters.knowledgeSource !== "all" ? filters.knowledgeSource : undefined
    const response = await backendApi.getKnowledgePage({
      page: filters.page || 1,
      page_size: filters.pageSize || 10,
      keyword: filters.keyword,
      scope: filters.lib && filters.lib !== "all" ? filters.lib : undefined,
      origin: source,
      review_level: filters.knowledgeStatus && filters.knowledgeStatus !== "all" ? filters.knowledgeStatus : "all",
      category_id: filters.type && filters.type !== "all" ? filters.type : undefined
    })
    return {
      code: 0,
      data: {
        items: response.items.map(item => unitFromBackend(item, response.filters)),
        total: response.total,
        filters: response.filters,
        overviewTotal: response.statistics?.total ?? response.total,
        counts: Object.fromEntries([
          ...Object.entries(response.statistics?.by_knowledge_type || {}),
          ...Object.entries(response.statistics?.category_counts || {})
        ].map(([key, value]) => [typeCodeAliases[key] || key, value])),
        page: response.page,
        pageSize: response.page_size,
        hasMore: response.has_more
      },
      message: "操作成功"
    }
  }
  if (!useMock) {
    return request<ApiResponseData<UnitPage>>({ url: "pages/units", method: "get", params: {
      page: filters.page || 1,
      page_size: filters.pageSize || 10,
      keyword: filters.keyword,
      scope: filters.lib === "pub" ? "common" : filters.lib === "mine" ? "local" : undefined,
      origin: filters.knowledgeSource,
      review_level: filters.knowledgeStatus,
      knowledge_type: filters.type === "all" ? undefined : filters.type
    } })
  }
  const selectedType = unitFilterOptions.unitType.find(option => option.code === filters.type)?.storedValue
  const selectedSource = unitFilterOptions.unitSource.find(option => option.code === filters.source)?.storedValue
  const all = (await mock.getKnowledgeUnitsApi({ ...filters, type: "all", source: filters.source === "all" ? "all" : selectedSource })).data
  const counts: UnitPage["counts"] = {}
  all.forEach((unit) => {
    const code = unitFilterOptions.unitType.find(option => option.storedValue === unit.type)?.code as UnitTypeCode | undefined
    if (code) counts[code] = (counts[code] || 0) + 1
  })
  const filtered = filters.type && filters.type !== "all" ? all.filter(unit => unit.type === selectedType) : all
  const page = filters.page || 1
  const pageSize = filters.pageSize || 10
  const offset = (page - 1) * pageSize
  return {
    code: 0,
    data: { items: filtered.slice(offset, offset + pageSize), total: filtered.length, counts, page, pageSize, hasMore: offset + pageSize < filtered.length },
    message: "操作成功"
  }
}

export function getKnowledgeUnit(id: string, role: RoleCode) {
  if (clientMode) return Promise.reject(new Error("最新接口未提供知识单元详情接口，请从文档工作区查看详情"))
  return call<UnitView>(
    { url: `knowledge/units/${encodeURIComponent(id)}/detail`, method: "post" },
    () => mock.getKnowledgeUnitApi(id, role)
  )
}

export async function createKnowledgeUnit(input: Omit<CreateUnitInput, "type"> & { type: UnitTypeCode }): Promise<ApiResponseData<{ id: string, type?: string, review_level: string, recognition_level: string, next_view?: string, candidate?: unknown }>> {
  const type = unitFilterOptions.unitType.find(option => option.code === input.type)?.storedValue as KnowledgeType | undefined
  if (!type) throw new Error("知识类型枚举值不存在")
  if (clientMode) return backendApi.manualEntry({ type: type as import("./client/types").KnowledgeType, title: input.title, content: input.content, source: input.src, category_branch: input.categoryBranch, manual_meta: { scope: input.scope } }).then(data => ({ code: 0, data: data as unknown as { id: string, type?: string, review_level: string, recognition_level: string, next_view?: string, candidate?: unknown }, message: "操作成功" }))
  return request<ApiResponseData<{ id: string, type?: string, review_level: string, recognition_level: string, next_view?: string, candidate?: unknown }>>({
    url: "manual-form",
    method: "post",
    data: {
      type,
      title: input.title,
      content: input.content,
      source: input.src,
      category_branch: input.categoryBranch,
      manual_meta: { scope: input.scope }
    }
  })
}

export function runKnowledgeAction(input: UnitActionInput) {
  if (clientMode) {
    if (input.action !== "request-share") return Promise.reject(new Error("当前最新接口未提供该知识操作"))
    const scope = input.shareScope === "全网" ? { scope: "all" as const } : { scope: "provinces" as const, provinces: input.shareScope?.replace(/^指定省份：/, "").split("、").filter(Boolean) || [] }
    return backendApi.applySharing({ card_id: input.id, ...scope }).then(() => ({ code: 0, data: {} as UnitView, message: "操作成功" }))
  }
  const { role, id, ...data } = input
  return call<UnitView>({ url: `knowledge/units/${encodeURIComponent(id)}/actions`, method: "post", data }, () => mock.runKnowledgeActionApi(input))
}

export function runTodoAction(input: { sourceId: string, candidateId?: string, version?: string | number, action: string, reviewDecision?: string, reason?: string, expertIds?: string[], updated?: string, provinces?: string[] }) {
  if (!clientMode) return runKnowledgeAction({ id: input.sourceId, role: "fj", action: input.action as UnitAction, reason: input.reason })
  if (input.action === "publish") return backendApi.publishDocument(input.sourceId)
  if (["recognize", "approve-province", "submit-province", "certify", "confirm-city", "request-expert", "approve-province-expert", "reject-draft", "reject-city", "discard-city"].includes(input.action)) {
    if (!input.candidateId || input.version === undefined) throw new Error("待办缺少候选编号或版本，无法提交审核")
    const decision = input.action === "recognize" ? "recognize" : input.action === "confirm-city" ? "confirm" : input.action === "request-expert" || input.action === "approve-province-expert" ? "expert" : input.action === "reject-draft" || input.action === "reject-city" ? "rejected" : input.action === "discard-city" ? "discard" : ["approve-province", "submit-province", "certify"].includes(input.action) ? "approved" : "approve_publish"
    return backendApi.reviewCandidate(input.sourceId, { candidate: input.candidateId, version: String(input.version), decision: input.reviewDecision || decision, note: input.reason, ...(input.expertIds?.length ? { expert_assignees: input.expertIds } : {}) })
  }
  if (["approve-sharing", "reject-sharing"].includes(input.action)) {
    if (!input.updated) throw new Error("共享待办缺少版本时间，无法提交审核")
    return backendApi.reviewSharing(input.sourceId, { updated: input.updated, decision: input.action === "approve-sharing" ? "approved" : "rejected", note: input.reason, ...(input.provinces?.length ? { provinces: input.provinces } : {}) })
  }
  throw new Error("最新接口文档未提供该待办操作")
}

export function getDocuments(filters: DocumentFilters): Promise<ApiResponseData<Page<DocumentView> & { filters?: backendApi.PageFilters, canUpload?: boolean, canSync?: boolean }>> {
  if (clientMode) {
    return backendApi.getDocumentPage({
      page: filters.page || 1,
      page_size: filters.pageSize || 10,
      keyword: filters.keyword,
      scope: filters.lib && filters.lib !== "all" ? filters.lib : undefined,
      source: filters.source && filters.source !== "all" ? filters.source : undefined,
      state: filters.status && filters.status !== "all" ? documentStatusCodes[filters.status] || filters.status : undefined
    }).then(response => ({
      code: 0,
      data: {
        items: response.items.map(item => documentFromBackend(item, response.filters)),
        canUpload: response.can_upload,
        canSync: response.can_sync,
        filters: response.filters,
        total: response.total,
        page: response.page,
        pageSize: response.page_size,
        hasMore: response.has_more
      },
      message: "操作成功"
    }))
  }
  return call<Page<DocumentView>>({ url: "pages/documents", method: "get", params: { page: filters.page || 1, page_size: filters.pageSize || 10, keyword: filters.keyword, scope: filters.lib === "pub" ? "common" : filters.lib === "mine" ? "local" : undefined, source: filters.source, status: filters.status } }, async () => localPage((await mock.getDocumentsApi(filters)).data, filters.page, filters.pageSize))
}

export function getDocumentStatistics(role: RoleCode) {
  if (clientMode) {
    return backendApi.getDocumentPage({ page: 1, page_size: 1 }).then(response => ({ code: 0, data: {
      documents: response.statistics?.synced_documents || 0,
      extracted: response.statistics?.extracted_units || 0,
      citations: response.statistics?.monthly_citations || 0,
      byType: (response.statistics?.by_type || []).map(item => ({ type: item.type as KnowledgeType, count: item.count }))
    } as DocumentStatistics, message: "操作成功" }))
  }
  if (useMock) return mock.getDocumentStatisticsApi(role)
  return request<ApiResponseData<{ statistics?: { synced_documents?: number, extracted_units?: number, monthly_citations?: number, by_type?: { type: string, count: number }[] } }>>({ url: "pages/documents", method: "get", params: { page: 1, page_size: 1 } }).then(response => ({ ...response, data: { documents: response.data.statistics?.synced_documents || 0, extracted: response.data.statistics?.extracted_units || 0, citations: response.data.statistics?.monthly_citations || 0, byType: response.data.statistics?.by_type || [] } }))
}

// 演示文档的关联知识来自同一份演示数据，避免混入后端知识。
export function getDocumentKnowledgeUnits(role: RoleCode) {
  return mock.getKnowledgeUnitsApi({ role })
}

export function getDocument(id: string, role: RoleCode) {
  return call<KnowledgeDocument>(
    { url: `documents/${encodeURIComponent(id)}/workspace`, method: "get" },
    () => mock.getDocumentApi(id, role)
  )
}

export function requestDocumentAccess(id: string, role: RoleCode) {
  if (clientMode) return Promise.reject(new Error("最新接口文档未提供文档访问授权接口"))
  return call<string>(
    { url: `knowledge/documents/${encodeURIComponent(id)}/access-requests`, method: "post" },
    () => mock.requestDocumentAccessApi(id, role)
  )
}

/** 省级文档拥有方处理跨省查看申请；sourceId 为“申请角色:文档 ID”。 */
export function decideDocumentAccess(sourceId: string, granted: boolean, reason?: string) {
  if (clientMode) return Promise.reject(new Error("最新接口文档未提供文档访问授权接口"))
  const [requester, id] = sourceId.split(":", 2)
  return request<ApiResponseData<string>>({ url: `knowledge/documents/${encodeURIComponent(id)}/access-requests/${encodeURIComponent(requester)}/decision`, method: "post", data: { granted, reason } })
}

/** 真实模式提交文件内容；Mock 仅保存文件元数据。 */
export function uploadDocument(input: UploadDocumentInput, file?: File) {
  if (mockDocuments) return mock.uploadDocumentApi(input)
  if (!file) throw new Error("请选择要上传的文件")
  return request<ApiResponseData<KnowledgeDocument>>({
    url: `documents?filename=${encodeURIComponent(input.name)}&kind=${encodeURIComponent(input.type)}&scene=${encodeURIComponent(input.scene)}`,
    method: "post",
    headers: { "Content-Type": "application/octet-stream" },
    data: file
  })
}

/** 从后端下载已上传文档的原文件。 */
export const downloadDocument = (id: string) => clientMode ? downloadBlob(originalPath(id)) : request<Blob>({ url: `documents/${encodeURIComponent(id)}/original`, method: "get", responseType: "blob" })

export function syncPublishedDocuments(role: RoleCode) {
  if (clientMode) return backendApi.runAchievements().then(data => ({ code: 0, data: data.items.length, message: "操作成功" }))
  return call<number>(
    { url: "achievements/run", method: "post", data: {} },
    () => mock.syncPublishedDocumentsApi(role)
  )
}

export function startExtraction(id: string, role: RoleCode, selectedTypes?: KnowledgeType[]) {
  return call<KnowledgeDocument>(
    { url: `documents/${encodeURIComponent(id)}/extract`, method: "post", data: {}, timeout: 160000 },
    () => mock.startExtractionApi(id, role, selectedTypes)
  )
}

export function reviewCandidate(input: { documentId: string, candidateId: string, role: RoleCode, action: "confirm" | "discard" | "undo", content?: string, reason?: string }) {
  const { role, documentId, candidateId, ...data } = input
  const decision = input.action === "confirm" ? "confirm" : input.action === "discard" ? "discard" : "undo"
  return call<KnowledgeDocument>({ url: `documents/${encodeURIComponent(documentId)}/review`, method: "post", data: { candidate: candidateId, decision, content: data.content, note: data.reason } }, () => mock.reviewCandidateApi(input))
}

export function completeExtraction(id: string, role: RoleCode) {
  return call<number>(
    { url: `documents/${encodeURIComponent(id)}/publish`, method: "post", data: {} },
    () => mock.completeExtractionApi(id, role)
  )
}

export function askQuestion(question: string, role: RoleCode) {
  return call<QaResult>(
    { url: "knowledge/qa/ask", method: "post", data: { question } },
    () => mock.askQuestionApi(question, role)
  )
}

export function runQaAction(input: QaActionInput) {
  const { role, ...data } = input
  return call<{ evaluationCount: number }>({ url: "knowledge/qa/actions", method: "post", data }, () => mock.runQaActionApi(input))
}

/** 接口对接时从待办行数据构造灰色标签；mock 已带 tags 则原样保留。后端待办接口当前未返回这些字段，补齐后即可自动展示。 */
function withTodoTags(response: ApiResponseData<Page<TodoItem>>): ApiResponseData<Page<TodoItem>> {
  if (!Array.isArray(response?.data?.items)) return response
  const items = response.data.items.map((item) => {
    if (item.tags?.length) return item
    const raw = item as TodoItem & Record<string, unknown>
    const pick = (key: string) => {
      const value = raw[key]
      return typeof value === "string" || typeof value === "number" ? String(value) : ""
    }
    const isSharing = item.category === "sharing" || item.category === "共享申请"
    const tags = isSharing
      ? [
          { k: "来源", v: pick("origin_label") || pick("source") || pick("library_label") },
          { k: "申请范围", v: pick("share_scope") || pick("scope") },
          { k: "质量", v: pick("recognition_level_label") || pick("quality") },
          { k: "被引用", v: pick("citation_count") ? `${pick("citation_count")} 次` : "" }
        ]
      : [
          { k: "出处", v: pick("source_name") || pick("source") },
          { k: "适用范围", v: pick("scope") },
          { k: "分析维度", v: pick("dimension") },
          { k: "行业", v: pick("industry") },
          { k: "贡献人", v: pick("author") },
          { k: "入库时间", v: pick("published_at") ? displayStorageTime(pick("published_at")) : "" }
        ]
    return { ...item, tags: tags.filter(tag => tag.v) }
  })
  return { ...response, data: { ...response.data, items } }
}

export function getTodos(role: RoleCode, page = 1, pageSize = 10) {
  if (clientMode) {
    return backendApi.getTodoPage({ page, page_size: pageSize, state: "pending" }).then((response) => {
      const todoActionMap: Record<string, string> = { revise: "revise-return", discard: "discard-city", approve_publish: "approve-province", expert: "request-expert", rejected: "reject-draft", confirm: "confirm-city", submit_province: "submit-province", approved: "approve-province", approve: "approve-province" }
      const items: TodoItem[] = response.items.map((item, index) => {
        const rawActions = item.available_actions || []
        const actionMapForTodo = item.category === "sharing" || item.category === "共享申请"
          ? { approve: "approve-sharing", approved: "approve-sharing", reject: "reject-sharing", rejected: "reject-sharing" }
          : item.category === "candidate" ? todoActionMap : {}
        function mapAction(action: string) {
          if (item.category === "candidate" && ["approved", "approve"].includes(action)) {
            if (item.stage === "city") return "submit-province"
            if (item.stage === "expert") return "certify"
          }
          return actionMapForTodo[action] || action
        }
        return {
          id: item.id || `${item.source_id}-${item.candidate_id || index}`,
          title: item.title,
          category: item.category,
          categoryLabel: response.filters?.tasks?.find(task => task.code === item.category)?.label,
          sourceId: item.source_id,
          candidateId: item.candidate_id,
          version: item.version,
          updated: item.sharing?.updated ?? item.updated,
          shareProvinces: item.share_provinces,
          actionLabels: Object.fromEntries(Object.entries(item.action_labels || {}).map(([action, label]) => [mapAction(action), label])),
          rawActions,
          reviewDecision: rawActions.includes("approve_publish") ? "approve_publish" : undefined,
          actions: rawActions.map(mapAction) as TodoItem["actions"],
          status: item.task_label || item.category,
          owner: String(item.owner_name || item.owner || item.author || "—"),
          content: item.content,
          note: item.note,
          checks: Array.isArray(item.check_results) ? item.check_results.map(check => String((check as Record<string, unknown>).label || "")) : undefined
        }
      })
      return { code: 0, data: { items, filters: response.filters, total: response.total, page: response.page, pageSize: response.page_size, hasMore: response.has_more }, message: "操作成功" }
    })
  }
  return call<Page<TodoItem>>(
    { url: "pages/todos", method: "get", params: { page, page_size: pageSize } },
    async () => localPage((await mock.getTodosApi(role)).data, page, pageSize)
  ).then(withTodoTags)
}

export function getAvailableExperts(params?: { keyword?: string, page?: number }) {
  if (clientMode) return backendApi.getExperts(params).then(data => ({ code: 0, data, message: "操作成功" }))
  return request<ApiResponseData<{ items: { id: string, name: string, org: string, region?: string, specialty?: string, certification_count_365d?: number, hit_rate?: number | null }[], total: number, page: number, page_size: number, has_more: boolean }>>({
    url: "experts",
    method: "get",
    params
  })
}

export function handleExpertMention(input: { role: RoleCode, reply?: string, transfer?: string[] }) {
  if (clientMode) return Promise.reject(new Error("最新接口未提供协作任务处理接口"))
  return call<{ reply?: string, transfer?: string[] }>(
    { url: "knowledge/todos/expert-mention", method: "post", data: input },
    () => mock.handleExpertMentionApi(input)
  )
}

export function resolveTag(input: { role: RoleCode, name: string, action: "confirm" | "merge", target?: string }) {
  if (clientMode) return Promise.reject(new Error("最新接口未提供分类标签待办处理接口"))
  return call<string>(
    { url: `knowledge/taxonomy/tags/${encodeURIComponent(input.name)}/decision`, method: "post", data: input },
    () => mock.resolveTagApi(input)
  )
}

export function completeSupplement(input: { id: string, role: RoleCode, content: string }) {
  if (clientMode) return Promise.reject(new Error("最新接口未提供补充回答接口"))
  return call<string>(
    { url: `knowledge/qa/supplements/${encodeURIComponent(input.id)}/complete`, method: "post", data: { content: input.content } },
    () => mock.completeSupplementApi(input)
  )
}

export function confirmSupplement(input: { id: string, role: RoleCode, content: string }) {
  if (clientMode) return Promise.reject(new Error("最新接口未提供补充回答确认接口"))
  return call<string>(
    { url: `knowledge/qa/supplements/${encodeURIComponent(input.id)}/confirm`, method: "post", data: { content: input.content } },
    () => mock.confirmSupplementApi(input)
  )
}

export function handleAccess(input: { role: RoleCode, key: string, granted: boolean, reason?: string }) {
  if (clientMode) return Promise.reject(new Error("最新接口未提供知识访问授权接口"))
  const { role, ...data } = input
  return call<string>({ url: `knowledge/access-requests/${encodeURIComponent(input.key)}/decision`, method: "post", data }, () => mock.handleAccessApi(input))
}

export function getOperations(role: RoleCode) {
  return call<Pick<OperationsData, "kpis" | "taxonomy" | "home">>(
    { url: "pages/operations", method: "get" },
    async () => {
      const { data: { kpis, taxonomy, home }, ...response } = await mock.getOperationsApi(role)
      return { ...response, data: { kpis, taxonomy, home } }
    }
  )
}

export function getOperationExperts() {
  if (clientMode) {
    return backendApi.getOperationsPage().then(response => ({ code: 0, data: {
      total: response.total,
      items: response.items.map(item => ({
        id: String(item.id || ""),
        name: String(item.name || ""),
        org: String(item.org || ""),
        role: String(item.role || ""),
        until: "",
        status: String(item.status || item.role_label || ""),
        version: item.version
      } as PermissionUser & { version?: string })),
      organizations: response.organizations || [],
      roles: (response.roles || []).map(role => typeof role === "string" ? { code: role, label: role } : role)
    }, message: "操作成功" }))
  }
  return call<{ total: number, items: PermissionUser[], organizations: string[], roles: { code: string, label: string }[] }>(
    { url: "pages/operations", method: "get" },
    async () => ({ code: 0, data: { total: 0, items: [], organizations: [], roles: [] }, message: "操作成功" })
  )
}

export function saveOperationExperts(items: Array<Partial<PermissionUser> & { id?: string, version?: string, change_reason?: string, enabled?: boolean }>) {
  if (clientMode) {
    return backendApi.saveOperations(items.map(item => ({ id: item.id, version: item.version, name: item.name, org: item.org, role: item.role, remark: (item as { remark?: string }).remark, change_reason: item.change_reason, enabled: item.enabled }))).then(data => ({ code: 0, data, message: "操作成功" }))
  }
  return call<{ ids: string[], success_count: number, failure_count: number }>(
    { url: "operations/save", method: "post", data: { items } },
    async () => ({ code: 0, data: { ids: [], success_count: items.length, failure_count: 0 }, message: "操作成功" })
  )
}

export function previewOperationExperts(file: File) {
  if (clientMode) return backendApi.previewOperations(file).then(data => ({ code: 0, data, message: "操作成功" }))
  return call<{ total: number, valid_count: number, failure_count: number, items: PermissionUser[], errors: unknown[] }>(
    { url: "operations/preview", method: "post", headers: { "Content-Type": "application/octet-stream" }, data: file },
    async () => ({ code: 0, data: { total: 0, valid_count: 0, failure_count: 0, items: [], errors: [] }, message: "操作成功" })
  )
}

export function downloadOperationTemplate() {
  if (clientMode) return backendApi.downloadOperationsTemplate()
  return request<Blob>({ url: "operations/template", method: "get", responseType: "blob" })
}

type OperationList = "rank" | "tasks" | "extensions" | "taxonomyVersions" | "typeRequests" | "reminders" | "rules"
export function getOperationList<K extends OperationList>(list: K, role: RoleCode, page = 1, filters?: { status?: string, exclude?: string }) {
  type Item = NonNullable<OperationsData[K]>[number]
  return call<Page<Item>>(
    { url: `knowledge/operations/${list}/list-page`, method: "post", data: { page, pageSize: 10, ...filters } },
    async () => {
      const data = (await mock.getOperationsApi(role)).data
      const ownLib = { fj: "福建", qz: "福建", md: "蒙东", cf: "蒙东", hq: "通用库", ex: "" }[role]
      const items = list === "extensions"
        ? data.extensions.filter(item => (role === "hq" || role === "ex" || item.prov === ownLib)
          && (!filters?.status || item.st === filters.status)
          && (!filters?.exclude || item.t !== filters.exclude))
        : data[list] || []
      return localPage(items as Item[], page)
    }
  )
}

export function runOperationTask(id: string, role: RoleCode) {
  return call<string>(
    { url: `knowledge/operations/tasks/${encodeURIComponent(id)}/run`, method: "post" },
    () => mock.runOperationTaskApi(id, role)
  )
}

export function getPermissions() {
  return call<PermissionData>(
    { url: "knowledge/permissions", method: "get" },
    () => mock.getPermissionsApi()
  )
}

export function togglePermission(role: RoleCode, roleId: string, group: "funcs" | "libs" | "orgs" | "flows", label: string) {
  return call<PermissionData>(
    { url: "knowledge/permissions/toggle", method: "post", data: { roleId, group, label } },
    () => mock.togglePermissionApi(role, roleId, group, label)
  )
}

export function savePermissionUser(role: RoleCode, user: PermissionUser & { reason?: string }) {
  return call<PermissionData>(
    { url: "knowledge/permissions/users/save", method: "post", data: user },
    () => mock.savePermissionUserApi(role, user)
  )
}

export function revokePermissionUser(role: RoleCode, id: string) {
  return call<PermissionData>(
    { url: "knowledge/permissions/users/revoke", method: "post", data: { id } },
    () => mock.revokePermissionUserApi(role, id)
  )
}

export function getFactors(page = 1) {
  return call<Page<Factor>>(
    { url: "knowledge/factors/list-page", method: "post", data: { page, pageSize: 10 } },
    async () => localPage((await mock.getFactorsApi()).data, page)
  )
}
