import type { VueWrapper } from "@vue/test-utils"
import type { DocumentRecord } from "@/pages/knowledge-base/client/types"
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createMemoryHistory, createRouter } from "vue-router"

vi.setConfig({ testTimeout: 30000 })
const calls = vi.hoisted(() => ({ getDocuments: vi.fn(), getDocument: vi.fn(), getLibrary: vi.fn(), reviewCandidate: vi.fn(), publishDocument: vi.fn(), search: vi.fn(), request: vi.fn(), confirm: vi.fn() }))
vi.mock("@/pages/knowledge-base/client/api", async original => ({ ...await original<typeof import("@/pages/knowledge-base/client/api")>(), ...calls }))
vi.mock("@/http/axios", () => ({ request: calls.request }))
vi.mock("@/pages/knowledge-base/confirm", () => ({ confirmAction: calls.confirm }))
let wrapper: VueWrapper | undefined
let state: DocumentRecord
const id = "a".repeat(64)
beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubEnv("VITE_CLIENT_KNOWLEDGE_BASE", "/api/v1/knowledge")
  vi.stubEnv("VITE_KB_MOCK", "false")
  sessionStorage.setItem("user_info", JSON.stringify({ role: "province", userName: "甲", provinceName: "山东" }))
  state = { id, filename: "人工新增.docx", kind: "其他", state: "review", count: 1, workflow: { role: "province", library: "山东", author: "甲" }, actions: { review: true, publish: true }, manual: { title: "新增用电知识", content: "真实新增正文", type: "事实知识" }, review_categories: [{ code: "F.2", path: ["事实知识", "指标与数据"], level: 2 }], candidates: [{ id: "triple_real", version: "b".repeat(64), subject: "测试公司", relation: "售电量", object: "8.00亿千瓦时", kind: "observation", knowledge_type: "事实知识", stage: "province", held: false, published: false, actions: { review: true, manage: true }, effective_category: { code: "F.2", path: ["事实知识", "指标与数据"] }, decision: {}, evidence: [{ quote: "售电量为8.00亿千瓦时" }] }] }
  calls.getDocuments.mockImplementation(async () => ({ items: [{ id: state.id, filename: state.filename, state: state.state }] }))
  calls.getDocument.mockImplementation(async () => structuredClone(state))
  calls.getLibrary.mockResolvedValue({ provinces: ["山东", "江苏"] })
  calls.search.mockResolvedValue({ facts: [] })
  calls.confirm.mockResolvedValue(true)
  calls.reviewCandidate.mockImplementation(async () => {
    state.candidates![0].stage = "ready"
    state.candidates![0].version = "c".repeat(64)
    state.candidates![0].decision = { status: "approved" }
    return { status: "approved", stage: "ready" }
  })
  calls.publishDocument.mockImplementation(async () => {
    state.state = "published"
    state.candidates![0].published = true
    state.candidates![0].stage = "published"
    return structuredClone(state)
  })
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ""
  sessionStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})
