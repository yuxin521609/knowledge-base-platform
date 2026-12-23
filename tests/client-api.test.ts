import type { AxiosAdapter } from "axios"
import axios, { AxiosError } from "axios"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const documentId = "a".repeat(64)
const pairId = "b".repeat(32)
const cardId = `card_${"c".repeat(64)}`
let adapter: ReturnType<typeof vi.fn<AxiosAdapter>>
let previousAdapter: typeof axios.defaults.adapter
beforeEach(() => {
  vi.resetModules()
  vi.stubEnv("VITE_CLIENT_DEBUG_TOKEN", "")
  vi.stubEnv("VITE_CLIENT_DEBUG_WORKFLOW_TOKEN", "")
  sessionStorage.clear()
  previousAdapter = axios.defaults.adapter
  adapter = vi.fn(async config => ({ data: { request_id: "req-1", data: { id: documentId, state: "review", items: [] } }, status: 200, statusText: "OK", headers: {}, config }))
  axios.defaults.adapter = adapter
  localStorage.setItem("knowledge-base-backend-session", JSON.stringify({ token: "old-node-secret", user: { role: "hq" } }))
})
afterEach(() => {
  axios.defaults.adapter = previousAdapter
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})
describe("后端接口契约", () => {
  it.each(["debug-token", "Bearer debug-token"])("开发联调Token统一携带Bearer前缀：%s", async (token) => {
    vi.stubEnv("DEV", true)
    vi.stubEnv("VITE_CLIENT_DEBUG_TOKEN", token)
    const api = await import("@/pages/knowledge-base/client/api")
    await api.getLibrary()
    await api.upload(new File(["原件"], "联调.docx"), "常规报告")
    const { downloadBlob } = await import("@/pages/knowledge-base/client/http")
    adapter.mockImplementationOnce(async config => ({ data: new Blob(["原件"]), status: 200, statusText: "OK", headers: { "content-disposition": "attachment; filename=test.docx" }, config }))
    await downloadBlob(`/documents/${documentId}/original`)
    expect(adapter.mock.calls.every(([config]) => config.headers.get("Authorization") === "Bearer debug-token")).toBe(true)
    expect(adapter.mock.calls.every(([config]) => !config.headers.has("X-Knowledge-Role"))).toBe(true)
  })
  it("生产模式不发送开发联调Token", async () => {
    vi.stubEnv("DEV", false)
    vi.stubEnv("VITE_CLIENT_DEBUG_TOKEN", "debug-token")
    vi.stubEnv("VITE_CLIENT_DEBUG_WORKFLOW_TOKEN", "debug-workflow-token")
    const { getLibrary } = await import("@/pages/knowledge-base/client/api")
    await getLibrary()
    expect(adapter.mock.calls[0][0].headers.has("Authorization")).toBe(false)
  })
  it("双Token按接口文档区分工作流和普通业务，每次只发送一个Bearer凭据", async () => {
    vi.stubEnv("DEV", true)
    vi.stubEnv("VITE_CLIENT_DEBUG_TOKEN", "api-test-token")
    vi.stubEnv("VITE_CLIENT_DEBUG_WORKFLOW_TOKEN", "Bearer workflow-test-token")
    const api = await import("@/pages/knowledge-base/client/api")
    await api.getHealth()
    await api.ask({ question: "问题" })
    await api.search({ question: "问题" })
    await api.submitFeedback({ question: "问题", type: "回答有误" })
    await api.getQaPair(pairId)
    await api.getLibrary()
    await api.getCategories()
    await api.getTaxonomy()
    await api.getDocuments()
    await api.upload(new File(["原文"], "联调.docx"), "常规报告")
    await api.manualEntry({ type: "事实知识", title: "标题", subject: "主体", relation: "指标", object: "数值", content: "原文" })
    await api.publishDocument(documentId)
    await api.getSharing()
    const { downloadBlob } = await import("@/pages/knowledge-base/client/http")
    adapter.mockImplementationOnce(async config => ({ data: new Blob(["原件"]), status: 200, statusText: "OK", headers: { "content-disposition": "attachment; filename=test.docx" }, config }))
    await downloadBlob(`/documents/${documentId}/original`)
    expect(adapter.mock.calls.slice(0, 5).every(([config]) => config.headers.get("Authorization") === "Bearer api-test-token")).toBe(true)
    expect(adapter.mock.calls.slice(5).every(([config]) => config.headers.get("Authorization") === "Bearer workflow-test-token")).toBe(true)
    expect(adapter.mock.calls.every(([config]) => !config.headers.has("X-Knowledge-Role"))).toBe(true)
  })
  it("后端接口模式即使误设Mock开关，也不启用本地演示文档", async () => {
    vi.stubEnv("VITE_CLIENT_KNOWLEDGE_BASE", "/api/v1/knowledge")
    vi.stubEnv("VITE_KB_MOCK", "true")
    const { mockDocuments, getDocuments } = await import("@/pages/knowledge-base/api")
    expect(mockDocuments).toBe(false)
    await getDocuments({ role: "fj", lib: "all" })
    expect(adapter).toHaveBeenCalledOnce()
    expect(adapter.mock.calls[0][0].url).toBe("/documents")
    expect(adapter.mock.calls[0][0].method).toBe("get")
  })
  it("接入字典与标签维护的路径和请求方法与接口文档一致", async () => {
    const api = await import("@/pages/knowledge-base/client/api")
    await api.getHealth()
    await api.getLibrary()
    await api.getCategories()
    await api.getTaxonomy()
    await api.updateTaxonomy({ action: "extend", name: "测试标签", group: "场景" })
    expect(adapter.mock.calls.map(([config]) => [config.method, config.url])).toEqual([["get", "/health"], ["get", "/library"], ["get", "/categories"], ["get", "/taxonomy"], ["post", "/taxonomy"]])
    expect(JSON.parse(adapter.mock.calls[4][0].data)).toEqual({ action: "extend", name: "测试标签", group: "场景" })
  })
  it("文档缺少可选来源和发布统计时保留未知，不冒充上传来源和零发布", async () => {
    const { documentView } = await import("@/pages/knowledge-base/client/adapter")
    const raw = { id: documentId, filename: "文档.docx", state: "review", kind: "常规报告", scene: "场景", count: 10, workflow: { role: "province", library: "山东", author: "甲" } }
    const document = documentView(raw)
    expect(document.source).toBe("未提供")
    expect(document.extractedCount).toBeNull()
    expect(document.tags).toEqual([])
    expect(documentView({ ...raw, review_counts: { published: 0, approved: 0, pending: 10, rejected: 0 } }).extractedCount).toBe(0)
  })
  it("普通错误反馈不要求作者和补充人，也不携带未允许的cards字段", async () => {
    const { qaAction } = await import("@/pages/knowledge-base/client/adapter")
    await qaAction({ role: "fj", action: "bad", question: "问题", referenceIds: [cardId] })
    expect(adapter).toHaveBeenCalledOnce()
    expect(adapter.mock.calls[0][0].url).toBe("/feedback")
    expect(JSON.parse(adapter.mock.calls[0][0].data)).toEqual({ question: "问题", type: "回答有误" })
  })
  it("只允许对本省原创卡片显示共享申请，保留本省与适用地区的区别", async () => {
    sessionStorage.setItem("user_info", JSON.stringify({ role: "province", provinceName: "山东", userName: "甲" }))
    const { factView } = await import("@/pages/knowledge-base/client/adapter")
    const fact = { id: cardId, subject: "主体", relation: "指标", object: "数值", kind: "observation", region: "江苏", library: "山东", citations: [] }
    expect(factView(fact).actions).toContain("request-share")
    expect(factView({ ...fact, library: "江苏" }).actions).not.toContain("request-share")
    expect(factView({ ...fact, shared_from: "江苏" }).actions).not.toContain("request-share")
  })
  it("原件下载要求附件响应，不把网关返回的登录HTML当成文件", async () => {
    const { downloadBlob } = await import("@/pages/knowledge-base/client/http")
    adapter.mockImplementationOnce(async config => ({ data: new Blob(["<html>登录</html>"]), status: 200, statusText: "OK", headers: { "x-request-id": "login-redirect" }, config }))
    await expect(downloadBlob(`/documents/${documentId}/original`)).rejects.toMatchObject({ requestId: "login-redirect", message: "服务未返回原件附件，请检查平台会话或网关响应" })
    const blob = new Blob(["原件"])
    adapter.mockImplementationOnce(async config => ({ data: blob, status: 200, statusText: "OK", headers: { "content-disposition": "attachment; filename=test.docx" }, config }))
    expect(await downloadBlob(`/documents/${documentId}/original`)).toBe(blob)
  })
  it("实际问答适配层只在网络重试时复用turn_id，成功后的新操作生成新编号", async () => {
    sessionStorage.setItem("user_info", JSON.stringify({ role: "province", provinceName: "山东", userName: "甲" }))
    let adoptAttempts = 0
    adapter.mockImplementation(async (config) => {
      const adopting = config.url?.endsWith("/adopt")
      if (adopting && ++adoptAttempts === 1) throw new AxiosError("network", "ERR_NETWORK", config)
      return { data: { data: { id: pairId, state: adopting ? "adopted" : "approved", revision: 2, cards: [cardId] } }, status: 200, statusText: "OK", headers: {}, config }
    })
    const { answerView, qaAction } = await import("@/pages/knowledge-base/client/adapter")
    answerView({ state: "candidates_found", facts: [], qa_candidates: [{ id: pairId, question: "问题", answer: "原答案", revision: 2, similarity: 99, cards: [cardId] }] }, "问题")
    const input = { role: "fj" as const, action: "adopt" as const, question: "问题", unitId: pairId }
    await expect(qaAction(input)).rejects.toThrow()
    await qaAction(input)
    await qaAction(input)
    const turns = adapter.mock.calls.filter(([config]) => config.url?.endsWith("/adopt")).map(([config]) => JSON.parse(config.data).turn_id)
    expect(turns[0]).toMatch(/^[0-9a-f]{32}$/)
    expect(turns[0]).toBe(turns[1])
    expect(turns[2]).not.toBe(turns[1])
  })
  it("文档按workflow.library原值筛选，不向后端列表接口编造查询参数", async () => {
    adapter.mockImplementation(async config => ({ data: { data: { items: [
      { id: documentId, filename: "通用.docx", kind: "后端类型", state: "uploaded", workflow: { library: "common" } },
      { id: "b".repeat(64), filename: "山东.docx", kind: "后端类型", state: "uploaded", workflow: { library: "山东" } },
      { id: "c".repeat(64), filename: "江苏.docx", kind: "后端类型", state: "uploaded", workflow: { library: "江苏" } }
    ] } }, status: 200, statusText: "OK", headers: {}, config }))
    const { listDocuments } = await import("@/pages/knowledge-base/client/adapter")
    const common = await listDocuments({ role: "hq", lib: "common" })
    expect(common.data.items.map(item => item.name)).toEqual(["通用.docx"])
    const province = await listDocuments({ role: "hq", lib: "江苏", type: "后端类型" })
    expect(province.data.items.map(item => item.name)).toEqual(["江苏.docx"])
    for (const [config] of adapter.mock.calls) {
      expect(config.url).toBe("/documents")
      expect(config.params).toBeUndefined()
      expect(config.data).toBeUndefined()
    }
  })
  it("文档查询、抽取、审核与发布使用后端路径、字段及平台Cookie，不发送自有Token", async () => {
    const api = await import("@/pages/knowledge-base/client/api")
    await api.getDocuments()
    await api.getDocument(documentId)
    await api.extract(documentId, "intranet", false)
    await api.reviewCandidate(documentId, { candidate: "triple_test", version: "d".repeat(64), decision: "approved", category_id: "F.2" })
    await api.publishDocument(documentId)
    const configs = adapter.mock.calls.map(([config]) => config)
    expect(configs.map(config => [config.method, config.url])).toEqual([["get", "/documents"], ["get", `/documents/${documentId}/workspace`], ["post", `/documents/${documentId}/extract`], ["post", `/documents/${documentId}/review`], ["post", `/documents/${documentId}/publish`]])
    expect(configs.every(config => config.baseURL === "/api/v1/knowledge" && config.withCredentials)).toBe(true)
    expect(configs.every(config => !config.headers.has("Authorization") && !config.headers.has("X-Knowledge-Role"))).toBe(true)
    expect(JSON.parse(configs[2].data)).toEqual({ provider: "intranet", restart: false })
    expect(JSON.parse(configs[4].data)).toEqual({})
    expect(configs.some(config => String(config.url).includes("knowledge/units"))).toBe(false)
  })
  it("上传发送原始File和编码查询参数，拒绝xls、空文件和超15MiB文件", async () => {
    const { upload } = await import("@/pages/knowledge-base/client/api")
    const file = new File(["原文"], "分析 & 报告.docx")
    await upload(file, "常规报告", "月度运行分析")
    const config = adapter.mock.calls[0][0]
    expect(config.data).toBe(file)
    expect(config.headers.get("Content-Type")).toBe("application/octet-stream")
    const url = new URL(config.url!, "https://example.test")
    expect(url.searchParams.get("filename")).toBe(file.name)
    expect(url.searchParams.get("kind")).toBe("常规报告")
    expect(url.searchParams.get("scene")).toBe("月度运行分析")
    expect(() => upload(new File(["x"], "legacy.xls"), "常规报告")).toThrow()
    expect(() => upload(new File([], "empty.pdf"), "常规报告")).toThrow()
    expect(() => upload(new File([new Uint8Array(15728641)], "large.pdf"), "常规报告")).toThrow()
    expect(adapter).toHaveBeenCalledTimes(1)
  })
  it("manual和修订保留结构、分类、精确版本及统计期，不传旧自由文本动作", async () => {
    const api = await import("@/pages/knowledge-base/client/api")
    await api.manualEntry({ type: "事实知识", title: "售电量", subject: "示例公司", relation: "售电量", object: "8.00亿千瓦时", content: "原文", category_branch: "F.2" })
    await api.reviseCandidate(documentId, { candidate: "triple_test", version: "d".repeat(64), subject: "公司", relation: "售电量", object: "8.00亿千瓦时", kind: "observation", time_text: "2026年10月上旬", region: "山东", category_id: "F.2", quotes: ["原文引文"], note: "核对统计期" })
    const revised = JSON.parse(adapter.mock.calls[1][0].data)
    expect(revised).toMatchObject({ kind: "observation", time_text: "2026年10月上旬", region: "山东", category_id: "F.2", quotes: ["原文引文"], version: "d".repeat(64) })
    expect(revised).not.toHaveProperty("action")
    expect(adapter.mock.calls[0][0].url).toBe("/manual-form")
  })
  it("上下文追问、纯条件检索和采用请求保留后端原始标识", async () => {
    const api = await import("@/pages/knowledge-base/client/api")
    const context = { region: "山东", subject: "公司", period: "2026年10月", kind: "observation", metrics: ["售电量"] }
    await api.ask({ question: "上期呢？", context, interaction: "guided" })
    await api.search({ filters: { region: "山东" }, top_k: 20 })
    await api.adoptQaPair(pairId, { question: "售电量？", author: "甲", turn_id: "e".repeat(32), revision: 4 })
    expect(JSON.parse(adapter.mock.calls[0][0].data).context).toEqual(context)
    expect(JSON.parse(adapter.mock.calls[1][0].data)).toEqual({ filters: { region: "山东" }, top_k: 20 })
    expect(JSON.parse(adapter.mock.calls[2][0].data)).toEqual({ question: "售电量？", author: "甲", turn_id: "e".repeat(32), revision: 4 })
  })
  it("反馈、问答对和共享分别使用独立资源ID及版本字段", async () => {
    const api = await import("@/pages/knowledge-base/client/api")
    await api.submitFeedback({ question: "问题", type: "缺少依据", author: "甲", assignee: "乙", cards: [cardId] })
    await api.getFeedback(pairId)
    await api.replyFeedback(pairId, { reviewer: "乙", resolution: "补充正文" })
    await api.confirmFeedback(pairId, { author: "甲", cards: [cardId] })
    await api.addQaPair({ question: "问题", answer: "答案", author: "甲", cards: [cardId] })
    await api.getQaPair(pairId)
    await api.reviewQaPair(pairId, { reviewer: "乙", decision: "approved", revision: 2 })
    await api.getSharing()
    await api.applySharing({ card_id: cardId, scope: "provinces", provinces: ["江苏"] })
    const updated = "2026-12-13T08:30:00.123456+00:00"
    await api.reviewSharing(documentId, { updated, decision: "approved" })
    expect(JSON.parse(adapter.mock.calls.at(-1)![0].data).updated).toBe(updated)
    expect(adapter.mock.calls[3][0].url).toBe(`/feedback/${pairId}/confirm`)
    expect(adapter.mock.calls[6][0].url).toBe(`/qa-pairs/${pairId}/review`)
    expect(() => api.getDocument("D1")).toThrow("64")
    expect(() => api.getQaPair("Q2")).toThrow("32")
  })
  it("按UTF8字节拒绝超限请求，不静默截断正文", async () => {
    const { json } = await import("@/pages/knowledge-base/client/http")
    await expect(json("/manual-form", { content: "中".repeat(5000) })).rejects.toThrow("12000")
    expect(adapter).not.toHaveBeenCalled()
  })
  it("服务401读取嵌套错误和请求编号，不触发自有登录事件或重试写入", async () => {
    const event = vi.spyOn(window, "dispatchEvent")
    adapter.mockImplementation(async (config) => {
      throw new AxiosError("bad", "ERR_BAD_REQUEST", config, undefined, { data: { request_id: "trace-401", error: { code: "UNAUTHORIZED", message: "服务凭据无效" } }, status: 401, statusText: "Unauthorized", headers: {}, config })
    })
    const { ask } = await import("@/pages/knowledge-base/client/api")
    await expect(ask({ question: "问题" })).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED", requestId: "trace-401", message: "服务凭据无效" })
    expect(event).not.toHaveBeenCalled()
    expect(adapter).toHaveBeenCalledTimes(1)
  })
  it("下载引用保持case_id，拒绝外站、伪造路径及回退到旧下载接口", async () => {
    const { citationPath } = await import("@/pages/knowledge-base/client/http")
    const source = `/api/v1/knowledge/sources/${"a".repeat(64)}?case_id=case_${"b".repeat(64)}`
    expect(citationPath(source)).toBe(source.replace("/api/v1/knowledge", ""))
    expect(() => citationPath(`https://attacker.test${source}`)).toThrow()
    expect(() => citationPath(`/api/knowledge/documents/D1/file/download`)).toThrow()
  })
})

