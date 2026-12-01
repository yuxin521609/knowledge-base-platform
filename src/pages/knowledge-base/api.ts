import type { AxiosRequestConfig } from "axios"
import type { CreateUnitInput, DocumentFilters, DocumentView, Factor, KnowledgeDocument, KnowledgeType, LibrarySummary, OperationsData, QaActionInput, QaResult, RoleCode, SampleFile, TaxonomyActionInput, TodoItem, UnitActionInput, UnitFilters, UnitView, UploadDocumentInput } from "./types"
import { request } from "@/http/axios"
import * as mock from "./mock"

/** 切换 VITE_KB_MOCK=false 并配置 VITE_BASE_URL 后，页面即可改用同名后端接口。 */
const useMock = import.meta.env.VITE_KB_MOCK !== "false"

function call<T>(config: AxiosRequestConfig, local: () => Promise<ApiResponseData<T>>) {
  return useMock ? local() : request<ApiResponseData<T>>(config)
}

export const getOverview = (role: RoleCode) => call<{ libraries: LibrarySummary[], unitCount: number, documentCount: number, todoCount: number, scope: string }>(
  { url: "knowledge/overview", method: "get" }, () => mock.getOverviewApi(role)
)

export const getSampleQuestions = () => call<string[]>(
  { url: "knowledge/questions/samples", method: "get" }, mock.getQuestionsApi
)

export const getSampleFiles = () => call<SampleFile[]>(
  { url: "knowledge/documents/sample-files", method: "get" }, mock.getSampleFilesApi
)

export const getTaxonomy = () => call<Record<string, string[]>>(
  { url: "knowledge/taxonomy", method: "get" }, mock.getTaxonomyApi
)

export const getDocumentTypeTemplates = () => call<Record<string, KnowledgeType[]>>(
  { url: "knowledge/taxonomy/document-templates", method: "get" }, mock.getDocumentTypeTemplatesApi
)

export const manageTaxonomy = (input: TaxonomyActionInput) => call<Record<string, string[]>>(
  { url: "knowledge/taxonomy/actions", method: "post", data: input }, () => mock.manageTaxonomyApi(input)
)

export const getKnowledgeUnits = (filters: UnitFilters) => {
  const { role, ...params } = filters
  return call<UnitView[]>({ url: "knowledge/units", method: "get", params }, () => mock.getKnowledgeUnitsApi(filters))
}

export const getKnowledgeUnit = (id: string, role: RoleCode) => call<UnitView>(
  { url: `knowledge/units/${encodeURIComponent(id)}`, method: "get" }, () => mock.getKnowledgeUnitApi(id, role)
)

export const createKnowledgeUnit = (input: CreateUnitInput) => {
  const { role, ...data } = input
  return call<UnitView>({ url: "knowledge/units", method: "post", data }, () => mock.createKnowledgeUnitApi(input))
}

export const runKnowledgeAction = (input: UnitActionInput) => {
  const { role, id, ...data } = input
  return call<UnitView>({ url: `knowledge/units/${encodeURIComponent(id)}/actions`, method: "post", data }, () => mock.runKnowledgeActionApi(input))
}

export const getDocuments = (filters: DocumentFilters) => {
  const { role, ...params } = filters
  return call<DocumentView[]>({ url: "knowledge/documents", method: "get", params }, () => mock.getDocumentsApi(filters))
}

export const getDocument = (id: string, role: RoleCode) => call<KnowledgeDocument>(
  { url: `knowledge/documents/${encodeURIComponent(id)}`, method: "get" }, () => mock.getDocumentApi(id, role)
)

export const requestDocumentAccess = (id: string, role: RoleCode) => call<string>(
  { url: `knowledge/documents/${encodeURIComponent(id)}/access-requests`, method: "post" }, () => mock.requestDocumentAccessApi(id, role)
)

