import type { VueWrapper } from "@vue/test-utils"
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createMemoryHistory, createRouter } from "vue-router"

vi.setConfig({ testTimeout: 30000 })

const calls = vi.hoisted(() => ({ extract: vi.fn(), getDocumentPage: vi.fn(), search: vi.fn(), getLibrary: vi.fn(), getTaxonomy: vi.fn(), getCategories: vi.fn(), getDocuments: vi.fn(), getDocument: vi.fn(), previewDocument: vi.fn(), upload: vi.fn(), manualEntry: vi.fn(), ask: vi.fn(), request: vi.fn() }))
vi.mock("@/pages/knowledge-base/client/api", async original => ({ ...await original<typeof import("@/pages/knowledge-base/client/api")>(), extract: calls.extract, getDocumentPage: calls.getDocumentPage, search: calls.search, getLibrary: calls.getLibrary, getTaxonomy: calls.getTaxonomy, getCategories: calls.getCategories, getDocuments: calls.getDocuments, getDocument: calls.getDocument, previewDocument: calls.previewDocument, upload: calls.upload, manualEntry: calls.manualEntry, ask: calls.ask }))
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
  calls.extract.mockResolvedValue({ ...document, state: "review" })
  calls.getDocumentPage.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 10, has_more: false, filters: { document_types: ["常规报告", "专题报告"] } })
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

