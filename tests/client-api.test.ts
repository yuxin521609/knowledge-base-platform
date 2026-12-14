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
    expect(configs.map(config => [config.method, config.url])).toEqual([["get", "/documents"], ["get", `/documents/${documentId}`], ["post", `/documents/${documentId}/extract`], ["post", `/documents/${documentId}/review`], ["post", `/documents/${documentId}/publish`]])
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
    expect(adapter.mock.calls[0][0].url).toBe("/manual-entries")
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
    await expect(json("/manual-entries", { content: "中".repeat(5000) })).rejects.toThrow("12000")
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