export function uploadDocument(input: UploadDocumentInput, file?: File) {
  if (useMock) return mock.uploadDocumentApi(input)
  const form = new FormData()
  if (file) form.append("file", file)
  form.append("name", input.name)
  form.append("type", input.type)
  form.append("scene", input.scene)
  input.tags.forEach(tag => form.append("tags", tag))
  return request<ApiResponseData<KnowledgeDocument>>({ url: "knowledge/documents", method: "post", data: form, headers: { "Content-Type": "multipart/form-data" } })
}

export const syncPublishedDocuments = (role: RoleCode) => call<number>(
  { url: "knowledge/documents/sync-published", method: "post" }, () => mock.syncPublishedDocumentsApi(role)
)

export const startExtraction = (id: string, role: RoleCode, selectedTypes?: KnowledgeType[]) => call<KnowledgeDocument>(
  { url: `knowledge/documents/${encodeURIComponent(id)}/extractions`, method: "post", data: { selectedTypes } },
  () => mock.startExtractionApi(id, role, selectedTypes)
)

export const reviewCandidate = (input: { documentId: string, candidateId: string, role: RoleCode, action: "confirm" | "discard" | "undo", content?: string, reason?: string }) => {
  const { role, documentId, candidateId, ...data } = input
  return call<KnowledgeDocument>({ url: `knowledge/documents/${encodeURIComponent(documentId)}/candidates/${encodeURIComponent(candidateId)}`, method: "patch", data }, () => mock.reviewCandidateApi(input))
}

export const completeExtraction = (id: string, role: RoleCode) => call<number>(
  { url: `knowledge/documents/${encodeURIComponent(id)}/complete`, method: "post" }, () => mock.completeExtractionApi(id, role)
)

export const askQuestion = (question: string, role: RoleCode) => call<QaResult>(
  { url: "knowledge/qa/ask", method: "post", data: { question } }, () => mock.askQuestionApi(question, role)
)

export const runQaAction = (input: QaActionInput) => {
  const { role, ...data } = input
  return call<{ evaluationCount: number }>({ url: "knowledge/qa/actions", method: "post", data }, () => mock.runQaActionApi(input))
}

export const getTodos = (role: RoleCode) => call<TodoItem[]>(
  { url: "knowledge/todos", method: "get" }, () => mock.getTodosApi(role)
)

export const handleExpertMention = (input: { role: RoleCode, reply?: string, transfer?: string[] }) => call<{ reply?: string, transfer?: string[] }>(
  { url: "knowledge/todos/expert-mention", method: "post", data: input }, () => mock.handleExpertMentionApi(input)
)

export const resolveTag = (input: { role: RoleCode, name: string, action: "confirm" | "merge", target?: string }) => call<string>(
  { url: `knowledge/taxonomy/tags/${encodeURIComponent(input.name)}/decision`, method: "post", data: input },
  () => mock.resolveTagApi(input)
)

export const completeSupplement = (input: { id: string, role: RoleCode, content: string }) => call<string>(
  { url: `knowledge/qa/supplements/${encodeURIComponent(input.id)}/complete`, method: "post", data: { content: input.content } },
  () => mock.completeSupplementApi(input)
)

export const confirmSupplement = (input: { id: string, role: RoleCode, content: string }) => call<string>(
  { url: `knowledge/qa/supplements/${encodeURIComponent(input.id)}/confirm`, method: "post", data: { content: input.content } },
  () => mock.confirmSupplementApi(input)
)

export const handleAccess = (input: { role: RoleCode, key: string, granted: boolean, reason?: string }) => {
  const { role, ...data } = input
  return call<string>({ url: `knowledge/access-requests/${encodeURIComponent(input.key)}/decision`, method: "post", data }, () => mock.handleAccessApi(input))
}

export const getOperations = (role: RoleCode) => call<OperationsData>(
  { url: "knowledge/operations", method: "get" }, () => mock.getOperationsApi(role)
)

export const runOperationTask = (id: string, role: RoleCode) => call<string>(
  { url: `knowledge/operations/tasks/${encodeURIComponent(id)}/run`, method: "post" }, () => mock.runOperationTaskApi(id, role)
)

export const getFactors = () => call<Factor[]>(
  { url: "knowledge/factors", method: "get" }, mock.getFactorsApi
)
