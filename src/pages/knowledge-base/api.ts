import type { AxiosRequestConfig } from "axios"
import type { CreateUnitInput, DocumentFilters, DocumentStatistics, DocumentView, Factor, KnowledgeDocument, KnowledgeType, LibrarySummary, OperationsData, Page, PermissionData, PermissionUser, QaActionInput, QaResult, RoleCode, SampleFile, TaxonomyActionInput, TodoItem, UnitActionInput, UnitFilterOptions, UnitFilters, UnitPage, UnitTypeCode, UnitView, UploadDocumentInput } from "./types"
import { request } from "@/http/axios"
import * as clientAdapter from "./client/adapter"
import { originalPath } from "./client/api"
import { downloadBlob } from "./client/http"
import { unitFilterOptions } from "./constants"
import * as mock from "./mock"

export const clientMode = clientAdapter.clientMode

/** 独立开发模式走本地后端；演示与子应用模式仍可使用本地 Mock。 */
const useMock = false
export const mockDocuments = false

/** Mock 与后端使用相同的业务响应结构。 */
function call<T>(config: AxiosRequestConfig, _local: () => Promise<ApiResponseData<T>>) {
  return request<ApiResponseData<T>>(config)
}

/** 演示数据沿用真实接口的分页结构，切换环境后页面逻辑保持一致。 */
function localPage<T>(items: T[], page = 1, pageSize = 10): ApiResponseData<Page<T>> {
  const offset = (page - 1) * pageSize
  return { code: 0, data: { items: items.slice(offset, offset + pageSize), total: items.length, page, pageSize, hasMore: offset + pageSize < items.length }, message: "操作成功" }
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
  return call<Record<string, string[]>>(
    { url: "knowledge/taxonomy/actions", method: "post", data: input },
    () => mock.manageTaxonomyApi(input)
  )
}

// 知识单元查询和操作。
let filterOptionsRequest: Promise<ApiResponseData<UnitFilterOptions>> | undefined
export function getUnitFilterOptions() {
  if (!filterOptionsRequest) {
    filterOptionsRequest = call<UnitFilterOptions>(
      { url: "knowledge/units/filter-options", method: "get" },
      async () => ({ code: 0, data: unitFilterOptions, message: "操作成功" })
    ).then((response) => {
      const options = response.data
      if (!options?.unitType?.length || !options.libraryScope?.length || !options.qualityLevel?.length || !options.unitSource?.length || !options.unitStage?.length)
        throw new Error("知识枚举未配置完整")
      return response
    }).catch((error) => {
      filterOptionsRequest = undefined
      throw error
    })
  }
  return filterOptionsRequest
}

export async function getKnowledgeUnits(filters: UnitFilters): Promise<ApiResponseData<UnitPage>> {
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
  return call<UnitView>(
    { url: `knowledge/units/${encodeURIComponent(id)}/detail`, method: "post" },
    () => mock.getKnowledgeUnitApi(id, role)
  )
}

export async function createKnowledgeUnit(input: Omit<CreateUnitInput, "type"> & { type: UnitTypeCode }) {
  const type = unitFilterOptions.unitType.find(option => option.code === input.type)?.storedValue as KnowledgeType | undefined
  if (!type) throw new Error("知识类型枚举值不存在")
  return request<ApiResponseData<{ id: string, type?: string, review_level: string, recognition_level: string, next_view?: string, candidate?: unknown }>>({
    url: "manual-entries",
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
  const { role, id, ...data } = input
  return call<UnitView>({ url: `knowledge/units/${encodeURIComponent(id)}/actions`, method: "post", data }, () => mock.runKnowledgeActionApi(input))
}

export function getDocuments(filters: DocumentFilters) {
  return call<Page<DocumentView>>({ url: "pages/documents", method: "get", params: { page: filters.page || 1, page_size: filters.pageSize || 10, keyword: filters.keyword, scope: filters.lib === "pub" ? "common" : filters.lib === "mine" ? "local" : undefined, source: filters.source, status: filters.status } }, async () => localPage((await mock.getDocumentsApi(filters)).data, filters.page, filters.pageSize))
}

export function getDocumentStatistics(role: RoleCode) {
  if (clientMode) return Promise.resolve(clientAdapter.result({ documents: 0, extracted: 0, citations: 0, byType: [] } as DocumentStatistics))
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
  return call<string>(
    { url: `knowledge/documents/${encodeURIComponent(id)}/access-requests`, method: "post" },
    () => mock.requestDocumentAccessApi(id, role)
  )
}

/** 省级文档拥有方处理跨省查看申请；sourceId 为“申请角色:文档 ID”。 */
export function decideDocumentAccess(sourceId: string, granted: boolean, reason?: string) {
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
          { k: "入库时间", v: pick("published_at") }
        ]
    return { ...item, tags: tags.filter(tag => tag.v) }
  })
  return { ...response, data: { ...response.data, items } }
}