it("知识列表保留后端分类统计、分页和审核权限", async () => {
  vi.stubEnv("VITE_CLIENT_KNOWLEDGE_BASE", "/api/v1/knowledge")
  adapter.mockImplementationOnce(async config => ({
    data: { data: {
      items: [{ id: cardId, title: "售电量", knowledge_type: "F", actions: { review: true } }],
      page: 2,
      page_size: 10,
      total: 65,
      has_more: true,
      statistics: { total: 70, category_counts: { F: 31 }, by_knowledge_type: { M: 12 } },
      filters: { categories: [{ code: "F", label: "事实知识" }] }
    } },
    status: 200,
    statusText: "OK",
    headers: {},
    config
  }))
  const { getKnowledgeUnits } = await import("@/pages/knowledge-base/api")
  const { data } = await getKnowledgeUnits({ role: "fj", type: "F", lib: "local", knowledgeStatus: "province_recognized", knowledgeSource: "manual", page: 2, pageSize: 10 })
  expect(data).toMatchObject({ total: 65, overviewTotal: 70, page: 2, pageSize: 10, counts: { fact: 31, method: 12 }, items: [{ canReview: true }] })
  expect(adapter.mock.calls[0][0]).toMatchObject({ url: "/pages/units", params: { page: 2, page_size: 10, category_id: "F", scope: "local", review_level: "province_recognized", origin: "manual" } })
})

