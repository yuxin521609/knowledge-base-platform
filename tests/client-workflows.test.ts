import type { VueWrapper } from "@vue/test-utils"
import type { DocumentRecord } from "@/pages/knowledge-base/client/types"
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createMemoryHistory, createRouter } from "vue-router"
import DocumentReview from "@/pages/knowledge-base/client/DocumentReview.vue"
import Knowledge from "@/pages/knowledge-base/client/Knowledge.vue"
import Question from "@/pages/knowledge-base/client/Question.vue"
import Workspace from "@/pages/knowledge-base/client/Workspace.vue"

const calls = vi.hoisted(() => ({ getDocument: vi.fn(), reviewCandidate: vi.fn(), publishDocument: vi.fn(), extract: vi.fn(), getHealth: vi.fn(), getLibrary: vi.fn(), ask: vi.fn(), getQaPair: vi.fn(), adoptQaPair: vi.fn(), search: vi.fn() }))
vi.mock("@/pages/knowledge-base/client/api", async original => ({ ...await original<typeof import("@/pages/knowledge-base/client/api")>(), ...calls }))
vi.mock("@/pages/knowledge-base/confirm", () => ({ confirmAction: vi.fn().mockResolvedValue(true) }))
const id = "a".repeat(64)
let wrappers: VueWrapper[] = []
let state: DocumentRecord
const library = { provinces: ["山东", "江苏"], roles: { province: "省级" }, role_menus: {}, stages: {}, extract_provider: "intranet" as const }
beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  state = { id, filename: "分析.docx", state: "review", kind: "常规报告", count: 1, workflow: { role: "city", library: "山东", city: "济南", author: "甲" }, actions: { review: true, extract: true, publish: false }, review_categories: [{ code: "F.2", path: ["事实知识", "指标与数据"] }], candidates: [{ id: "triple_test", version: "b".repeat(64), subject: "公司", relation: "售电量", object: "8亿千瓦时", kind: "observation", stage: "city", published: false, held: false, actions: { review: true, manage: true }, decision: {}, evidence: [{ quote: "售电量8亿千瓦时" }] }] }
  calls.getDocument.mockImplementation(async () => structuredClone(state))
  calls.getHealth.mockResolvedValue({ status: "ready", database: "ready" })
  calls.getLibrary.mockResolvedValue(library)
  calls.reviewCandidate.mockResolvedValue({ status: "pending", stage: "province" })
  calls.ask.mockResolvedValue({ state: "answerable", answer: "答复", context: null, facts: [] })
  calls.getQaPair.mockResolvedValue({ id: "c".repeat(32), state: "approved", revision: 1, question: "问题", answer: "原答案", cards: [] })
})
afterEach(() => {
  wrappers.forEach(wrapper => wrapper.unmount())
  wrappers = []
  document.body.innerHTML = ""
  vi.restoreAllMocks()
})
function render(component: Parameters<typeof mount>[0], props = {}) {
  const node = document.createElement("div")
  document.body.append(node)
  const wrapper = mount(component, { props, attachTo: node })
  wrappers.push(wrapper)
  return wrapper
}
function button(wrapper: VueWrapper, text: string) {
  return wrapper.findAll("button").find(item => item.text() === text)!
}
async function submitDialog(text: string) {
  const target = Array.from(document.querySelectorAll<HTMLButtonElement>(".kb-dialog button, .el-dialog button")).find(item => item.textContent?.trim() === text)!
  expect(target).toBeTruthy()
  target.click()
  await flushPromises()
}
it("地市审核只调用带version的review，不把确认自动发布", async () => {
  const wrapper = render(DocumentReview, { id, library })
  await flushPromises()
  expect(button(wrapper, "发布已通过条目")).toBeUndefined()
  await button(wrapper, "审核 / 流转").trigger("click")
  await flushPromises()
  await submitDialog("提交审核")
  expect(calls.reviewCandidate).toHaveBeenCalledWith(id, { candidate: "triple_test", version: "b".repeat(64), decision: "confirm", category_id: null })
  expect(calls.publishDocument).not.toHaveBeenCalled()
})
it("旧候选版本变化时刷新详情并阻止覆盖", async () => {
  const wrapper = render(DocumentReview, { id, library })
  await flushPromises()
  await button(wrapper, "审核 / 流转").trigger("click")
  state.candidates![0].version = "e".repeat(64)
  await submitDialog("提交审核")
  expect(calls.reviewCandidate).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain("候选版本已变化")
})
it("未知文档或候选状态关闭写操作", async () => {
  state.state = "future_state"
  const wrapper = render(DocumentReview, { id, library })
  await flushPromises()
  expect(wrapper.text()).toContain("未知文档状态")
  expect(button(wrapper, "审核 / 流转")).toBeUndefined()
  expect(button(wrapper, "从头重抽")).toBeUndefined()
})

