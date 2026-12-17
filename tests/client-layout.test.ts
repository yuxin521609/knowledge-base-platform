import type { VueWrapper } from "@vue/test-utils"
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createMemoryHistory, createRouter } from "vue-router"

vi.setConfig({ testTimeout: 30000 })

const calls = vi.hoisted(() => ({ search: vi.fn(), getLibrary: vi.fn(), getTaxonomy: vi.fn(), getCategories: vi.fn(), getDocuments: vi.fn(), getDocument: vi.fn(), previewDocument: vi.fn(), upload: vi.fn(), manualEntry: vi.fn(), ask: vi.fn(), request: vi.fn() }))
vi.mock("@/pages/knowledge-base/client/api", async original => ({ ...await original<typeof import("@/pages/knowledge-base/client/api")>(), search: calls.search, getLibrary: calls.getLibrary, getTaxonomy: calls.getTaxonomy, getCategories: calls.getCategories, getDocuments: calls.getDocuments, getDocument: calls.getDocument, previewDocument: calls.previewDocument, upload: calls.upload, manualEntry: calls.manualEntry, ask: calls.ask }))
vi.mock("@/http/axios", () => ({ request: calls.request }))
vi.mock("@/pages/knowledge-base/confirm", () => ({ confirmAction: vi.fn().mockResolvedValue(true) }))
let wrapper: VueWrapper | undefined
beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubEnv("VITE_CLIENT_KNOWLEDGE_BASE", "/api/v1/knowledge")
  vi.stubEnv("VITE_KB_MOCK", "false")
  sessionStorage.setItem("user_info", JSON.stringify({ role: "province", userName: "甲", provinceName: "山东" }))
  calls.getLibrary.mockResolvedValue({ provinces: ["山东", "江苏"], extract_provider: "intranet" })
  calls.getTaxonomy.mockResolvedValue({ groups: { 文档类型: ["常规报告"], 场景: ["月度运行分析"] }, tags: [] })
  calls.getCategories.mockResolvedValue({ nodes: [{ code: "F.2", path: ["事实知识", "指标与数据"], level: 2 }] })
  calls.getDocuments.mockResolvedValue({ items: [] })
  const document = { id: "d".repeat(64), filename: "真实文档.docx", kind: "常规报告", state: "uploaded", count: 0, workflow: { role: "province", library: "山东", author: "甲" }, candidates: [] }
  calls.getDocument.mockResolvedValue(document)
  calls.previewDocument.mockResolvedValue({ text: "真实预览正文", truncated: false })
  calls.upload.mockResolvedValue(document)
  calls.manualEntry.mockResolvedValue({ ...document, state: "review" })
  calls.search.mockResolvedValue({ state: "answerable", facts: [{ id: `card_${"a".repeat(64)}`, subject: "山东公司", relation: "售电量", object: "8亿千瓦时", kind: "observation", category_path: ["事实知识", "指标与数据"], library: "山东", citations: [{ filename: "真实文档.docx", quote: "售电量为8亿千瓦时" }] }] })
  calls.ask.mockResolvedValue({ state: "answerable", answer: "真实答复", facts: [], context: null })
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  sessionStorage.clear()
})
async function render(tab = "units") {
  const { default: Page } = await import("@/pages/knowledge-base/index.vue")
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/knowledge-base", component: { template: "<div />" } }, { path: "/knowledge-base/new", component: { template: "<div />" } }] })
  await router.push(`/knowledge-base?tab=${tab}`)
  wrapper = mount(Page, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

it("对接后端时保留原知识页面七卡、图标和三项筛选，不显示替代布局", async () => {
  const page = await render()
  expect(page.findAll(".typecard")).toHaveLength(7)
  expect(page.findAll(".typecard .tc-icon")).toHaveLength(7)
  expect(page.find(".module-heading h2").text()).toBe("知识单元")
  expect(page.findAll(".kb-filter-select")).toHaveLength(3)
  expect(page.find(".client-knowledge").exists()).toBe(false)
  expect(page.text()).not.toContain("知识检索")
  expect(page.findAll(".tc-val b").every(item => item.text() === "—")).toBe(true)
  expect(calls.request).not.toHaveBeenCalled()
  expect(calls.search).not.toHaveBeenCalled()
})

it("后端模式屏蔽智能问答和运营 Tab，直接访问隐藏 Tab 时回到知识", async () => {
  const page = await render("qa")
  expect(page.text()).not.toContain("智能问答")
  expect(page.text()).not.toContain("运营")
  expect(page.text()).toContain("知识")
  expect(page.text()).toContain("文档库")
  expect(page.text()).toContain("待办")
  expect(page.vm.$router.currentRoute.value.query.tab).toBe("units")
  await page.vm.$router.push("/knowledge-base?tab=operations")
  await flushPromises()
  expect(page.vm.$router.currentRoute.value.query.tab).toBe("units")
})

it("原搜索框直接发后端检索并使用原卡片显示", async () => {
  const page = await render()
  await page.find(".kb-filter-keyword input").setValue("售电量")
  await page.findAll("button").find(item => item.text() === "搜索")!.trigger("click")
  await flushPromises()
  expect(calls.search).toHaveBeenCalledWith({ question: "售电量", top_k: 20 })
  expect(page.find(".kb-unit").text()).toContain("山东公司")
  expect(page.find(".kb-unit .kb-ribbon").text()).toBe("已发布")
  expect(page.find(".kb-ucites").text()).toContain("—")
  expect(calls.request).not.toHaveBeenCalled()
})

it("关键词为空点击搜索也发请求，不在前端静默返回空列表", async () => {
  const page = await render()
  expect(calls.search).not.toHaveBeenCalled()
  const search = page.findAll("button").find(item => item.text() === "搜索")!
  await search.trigger("click")
  await flushPromises()
  expect(calls.search).toHaveBeenCalledExactlyOnceWith({ top_k: 20 })
  expect(page.find(".kb-unit").exists()).toBe(true)
  expect(calls.request).not.toHaveBeenCalled()
})

it("空关键词搜索被后端拒绝时显示真实错误，不伪装成暂无数据", async () => {
  calls.search.mockRejectedValue(new Error("请输入问题或非空filters"))
  const page = await render()
  await page.findAll("button").find(item => item.text() === "搜索")!.trigger("click")
  await flushPromises()
  expect(calls.search).toHaveBeenCalledWith({ top_k: 20 })
  expect(page.find("[role=\"alert\"].kb-query-error").text()).toContain("请输入问题或非空filters")
  expect(page.text()).toContain("请求失败，请检查上方错误信息")
})

it("没有地址或服务连接失败时不阻止搜索，按正常请求报错", async () => {
  calls.getLibrary.mockRejectedValue(new Error("连接失败"))
  calls.search.mockRejectedValue(new Error("无法连接后端接口"))
  const page = await render()
  const { ElMessage } = await import("element-plus")
  const error = vi.spyOn(ElMessage, "error").mockImplementation(() => ({ close: () => {} }))
  await page.find(".kb-filter-keyword input").setValue("问题")
  const search = page.findAll("button").find(item => item.text() === "搜索")!
  expect(search.attributes("disabled")).toBeUndefined()
  await search.trigger("click")
  await flushPromises()
  expect(calls.search).toHaveBeenCalledOnce()
  expect(error).toHaveBeenCalledWith("无法连接后端接口")
  expect(page.findAll(".typecard")).toHaveLength(7)
})

it("文档页保留原统计图标、筛选、表格和按钮布局，只关闭未提供接口的动作", async () => {
  const page = await render("documents")
  expect(page.findAll(".document-stat")).toHaveLength(3)
  expect(page.findAll(".document-stat-icon")).toHaveLength(3)
  expect(page.find(".documents-table").exists()).toBe(true)
  expect(page.find(".documents-filter").exists()).toBe(true)
  const sync = page.findAll("button").find(item => item.text() === "同步成果")!
  expect(sync.attributes("disabled")).toBeDefined()
  expect(calls.getDocuments).toHaveBeenCalled()
  expect(calls.request).not.toHaveBeenCalled()
})

it("问答保留原欢迎页、搜索和热点区，提问请求按后端字段发送", async () => {
  const page = await render("qa")
  expect(page.find(".qa-hero").text()).toBe("请问，您有什么问题？")
  expect(page.find(".qa-inputbox").exists()).toBe(true)
  expect(page.find(".qa-rec-title").text()).toContain("热点问题")
  expect(page.find(".qa-shuffle").attributes("disabled")).toBeDefined()
  await page.find(".qa-inputbox input").setValue("本月售电量")
  await page.find(".qa-go").trigger("click")
  await flushPromises()
  expect(calls.ask).toHaveBeenCalledWith({ question: "本月售电量", interaction: "guided" })
  expect(page.find(".generated-panel").text()).toContain("真实答复")
  expect(calls.request).not.toHaveBeenCalled()
})

it("智能问答空值或纯空格点击提问、按回车均提示且不请求接口", async () => {
  const page = await render("qa")
  const { ElMessage } = await import("element-plus")
  const warning = vi.spyOn(ElMessage, "warning").mockImplementation(() => ({ close: () => {} }))
  const input = page.find(".qa-inputbox input")
  for (const value of ["", "   "]) {
    await input.setValue(value)
    await page.find(".qa-go").trigger("click")
    await input.trigger("keyup", { key: "Enter" })
    await flushPromises()
  }
  expect(warning).toHaveBeenCalledTimes(4)
  expect(warning).toHaveBeenCalledWith("请输入业务问题")
  expect(calls.ask).not.toHaveBeenCalled()
  expect(calls.request).not.toHaveBeenCalled()
  expect(page.find(".qa-hero").exists()).toBe(true)
})

it("智能问答正常问题去除首尾空格，随后空提交保留已有答复", async () => {
  const page = await render("qa")
  const input = page.find(".qa-inputbox input")
  await input.setValue("  本月售电量  ")
  await page.find(".qa-go").trigger("click")
  await flushPromises()
  expect(calls.ask).toHaveBeenCalledExactlyOnceWith({ question: "本月售电量", interaction: "guided" })
  await input.setValue("   ")
  await page.find(".qa-go").trigger("click")
  await flushPromises()
  expect(calls.ask).toHaveBeenCalledOnce()
  expect(page.find(".generated-panel").text()).toContain("真实答复")
})

it("知识与文档库共用后端库房字典，不混入旧本省库和他省库选项", async () => {
  const knowledge = await render()
  const labels = (select: VueWrapper) => select.findAllComponents({ name: "ElOption" }).map(option => option.props("label"))
  const knowledgeLibraries = labels(knowledge.findAllComponents({ name: "ElSelect" })[0]!)
  expect(knowledgeLibraries).toEqual(["全部", "通用库", "山东", "江苏"])
  expect(labels(knowledge.findAllComponents({ name: "ElSelect" })[1]!)).toEqual(["暂无筛选接口"])
  expect(labels(knowledge.findAllComponents({ name: "ElSelect" })[2]!)).toEqual(["暂无筛选接口"])
  knowledge.unmount()
  const documents = await render("documents")
  expect(labels(documents.findComponent(".document-filter-library") as VueWrapper)).toEqual(knowledgeLibraries)
  expect(labels(documents.findComponent(".document-filter-source") as VueWrapper)).toEqual(["暂无筛选接口"])
  expect(calls.request).not.toHaveBeenCalled()
})

it("字典接口报错时文档筛选不回填本地数据，搜索请求仍能正常发出", async () => {
  calls.getLibrary.mockRejectedValue(new Error("组织字典连接失败"))
  calls.getTaxonomy.mockRejectedValue(new Error("分类字典连接失败"))
  const page = await render("documents")
  const selects = page.findAllComponents({ name: "ElSelect" })
  const library = selects[0]!
  expect(library.props("disabled")).toBe(true)
  expect(library.findAllComponents({ name: "ElOption" }).map(option => option.props("label"))).toEqual(["全部"])
  expect(selects[2]!.props("disabled")).toBe(true)
  expect(page.text()).toContain("库房字典加载失败：组织字典连接失败")
  expect(page.text()).toContain("文档类型字典加载失败：分类字典连接失败")
  calls.getDocuments.mockClear()
  await page.findAll("button").find(item => item.text() === "搜索")!.trigger("click")
  await flushPromises()
  expect(calls.getDocuments).toHaveBeenCalledOnce()
})

it("文档类型使用后端更新后的字典名称", async () => {
  calls.getTaxonomy.mockResolvedValue({ groups: { 文档类型: ["客户新增类型"] }, tags: [] })
  const page = await render("documents")
  expect(page.findComponent(".document-filter-type").findAllComponents({ name: "ElOption" }).map(option => option.props("label"))).toEqual(["全部", "客户新增类型"])
})

async function renderForm(form: "upload" | "new") {
  const { default: Page } = form === "upload" ? await import("@/pages/knowledge-base/upload.vue") : await import("@/pages/knowledge-base/new.vue")
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/knowledge-base/:form?", component: { template: "<div />" } }] })
  await router.push(`/knowledge-base/${form}?mode=manual`)
  wrapper = mount(Page, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

it("上传只展示后端类型和场景，字典失败时不回填常规报告或示例标签", async () => {
  calls.getTaxonomy.mockResolvedValue({ groups: { 文档类型: ["自定义报告"], 场景: ["自定义场景"] }, tags: [] })
  const page = await renderForm("upload")
  expect(page.text()).toContain("自定义报告")
  expect(page.text()).toContain("自定义场景")
  expect(page.text()).not.toContain("台风过境")
  expect(page.text()).not.toContain("常规报告")
  page.unmount()
  calls.getTaxonomy.mockRejectedValue(new Error("字典未开放"))
  const failed = await renderForm("upload")
  expect(failed.text()).toContain("分类字典加载失败：字典未开放")
  expect(failed.findAll(".form-section .choice-list button")).toHaveLength(0)
})

it("人工录入类型与二级分类仅展示后端分类树返回值", async () => {
  const page = await renderForm("new")
  expect(page.findAll(".type-options button").map(button => button.text())).toEqual(["事实知识"])
  const select = page.findAllComponents({ name: "ElSelect" })[0]!
  expect(select.findAllComponents({ name: "ElOption" }).map(option => [option.props("label"), option.props("value")])).toEqual([["事实知识 / 指标与数据", "F.2"]])
})

it("实际人工新增页只提交接口定义字段，空选填字段省略并转入审核", async () => {
  const page = await renderForm("new")
  const inputs = page.findAllComponents({ name: "ElInput" })
  for (const [index, value] of ["标题", "主体", "售电量", "8.00亿千瓦时"].entries()) {
    await inputs[index]!.find("input").setValue(value)
  }
  await page.find(".manual-card textarea").setValue("售电量为8.00亿千瓦时。")
  await page.findAll("button").find(item => item.text() === "保存")!.trigger("click")
  await flushPromises()
  expect(calls.manualEntry).toHaveBeenCalledExactlyOnceWith({ type: "事实知识", title: "标题", subject: "主体", relation: "售电量", object: "8.00亿千瓦时", content: "售电量为8.00亿千瓦时。" })
  expect(calls.upload).not.toHaveBeenCalled()
  expect(calls.request).not.toHaveBeenCalled()
  expect(page.vm.$route.query.documentId).toBe("d".repeat(64))
})

it("实际上传页提交File和后端文档类型，进入详情后等待明确启动抽取", async () => {
  const page = await renderForm("upload")
  const file = new File(["原文"], "联调文件.docx")
  const input = page.find("input[type=\"file\"]")
  Object.defineProperty(input.element, "files", { value: [file] })
  await input.trigger("change")
  await page.findAll("button").find(item => item.text() === "上传并智能抽取")!.trigger("click")
  await flushPromises()
  expect(calls.upload).toHaveBeenCalledExactlyOnceWith(file, "常规报告", undefined)
  expect(calls.getDocument).toHaveBeenCalledWith("d".repeat(64))
  expect(calls.request).not.toHaveBeenCalled()
})

it("文档详情已入库预览仅展示published候选，缺失数量显示未提供", async () => {
  const summary = { id: "d".repeat(64), filename: "真实文档.docx", state: "review", kind: "常规报告", count: 2, workflow: { role: "province", library: "山东", author: "甲" } }
  calls.getDocuments.mockResolvedValue({ items: [summary] })
  const candidate = { version: "e".repeat(64), relation: "指标", object: "数值", kind: "observation", held: false, decision: {}, evidence: [] }
  calls.getDocument.mockResolvedValue({ ...summary, candidates: [
    { ...candidate, id: "unpublished", subject: "未发布主体", published: false },
    { ...candidate, id: "published", subject: "已发布主体", published: true }
  ] })
  const page = await render("documents")
  await page.find(".document-name").trigger("click")
  await flushPromises()
  const dialog = document.querySelector(".document-detail-dialog")!
  expect(dialog.textContent).toContain("抽出知识单元（未提供）")
  expect(dialog.querySelector(".detail-units")?.textContent).toContain("已发布主体")
  expect(dialog.querySelector(".detail-units")?.textContent).not.toContain("未发布主体")
  expect(calls.previewDocument).toHaveBeenCalledWith("d".repeat(64))
})