it("待办通过入库只审核当前候选", async () => {
  vi.stubEnv("VITE_CLIENT_KNOWLEDGE_BASE", "/api/v1/knowledge")
  adapter.mockImplementationOnce(async config => ({
    data: { data: { items: [{ source_id: documentId, category: "candidate", candidate_id: "c01", version: "v02", title: "售电量", available_actions: ["approve_publish"], action_labels: { approve_publish: "通过入库" } }], page: 1, page_size: 10, total: 1, has_more: false } },
    status: 200,
    statusText: "OK",
    headers: {},
    config
  }))
  const { getTodos, runTodoAction } = await import("@/pages/knowledge-base/api")
  const [todo] = (await getTodos("fj")).data.items
  expect(todo.actions).toEqual(["approve-province"])
  expect(todo.actionLabels).toEqual({ "approve-province": "通过入库" })
  await runTodoAction({ sourceId: todo.sourceId, candidateId: todo.candidateId, version: todo.version, action: todo.actions[0], reviewDecision: todo.reviewDecision })
  const [request] = adapter.mock.calls[1]
  expect(request.url).toBe(`/documents/${documentId}/review`)
  expect(JSON.parse(request.data)).toMatchObject({ candidate: "c01", version: "v02", decision: "approve_publish" })
})

it("文档库筛选提交后端枚举原值，并保留页面返回的字典", async () => {
  vi.stubEnv("VITE_CLIENT_KNOWLEDGE_BASE", "/api/v1/knowledge")
  const filters = {
    visible_libraries: [{ scope: "local", library: "福建", label: "福建库" }],
    sources: [{ code: "experience_sync", label: "经验成果库同步" }],
    regions: ["全网", "福建"],
    dimensions: ["月"],
    industries: ["制造业"]
  }
  adapter.mockImplementationOnce(async config => ({
    data: { data: { items: [], page: 1, page_size: 10, total: 0, has_more: false, filters } },
    status: 200,
    statusText: "OK",
    headers: {},
    config
  }))
  const { getDocuments } = await import("@/pages/knowledge-base/api")
  const { data } = await getDocuments({ role: "fj", lib: "local", source: "experience_sync" })
  expect(data).toMatchObject({ filters })
  expect(adapter.mock.calls[0][0]).toMatchObject({ url: "/pages/documents", params: { scope: "local", source: "experience_sync" } })
})

