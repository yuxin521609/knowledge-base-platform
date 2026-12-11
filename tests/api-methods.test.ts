import { expect, it, vi } from "vitest"
import { request } from "@/http/axios"
import { qualityLabel, stageLabel, unitFilterOptions } from "@/pages/knowledge-base/constants"

vi.mock("@/http/axios", () => ({ request: vi.fn().mockResolvedValue({ data: {} }) }))

it("有参数的知识库请求使用 POST，筛选和分页放在请求体", async () => {
  vi.stubEnv("VITE_KB_MOCK", "false")
  vi.resetModules()
  try {
    const api = await import("@/pages/knowledge-base/api")
    const send = vi.mocked(request)
    send.mockClear()
    send.mockResolvedValue({ data: unitFilterOptions } as never)
    await api.getLibraries("fj", 2)
    await api.getSampleQuestions(2)
    await api.getSampleFiles(2)
    await api.getKnowledgeUnits({ role: "fj", keyword: "测试02", page: 2 })
    await api.getKnowledgeUnit("N1", "fj")
    await api.getDocuments({ role: "fj", keyword: "测试02", page: 2 })
    await api.getDocument("D1", "fj")
    await api.downloadDocument("D1")
    await api.reviewCandidate({ documentId: "D1", candidateId: "C1", role: "fj", action: "confirm" })
    await api.getTodos("fj", 2)
    await api.getOperationList("extensions", "fj", 2, { status: "待处理" })
    await api.getFactors(2)
    await api.getUnitFilterOptions()
    await api.createKnowledgeUnit({ role: "fj", type: "case", title: "测试", content: "内容", src: "人工录入", scope: "福建" })
    await api.uploadDocument({ role: "fj", name: "test.pdf", size: "1 MB", type: "报告", tags: [], scene: "福建" })

    const configs = send.mock.calls.map(([config]) => config)
    expect(configs).toHaveLength(15)
    expect(configs.filter(config => config.method === "post")).toHaveLength(14)
    expect(configs.filter(config => config.method === "post").every(config => !config.params)).toBe(true)
    expect(configs.find(config => config.url === "knowledge/units/filter-options")?.method).toBe("get")
    expect(configs.find(config => config.url === "knowledge/questions/samples/list-page")?.data).toMatchObject({ page: 2, pageSize: 20 })
    expect(configs.find(config => config.url === "knowledge/units/list-page")?.data).toMatchObject({ keyword: "测试02", page: 2 })
    expect(configs.find(config => config.url === "knowledge/documents/list-page")?.data).toMatchObject({ keyword: "测试02", page: 2 })
    expect(configs.find(config => config.url === "knowledge/operations/extensions/list-page")?.data).toMatchObject({ page: 2, status: "待处理" })
    expect(configs.some(config => config.url === "knowledge/units/N1/detail")).toBe(true)
    expect(configs.some(config => config.url === "knowledge/documents/D1/detail")).toBe(true)
    expect(configs.some(config => config.url === "knowledge/units/add")).toBe(true)
    expect(configs.find(config => config.url === "knowledge/units/add")?.data.type).toBe("case")
    expect(configs.some(config => config.url === "knowledge/documents/upload")).toBe(true)
    expect(configs.some(config => config.url === "knowledge/documents/D1/file/download")).toBe(true)

    await api.getOverview("fj")
    await api.getTaxonomy()
    await api.getDocumentTypeTemplates()
    await api.getOperations("fj")
    expect(send.mock.calls.slice(15).map(([config]) => config.method)).toEqual(["get", "get", "get", "get"])
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
  }
})

it("mock 列表也按知识类型和来源枚举值筛选", async () => {
  vi.stubEnv("VITE_KB_MOCK", "true")
  vi.resetModules()
  try {
    const api = await import("@/pages/knowledge-base/api")
    const page = (await api.getKnowledgeUnits({ role: "fj", type: "fact", source: "extracted" })).data
    expect(page.total).toBeGreaterThan(0)
    expect(page.items.every(item => item.type === "事实结论" && item.how === "文档抽取")).toBe(true)
    const created = (await api.createKnowledgeUnit({ role: "fj", type: "case", title: "枚举测试", content: "测试内容", src: "人工录入", scope: "福建" })).data
    expect(created.type).toBe("研判案例")
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
  }
})

it("待办中的知识阶段代码显示字典中文，其他业务状态保持原文", () => {
  expect(stageLabel("s", unitFilterOptions.unitStage)).toBe("总部审核中")
  expect(stageLabel("c1", unitFilterOptions.unitStage)).toBe("省级审核中")
  expect(stageLabel("s", [{ code: "s", label: "数据库配置的名称", storedValue: "s" }])).toBe("数据库配置的名称")
  expect(qualityLabel(2, [{ code: "2", label: "数据库质量名称", storedValue: "2" }])).toBe("数据库质量名称")
  expect(stageLabel("待审核", unitFilterOptions.unitStage)).toBe("待审核")
})