export function getTodos(role: RoleCode, page = 1, pageSize = 10) {
  return call<Page<TodoItem>>(
    { url: "pages/todos", method: "get", params: { page, page_size: pageSize } },
    async () => localPage((await mock.getTodosApi(role)).data, page, pageSize)
  ).then(withTodoTags)
}

export function getAvailableExperts(params?: { keyword?: string, page?: number }) {
  return request<ApiResponseData<{ items: { id: string, name: string, org: string, region?: string, specialty?: string, certification_count_365d?: number, hit_rate?: number | null }[], total: number, page: number, page_size: number, has_more: boolean }>>({
    url: "experts",
    method: "get",
    params
  })
}

export function handleExpertMention(input: { role: RoleCode, reply?: string, transfer?: string[] }) {
  return call<{ reply?: string, transfer?: string[] }>(
    { url: "knowledge/todos/expert-mention", method: "post", data: input },
    () => mock.handleExpertMentionApi(input)
  )
}

export function resolveTag(input: { role: RoleCode, name: string, action: "confirm" | "merge", target?: string }) {
  return call<string>(
    { url: `knowledge/taxonomy/tags/${encodeURIComponent(input.name)}/decision`, method: "post", data: input },
    () => mock.resolveTagApi(input)
  )
}

export function completeSupplement(input: { id: string, role: RoleCode, content: string }) {
  return call<string>(
    { url: `knowledge/qa/supplements/${encodeURIComponent(input.id)}/complete`, method: "post", data: { content: input.content } },
    () => mock.completeSupplementApi(input)
  )
}

export function confirmSupplement(input: { id: string, role: RoleCode, content: string }) {
  return call<string>(
    { url: `knowledge/qa/supplements/${encodeURIComponent(input.id)}/confirm`, method: "post", data: { content: input.content } },
    () => mock.confirmSupplementApi(input)
  )
}

export function handleAccess(input: { role: RoleCode, key: string, granted: boolean, reason?: string }) {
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
  return call<{ total: number, items: PermissionUser[], organizations: string[], roles: string[] }>(
    { url: "pages/operations", method: "get" },
    async () => ({ code: 0, data: { total: 0, items: [], organizations: [], roles: [] }, message: "操作成功" })
  )
}

export function saveOperationExperts(items: Array<Partial<PermissionUser> & { id?: string, version?: string, change_reason?: string, enabled?: boolean }>) {
  return call<{ ids: string[], success_count: number, failure_count: number }>(
    { url: "operations/save", method: "post", data: { items } },
    async () => ({ code: 0, data: { ids: [], success_count: items.length, failure_count: 0 }, message: "操作成功" })
  )
}

export function previewOperationExperts(file: File) {
  return call<{ total: number, valid_count: number, failure_count: number, items: PermissionUser[], errors: unknown[] }>(
    { url: "operations/preview", method: "post", headers: { "Content-Type": "application/octet-stream" }, data: file },
    async () => ({ code: 0, data: { total: 0, valid_count: 0, failure_count: 0, items: [], errors: [] }, message: "操作成功" })
  )
}

export function downloadOperationTemplate() {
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