it("待办地市提交和共享范围分别使用文档审核与共享审核接口", async () => {
  vi.stubEnv("VITE_CLIENT_KNOWLEDGE_BASE", "/api/v1/knowledge")
  const { runTodoAction } = await import("@/pages/knowledge-base/api")
  await runTodoAction({ sourceId: documentId, candidateId: "c01", version: "v02", action: "submit-province" })
  await runTodoAction({ sourceId: documentId, updated: "2026-12-16T09:00:00+00:00", action: "approve-sharing", provinces: ["江苏"] })
  expect(adapter.mock.calls[0][0].url).toBe(`/documents/${documentId}/review`)
  expect(JSON.parse(adapter.mock.calls[0][0].data)).toMatchObject({ candidate: "c01", version: "v02", decision: "approved" })
  expect(adapter.mock.calls[1][0].url).toBe(`/sharing/${documentId}/review`)
  expect(JSON.parse(adapter.mock.calls[1][0].data)).toMatchObject({ decision: "approved", provinces: ["江苏"] })
})

it("知识条目用真实入库时间转换为北京时间，保留后端库房名称", async () => {
  vi.stubEnv("VITE_CLIENT_KNOWLEDGE_BASE", "/api/v1/knowledge")
  adapter.mockImplementationOnce(async config => ({
    data: { data: { items: [{ id: cardId, title: "测试", library_label: "福建库", citation_count: 12, category_id: "M.1", category_label: "方法知识 / 分析框架与范式", knowledge_type: "fact", review_level: "draft", published_at: "2026-12-23T05:39:37.240229+00:00", flow: [{ at: "2026-12-22" }] }], page: 1, page_size: 10, total: 1, has_more: false } },
    status: 200,
    statusText: "OK",
    headers: {},
    config
  }))
  const { getKnowledgeUnits } = await import("@/pages/knowledge-base/api")
  const { storedAt } = await import("@/pages/knowledge-base/presentation")
  const [unit] = (await getKnowledgeUnits({ role: "fj" })).data.items
  expect(unit.lib).toBe("福建库")
  expect(unit.cites).toBe(12)
  expect(unit).toMatchObject({ type: "分析方法", subtype: "分析框架与范式" })
  expect(storedAt(unit)).toBe("2026-12-23 13:39:37")
  expect(storedAt({ ...unit, createdAt: undefined })).toBe("2026-12-22")
})