async function render() {
  const { default: UnitsTab } = await import("@/pages/knowledge-base/components/UnitsTab.vue")
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/knowledge-base", component: { template: "<div />" } }] })
  await router.push("/knowledge-base?tab=units")
  wrapper = mount(UnitsTab, { props: { role: "fj" }, attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  return { page: wrapper, router }
}
async function openReview(page: VueWrapper) {
  await page.findAll("button").find(button => button.text() === "审核")!.trigger("click")
  await flushPromises()
}
async function submitReview() {
  const submit = Array.from(document.querySelectorAll<HTMLButtonElement>(".knowledge-review-dialog button")).find(button => button.textContent?.trim() === "提交审核")!
  expect(submit).toBeTruthy()
  submit.click()
  await flushPromises()
}

it("知识列表展示真实未发布候选，就地审核后刷新待发布状态，不跳待办或自动发布", async () => {
  const { page, router } = await render()
  expect(page.find(".kb-unit").text()).toContain("真实新增正文")
  expect(page.find(".kb-ribbon").text()).toBe("待省级审核")
  await openReview(page)
  expect(document.querySelector(".knowledge-review-dialog")?.textContent).toContain("售电量为8.00亿千瓦时")
  await submitReview()
  expect(calls.reviewCandidate).toHaveBeenCalledExactlyOnceWith(id, { candidate: "triple_real", version: "b".repeat(64), decision: "approved", category_id: "F.2" })
  expect(page.find(".kb-ribbon").text()).toBe("待发布")
  expect(page.text()).toContain("发布本材料已通过条目")
  expect(calls.publishDocument).not.toHaveBeenCalled()
  expect(router.currentRoute.value.fullPath).toBe("/knowledge-base?tab=units")
  expect(page.emitted("openTodos")).toBeUndefined()
  expect(calls.request).not.toHaveBeenCalled()
  expect(calls.search).not.toHaveBeenCalled()
})

it("省级审核退回需要意见，填写后携带真实ID和版本提交", async () => {
  const { page } = await render()
  await openReview(page)
  const actions = page.findComponent({ name: "CandidateReviewActions" })
  const { ElMessage } = await import("element-plus")
  const warning = vi.spyOn(ElMessage, "warning").mockImplementation(() => ({ close: () => {} }))
  actions.findAllComponents({ name: "ElSelect" })[0]!.vm.$emit("update:modelValue", "rejected")
  await flushPromises()
  await submitReview()
  expect(warning).toHaveBeenCalledWith("请填写处理意见")
  expect(calls.reviewCandidate).not.toHaveBeenCalled()
  const textarea = document.querySelector<HTMLTextAreaElement>(".knowledge-review-dialog textarea")!
  textarea.value = "请核实统计期"
  textarea.dispatchEvent(new Event("input", { bubbles: true }))
  await submitReview()
  expect(calls.reviewCandidate).toHaveBeenCalledWith(id, { candidate: "triple_real", version: "b".repeat(64), decision: "rejected", category_id: "F.2", note: "请核实统计期" })
})

it("审核版本变化时阻止写入并显示最新状态，保留审核表单供核对", async () => {
  const { page } = await render()
  await openReview(page)
  state.candidates![0].version = "e".repeat(64)
  await submitReview()
  expect(calls.reviewCandidate).not.toHaveBeenCalled()
  expect(document.querySelector(".knowledge-review-dialog")?.textContent).toContain("候选版本已变化")
})

it("审核期间后端收回权限，不使用旧列表权限提交", async () => {
  const { page } = await render()
  await openReview(page)
  state.candidates![0].actions!.review = false
  await submitReview()
  expect(calls.reviewCandidate).not.toHaveBeenCalled()
  expect(document.querySelector(".knowledge-review-dialog")?.textContent).toContain("权限或阶段已变化")
})

it("取消二次确认不调用审核接口", async () => {
  const { page } = await render()
  await openReview(page)
  calls.confirm.mockResolvedValueOnce(false)
  await submitReview()
  expect(calls.reviewCandidate).not.toHaveBeenCalled()
})

it("清空可选分类后按接口契约传 null，不发送空字符串", async () => {
  const { page } = await render()
  await openReview(page)
  const actions = page.findComponent({ name: "CandidateReviewActions" })
  actions.findAllComponents({ name: "ElSelect" })[1]!.vm.$emit("update:modelValue", "")
  await flushPromises()
  await submitReview()
  expect(calls.reviewCandidate).toHaveBeenCalledExactlyOnceWith(id, { candidate: "triple_real", version: "b".repeat(64), decision: "approved", category_id: null })
})

it("地市候选先确认不等于发布，处理选项保持角色阶段含义", async () => {
  state.workflow.role = "city"
  state.candidates![0].stage = "city"
  state.actions!.publish = false
  const { page } = await render()
  await openReview(page)
  await submitReview()
  expect(calls.reviewCandidate.mock.calls[0][1].decision).toBe("confirm")
  expect(calls.publishDocument).not.toHaveBeenCalled()
})

it("待发布条目在列表调用材料级发布接口，成功后不再作为待审候选显示", async () => {
  state.candidates![0].stage = "ready"
  const { page, router } = await render()
  await page.findAll("button").find(button => button.text() === "发布本材料已通过条目")!.trigger("click")
  await flushPromises()
  expect(calls.confirm).toHaveBeenCalledWith("发布本材料全部已通过条目及获批更正", expect.stringContaining("当前待发布 1 条"))
  expect(calls.publishDocument).toHaveBeenCalledExactlyOnceWith(id)
  expect(page.findAll(".kb-unit")).toHaveLength(0)
  expect(router.currentRoute.value.query.tab).toBe("units")
})

it("未知阶段、无权限和原文疑点不开放审核按钮，已发布候选不混入待审列表", async () => {
  const base = state.candidates![0]
  state.candidates = [
    { ...base, id: "unknown", stage: "future_stage" },
    { ...base, id: "forbidden", actions: { review: false } },
    { ...base, id: "held", held: true },
    { ...base, id: "published", published: true }
  ]
  const { page } = await render()
  expect(page.findAll(".kb-unit")).toHaveLength(3)
  expect(page.findAll("button").some(button => button.text() === "审核")).toBe(false)
})

it("一份材料读取失败时保留其它候选并显示真实错误，不伪装成全量空列表", async () => {
  const badId = "f".repeat(64)
  calls.getDocuments.mockResolvedValue({ items: [{ id, state: "review", filename: "正常.docx" }, { id: badId, state: "review", filename: "失败.docx" }] })
  calls.getDocument.mockImplementation(async (documentId) => {
    if (documentId === badId) throw new Error("详情访问失败")
    return structuredClone(state)
  })
  const { page } = await render()
  expect(page.findAll(".kb-unit")).toHaveLength(1)
  expect(page.text()).toContain("失败.docx：详情访问失败")
  expect(calls.request).not.toHaveBeenCalled()
})