async function renderForm(form: "upload" | "new", query = "mode=manual") {
  const { default: Page } = form === "upload" ? await import("@/pages/knowledge-base/upload.vue") : await import("@/pages/knowledge-base/new.vue")
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/knowledge-base/:form?", component: { template: "<div />" } }] })
  await router.push(`/knowledge-base/${form}?${query}`)
  wrapper = mount(Page, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

it("上传字典为空时不回填文档类型", async () => {
  calls.getDocumentPage.mockResolvedValue({ filters: { document_types: [] } })
  const page = await renderForm("upload")
  const type = page.getComponent({ name: "ElSelect" })
  expect(type.findAllComponents({ name: "ElOption" })).toHaveLength(0)
  expect(type.props("modelValue")).toBe("")
})

it("手动录入展示实际贡献人和日期，保存时上传并关联附件，再按结果进入待办", async () => {
  sessionStorage.setItem("user_info", JSON.stringify({ role: "province", userName: "林工" }))
  calls.getDocumentPage.mockResolvedValue({ filters: {
    contributor: "后端其他名称",
    classifications: [{ code: "F", path: ["事实知识"], level: 1 }, { code: "F.2", path: ["事实知识", "指标与数据"], level: 2 }],
    regions: ["福建"],
    document_types: ["常规报告"]
  } })
  calls.manualEntry.mockResolvedValue({ id: "d".repeat(64), next_view: "todos" })
  const page = await renderForm("new")
  const readonlyFields = page.findAll<HTMLInputElement>(".manual-meta-row--short input")
  expect(readonlyFields[0].element.value).toBe("林工")
  expect(readonlyFields[1].element.value).toMatch(/\d{4}/)
  expect(readonlyFields.every(field => field.element.disabled)).toBe(true)
  const select = page.findAllComponents({ name: "ElSelect" })[1]
  expect(select.findAllComponents({ name: "ElOption" }).map(option => option.props("value"))).toEqual(["F.2"])
  select.vm.$emit("update:modelValue", "F.2")
  const file = new File(["原始来源"], "出处.docx")
  const input = page.get("input[type='file']")
  Object.defineProperty(input.element, "files", { value: [file] })
  await input.trigger("change")
  await page.get("input[placeholder='请输入知识单元标题']").setValue("售电量")
  await page.get("textarea").setValue("售电量为 8 亿千瓦时。")
  await page.findAll("button").find(item => item.text().trim() === "保存")!.trigger("click")
  await flushPromises()
  expect(calls.upload).toHaveBeenCalledExactlyOnceWith(file, "常规报告")
  expect(calls.manualEntry).toHaveBeenCalledWith(expect.objectContaining({
    type: "事实知识",
    category_branch: "F.2",
    attachment_id: "d".repeat(64),
    manual_meta: { scope: "福建", dimension: undefined, industry: undefined, entry_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }
  }))
  expect(page.vm.$route.query.tab).toBe("todos")
})

it("手动录入需要核验时进入该文档的校核页", async () => {
  calls.getDocumentPage.mockResolvedValue({ filters: { classifications: [{ code: "F", path: ["事实知识"], level: 1 }] } })
  calls.manualEntry.mockResolvedValue({ id: "d".repeat(64), next_view: "units", review_warning: "正文需要核对" })
  const page = await renderForm("new")
  await page.get("input[placeholder='请输入知识单元标题']").setValue("售电量")
  await page.get("textarea").setValue("数据待核对")
  await page.findAll("button").find(item => item.text().trim() === "保存")!.trigger("click")
  await flushPromises()
  expect(calls.upload).not.toHaveBeenCalled()
  expect(page.vm.$route.query).toMatchObject({ tab: "documents", flow: "upload", documentId: "d".repeat(64), from: "manual" })
})

it("新增上传使用选中的后端类型，并在同一次操作中启动抽取和进入校核", async () => {
  const page = await renderForm("upload")
  const type = page.getComponent({ name: "ElSelect" })
  expect(type.findAllComponents({ name: "ElOption" }).map(option => option.props("value"))).toEqual(["常规报告", "专题报告"])
  expect(type.props("modelValue")).toBe("")
  type.vm.$emit("update:modelValue", "专题报告")
  const file = new File(["原文"], "联调文件.docx")
  const input = page.find("input[type=\"file\"]")
  Object.defineProperty(input.element, "files", { value: [file] })
  await input.trigger("change")
  await page.findAll("button").find(item => item.text() === "上传并智能抽取")!.trigger("click")
  await flushPromises()
  expect(calls.upload).toHaveBeenCalledExactlyOnceWith(file, "专题报告")
  expect(calls.extract).toHaveBeenCalledExactlyOnceWith("d".repeat(64), "intranet")
  expect(calls.upload.mock.invocationCallOrder[0]).toBeLessThan(calls.extract.mock.invocationCallOrder[0])
  expect(calls.getDocument).toHaveBeenCalledWith("d".repeat(64))
  expect(page.find(".step-list .active").text()).toContain("逐条校核入库")
  expect(page.text()).toContain("全部确认")
  expect(page.text()).toContain("完成入库")
})

it("从文档库直接抽取使用已有文档，不重复上传", async () => {
  const id = "d".repeat(64)
  const page = await renderForm("upload", `documentId=${id}&mode=extract`)
  expect(page.find("input[type='file']").exists()).toBe(false)
  expect(page.text()).toContain("真实文档.docx")
  await page.findAll("button").find(item => item.text() === "直接抽取")!.trigger("click")
  await flushPromises()
  expect(calls.upload).not.toHaveBeenCalled()
  expect(calls.extract).toHaveBeenCalledExactlyOnceWith(id, "intranet")
  expect(page.find(".step-list .active").text()).toContain("逐条校核入库")
})

it("重新抽取已入库文档时沿用原文件并保留已发布知识", async () => {
  const id = "d".repeat(64)
  calls.getDocument.mockResolvedValueOnce({ id, filename: "已入库文档.docx", kind: "常规报告", state: "published", count: 1, workflow: { role: "province", library: "山东", author: "甲" }, candidates: [] })
  const page = await renderForm("upload", `documentId=${id}&mode=reextract`)
  await page.findAll("button").find(item => item.text() === "直接抽取")!.trigger("click")
  await flushPromises()
  expect(calls.upload).not.toHaveBeenCalled()
  expect(calls.extract).toHaveBeenCalledExactlyOnceWith(id, "intranet", true, true)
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

it("点击分类只改变列表总数，知识状态须点击搜索后生效", async () => {
  const backend = await import("@/pages/knowledge-base/client/api")
  const load = vi.spyOn(backend, "getKnowledgePage").mockImplementation(async (query) => {
    const filtered = query.review_level === "published"
    const total = query.category_id ? (filtered ? 2 : 46) : (filtered ? 8 : 66)
    return {
      items: [],
      page: 1,
      page_size: Number(query.page_size),
      total,
      has_more: false,
      statistics: { total, category_counts: { F: filtered ? 2 : 46, M: filtered ? 6 : 20 } },
      filters: {
        categories: [{ code: "F", label: "事实知识" }, { code: "M", label: "方法知识" }],
        review_levels: [{ code: "published", label: "已入库" }],
        origins: [],
        visible_libraries: []
      }
    }
  })
  const page = await render()
  const cards = () => page.findAll(".tc-val b").map(card => card.text())
  expect(cards()).toEqual(["66", "46", "20"])
  await page.findAll(".typecard")[1].trigger("click")
  await flushPromises()
  expect(cards()).toEqual(["66", "46", "20"])
  expect(page.getComponent({ name: "ElPagination" }).props("total")).toBe(46)
  load.mockClear()
  page.findAllComponents({ name: "ElSelect" })[1].vm.$emit("update:modelValue", "published")
  const keyword = page.get(".kb-filter-keyword input")
  await flushPromises()
  expect(load).not.toHaveBeenCalled()
  await page.findAll("button").find(button => button.text().trim() === "搜索")!.trigger("click")
  await flushPromises()
  expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ review_level: "published", category_id: undefined, page_size: 1, keyword: "" }))
  expect(cards()).toEqual(["8", "2", "6"])
  expect(page.getComponent({ name: "ElPagination" }).props("total")).toBe(2)
  load.mockClear()
  await keyword.setValue("售电量")
  await keyword.trigger("keyup.enter")
  await flushPromises()
  expect(load).toHaveBeenCalledWith(expect.objectContaining({ keyword: "售电量", review_level: "published" }))
})

it("上传校核在候选卡片内修改，丢弃直接办理并显示撤销", async () => {
  const id = "d".repeat(64)
  const backend = await import("@/pages/knowledge-base/client/api")
  const discard = vi.spyOn(backend, "reviewCandidate").mockResolvedValue({ status: "pending", discarded: true, history: [] })
  const candidate = { id: "c01", version: "v01", subject: "售电量", relation: "同比", object: "增长 5%", kind: "observation", stage: "province", available_actions: ["revise", "discard"], decision: { status: "pending" }, evidence: [] }
  const document = { id, filename: "校核.docx", kind: "常规报告", state: "review", count: 1, workflow: { role: "province", library: "山东", author: "甲" }, candidates: [candidate] }
  calls.getDocument.mockResolvedValue(document)
  const page = await renderForm("upload", `documentId=${id}`)
  const card = page.get("article.client-card")
  await card.findAll("button").find(button => button.text() === "修改")!.trigger("click")
  expect(card.get("textarea").element.value).toBe("增长 5%")
  await card.findAll("button").find(button => button.text() === "取消")!.trigger("click")
  calls.getDocument.mockResolvedValueOnce(document).mockResolvedValueOnce({
    ...document,
    candidates: [{ ...candidate, available_actions: ["restore"], decision: { status: "pending", discarded: true } }]
  })
  await card.findAll("button").find(button => button.text() === "丢弃")!.trigger("click")
  await flushPromises()
  expect(discard).toHaveBeenCalledWith(id, { candidate: "c01", version: "v01", decision: "discard" })
  expect(card.text()).toContain("已丢弃")
  expect(card.text()).toContain("撤销")
})

it("待办按原型阶段展示按钮，待认可不会出现丢弃或通用修改", async () => {
  const backend = await import("@/pages/knowledge-base/client/api")
  vi.spyOn(backend, "getTodoPage").mockResolvedValue({
    items: [
      { id: "held", category: "candidate", source_id: "doc01", title: "待核验条目", task_label: "待认可", available_actions: ["revise", "discard"] },
      { id: "recognize", category: "candidate", source_id: "doc02", title: "待认可条目", task_label: "待认可", available_actions: ["recognize", "rejected", "revise"], action_labels: { recognize: "其它名称", rejected: "驳回" } },
      { id: "city", category: "candidate", source_id: "doc03", title: "地市条目", task_label: "待地市确认", available_actions: ["confirm", "discard", "revise"] },
      { id: "returned", category: "candidate", source_id: "doc04", title: "退回条目", task_label: "退回修改", available_actions: ["revise"] }
    ],
    page: 1,
    page_size: 10,
    total: 4,
    has_more: false
  })
  const page = await render("todos")
  const buttons = page.findAll(".todo-actions").map(group => group.findAll("button").map(button => button.text()))
  expect(buttons).toEqual([[], ["退回修改", "认可"], ["丢弃", "确认"], ["稍后修改", "修改并重新提交"]])
})