it("已入库知识隐藏审核，并按后端权限给出修改入口和流转数据", async () => {
  vi.stubEnv("VITE_CLIENT_KNOWLEDGE_BASE", "/api/v1/knowledge")
  const flowNodes = [{ label: "省级录入", state: "done" }, { label: "省级审核", state: "done" }]
  adapter.mockImplementationOnce(async config => ({
    data: { data: {
      items: [{ id: cardId, document_id: documentId, candidate_id: "c01", published: true, actions: { review: true }, available_actions: ["profile", "revise"], flow: [], flow_nodes: flowNodes, history: [{ action: "approve_publish", reviewer: "林工", at: "2026-12-23T05:44:18+00:00" }] }],
      page: 1,
      page_size: 10,
      total: 1,
      has_more: false
    } },
    status: 200,
    statusText: "OK",
    headers: {},
    config
  }))
  const { getKnowledgeUnits } = await import("@/pages/knowledge-base/api")
  const [unit] = (await getKnowledgeUnits({ role: "fj" })).data.items
  expect(unit).toMatchObject({
    canReview: false,
    cites: 0,
    revisionTarget: { documentId, candidateId: "c01" },
    flowNodes,
    log: [["2026-12-23T05:44:18+00:00", "林工", "approve_publish", ""]]
  })
})

it("待核验且仅能修改或丢弃的候选不显示审核入口", async () => {
  vi.stubEnv("VITE_CLIENT_KNOWLEDGE_BASE", "/api/v1/knowledge")
  adapter.mockImplementationOnce(async config => ({
    data: { data: {
      items: [
        { id: "held", review_level: "draft", held: true, actions: { review: true }, available_actions: ["revise", "discard"] },
        { id: "discard-only", review_level: "draft", available_actions: ["discard"] },
        { id: "recognizable", review_level: "draft", available_actions: ["recognize"] }
      ],
      page: 1,
      page_size: 10,
      total: 3,
      has_more: false
    } },
    status: 200,
    statusText: "OK",
    headers: {},
    config
  }))
  const { getKnowledgeUnits } = await import("@/pages/knowledge-base/api")
  const { data } = await getKnowledgeUnits({ role: "fj" })
  expect(data.items.map(item => item.canReview)).toEqual([false, false, true])
})