it("重抽批次存在失败分块时允许用原provider续跑，不把旧review状态当作完成", async () => {
  state.restart_id = "pending-restart"
  state.restart_provider = "intranet"
  state.restart_progress = { completed_chunks: 4, total_chunks: 5, failed_chunks: [{ number: 5, reason: "模型校验失败" }] }
  state.actions!.publish = true
  state.candidates![0].stage = "ready"
  calls.extract.mockResolvedValue(state)
  const wrapper = render(DocumentReview, { id, library })
  await flushPromises()
  expect(wrapper.text()).toContain("重抽批次")
  expect(button(wrapper, "继续抽取")).toBeTruthy()
  expect(button(wrapper, "发布已通过条目")).toBeUndefined()
  await button(wrapper, "继续抽取").trigger("click")
  await flushPromises()
  expect(calls.extract).toHaveBeenCalledWith(id, "intranet", false)
})
it("真实追问回传完整context，新会话清空context", async () => {
  const context = { region: "山东", subject: "公司", period: "2026年10月", kind: "observation", metrics: ["售电量"] }
  calls.ask.mockResolvedValue({ state: "answerable", answer: "答复", context, facts: [] })
  const wrapper = render(Question)
  await wrapper.find(".client-question-input input").setValue("本期售电量？")
  await wrapper.find("form").trigger("submit")
  await flushPromises()
  await wrapper.find(".client-question-input input").setValue("上期呢？")
  await wrapper.find("form").trigger("submit")
  await flushPromises()
  expect(calls.ask).toHaveBeenLastCalledWith({ question: "上期呢？", interaction: "guided", context })
  await button(wrapper, "新会话").trigger("click")
  await wrapper.find(".client-question-input input").setValue("另一个问题")
  await wrapper.find("form").trigger("submit")
  await flushPromises()
  expect(calls.ask).toHaveBeenLastCalledWith({ question: "另一个问题", interaction: "guided" })
})
it("相似答案均不适用时重新请求generate，保留原问题及筛选", async () => {
  calls.ask.mockResolvedValue({ state: "candidates_found", answer: "找到相似答案", facts: [], context: null, filters: { region: "山东" }, qa_candidates: [] })
  const wrapper = render(Question)
  await wrapper.find(".client-question-input input").setValue("售电量是多少？")
  await wrapper.find("form").trigger("submit")
  await flushPromises()
  await button(wrapper, "均不适用，重新生成回答").trigger("click")
  await flushPromises()
  expect(calls.ask).toHaveBeenLastCalledWith({ question: "售电量是多少？", interaction: "generate", filters: { region: "山东" } })
})
it("采用网络失败后重试同一操作复用turn_id，修订待审不显示已替换原答案", async () => {
  sessionStorage.setItem("user_info", JSON.stringify({ userName: "甲", role: "province" }))
  calls.ask.mockResolvedValue({ state: "candidates_found", facts: [], qa_candidates: [{ id: "c".repeat(32), question: "问题", answer: "原答案", revision: 1, similarity: 93, cards: [] }] })
  calls.adoptQaPair.mockRejectedValueOnce(new Error("网络中断")).mockResolvedValueOnce({ id: "c".repeat(32), state: "adopted", revision: 1 })
  const wrapper = render(Question)
  await wrapper.find(".client-question-input input").setValue("问题")
  await wrapper.find("form").trigger("submit")
  await flushPromises()
  await button(wrapper, "适用，直接采用").trigger("click")
  await flushPromises()
  await button(wrapper, "适用，直接采用").trigger("click")
  await flushPromises()
  expect(calls.adoptQaPair.mock.calls[0][1].turn_id).toBe(calls.adoptQaPair.mock.calls[1][1].turn_id)
  expect(calls.adoptQaPair.mock.calls[0][1].turn_id).toMatch(/^[0-9a-f]{32}$/)
  expect(wrapper.text()).not.toContain("已保存新版本并采用")
})
it("知识页没有全量接口时不伪造全库请求、分页或统计", async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/knowledge-base", component: { template: "<div />" } }] })
  await router.push("/knowledge-base")
  const wrapper = mount(Knowledge, { global: { plugins: [router] }, props: { library } })
  wrappers.push(wrapper)
  await flushPromises()
  expect(calls.search).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain("最多20条")
  expect(wrapper.find(".kb-pagination").exists()).toBe(false)
})
it("后端接口模式关闭待办和权限等缺口，初始化不请求旧overview", async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/knowledge-base", component: { template: "<div />" } }] })
  await router.push("/knowledge-base?tab=todos")
  const wrapper = mount(Workspace, { global: { plugins: [router] } })
  wrappers.push(wrapper)
  await flushPromises()
  expect(wrapper.text()).toContain("后端尚未提供完整待办列表接口")
  expect(calls.getHealth).toHaveBeenCalledOnce()
  expect(calls.getLibrary).toHaveBeenCalledOnce()
})
it("取消二次确认不提交任何候选写入", async () => {
  const { confirmAction } = await import("@/pages/knowledge-base/confirm")
  vi.mocked(confirmAction).mockResolvedValueOnce(false)
  const wrapper = render(DocumentReview, { id, library })
  await flushPromises()
  await button(wrapper, "审核 / 流转").trigger("click")
  await flushPromises()
  await submitDialog("提交审核")
  expect(calls.reviewCandidate).not.toHaveBeenCalled()
})
