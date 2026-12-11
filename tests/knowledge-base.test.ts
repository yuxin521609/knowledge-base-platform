import type { KnowledgeUnit } from "../src/pages/knowledge-base/types"
import { flushPromises, mount } from "@vue/test-utils"
import { ElMessageBox } from "element-plus"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"
import { nextTick } from "vue"
import { createMemoryHistory, createRouter } from "vue-router"

beforeEach(() => {
  vi.spyOn(ElMessageBox, "confirm").mockResolvedValue("confirm" as never)
})

afterEach(() => {
  vi.restoreAllMocks()
})

function testRouter() {
  return createRouter({ history: createMemoryHistory(), routes: [
    { path: "/knowledge-base", component: { template: "<div />" } },
    { path: "/knowledge-base/new", component: { template: "<div />" } },
    { path: "/knowledge-base/upload", component: { template: "<div />" } }
  ] })
}

beforeAll(() => {
  localStorage.removeItem("knowledge-base-mock-v1")
  sessionStorage.removeItem("knowledge-base-mock-sync-result")
})

it("mock 模式保留五个 Tab，运营和问答可用", async () => {
  const { default: KnowledgeBase } = await import("../src/pages/knowledge-base/index.vue")
  const { default: QaTab } = await import("../src/pages/knowledge-base/components/QaTab.vue")
  const router = testRouter()
  await router.push("/knowledge-base")
  const wrapper = mount(KnowledgeBase, { global: { plugins: [router] } })
  await flushPromises()
  for (const label of ["智能问答", "知识", "文档库", "待办", "运营"]) expect(wrapper.text()).toContain(label)
  expect(wrapper.findAll(".tab-placeholder")).toHaveLength(0)
  await router.push("/knowledge-base?tab=qa")
  await flushPromises()
  expect(wrapper.findComponent(QaTab).exists()).toBe(true)
  await router.push("/knowledge-base?tab=operations")
  await flushPromises()
  expect(wrapper.findAll(".tab-placeholder")).toHaveLength(0)
  expect(wrapper.find(".operations-page").exists()).toBe(true)
  expect(wrapper.text()).toContain("知识怎么流转")
  wrapper.unmount()
}, 30000)

it("热点问题随机展示 4 条，换一换不重新请求", async () => {
  const api = await import("../src/pages/knowledge-base/api")
  const { default: QaTab } = await import("../src/pages/knowledge-base/components/QaTab.vue")
  const getSamples = vi.spyOn(api, "getSampleQuestions")
  const wrapper = mount(QaTab, { props: { role: "fj" } })
  await flushPromises()
  expect(getSamples).toHaveBeenCalledTimes(1)
  expect(wrapper.findAll(".qa-sample")).toHaveLength(4)
  await wrapper.find(".qa-shuffle").trigger("click")
  expect(getSamples).toHaveBeenCalledTimes(1)
  expect(wrapper.findAll(".qa-sample")).toHaveLength(4)
  wrapper.unmount()
})

it("从新增知识进入经验成果库时保留来源筛选", async () => {
  const { default: KnowledgeBase } = await import("../src/pages/knowledge-base/index.vue")
  const { default: DocumentsTab } = await import("../src/pages/knowledge-base/components/DocumentsTab.vue")
  const router = testRouter()
  await router.push("/knowledge-base?tab=documents&source=experience")
  const wrapper = mount(KnowledgeBase, { global: { plugins: [router] } })
  await flushPromises()
  expect(router.currentRoute.value.query.source).toBe("experience")
  expect(wrapper.findComponent(DocumentsTab).exists()).toBe(true)
  wrapper.unmount()
}, 15000)

it("知识流转、跨省授权、文档抽取和问答引用共用同一份 Mock 数据", async () => {
  const mock = await import("../src/pages/knowledge-base/mock")

  const cityUnit = (await mock.getKnowledgeUnitApi("Z2", "qz")).data
  expect(cityUnit.actions).toContain("confirm-city")
  expect(cityUnit.actions).toContain("discard-city")
  await mock.runKnowledgeActionApi({ id: "Z2", role: "qz", action: "confirm-city" })
  await mock.runKnowledgeActionApi({ id: "Z2", role: "qz", action: "submit-province" })
  expect((await mock.getTodosApi("fj")).data.some(task => task.sourceId === "Z2")).toBe(true)
  expect((await mock.getKnowledgeUnitsApi({ role: "md" })).data.some(unit => unit.id === "Z2")).toBe(false)
  expect((await mock.getTodosApi("md")).data.some(task => task.sourceId === "Z2")).toBe(false)
  expect(() => mock.runKnowledgeActionApi({ id: "Z2", role: "md", action: "approve-province" })).toThrow("不允许")
  await mock.runKnowledgeActionApi({ id: "Z2", role: "fj", action: "approve-province" })
  expect((await mock.getKnowledgeUnitApi("Z2", "fj")).data.stage).toBe("p")
  expect((await mock.getKnowledgeUnitApi("Z2", "fj")).data.log.at(-1)?.[2]).toBe("省级审核通过")

  const lockedUnit = (await mock.getKnowledgeUnitApi("C1", "md")).data
  expect(lockedUnit.locked).toBe(true)
  expect(lockedUnit.content).toBe("")
  expect(lockedUnit.scope).toBe("")
  expect(lockedUnit.by).toBe("")
  expect(lockedUnit.hit).toBe("")
  expect(lockedUnit.actions).not.toContain("approve-province")
  await mock.runKnowledgeActionApi({ id: "C1", role: "md", action: "request-access" })
  const accessTask = (await mock.getTodosApi("fj")).data.find(task => task.category === "授权申请")
  expect(accessTask).toBeDefined()
  await mock.handleAccessApi({ role: "fj", key: accessTask!.sourceId, granted: true })
  expect((await mock.getKnowledgeUnitApi("C1", "md")).data.content).toContain("纺织用电")
  await mock.runKnowledgeActionApi({ id: "C2", role: "fj", action: "request-access" })
  const rejectedTask = (await mock.getTodosApi("md")).data.find(task => task.category === "授权申请")
  await mock.handleAccessApi({ role: "md", key: rejectedTask!.sourceId, granted: false, reason: "当前不在共享范围" })
  const rejectedUnit = (await mock.getKnowledgeUnitApi("C2", "fj")).data
  expect(rejectedUnit.locked).toBe(true)
  expect(rejectedUnit.accessStatus).toBe("denied")
  expect(rejectedUnit.actions).toContain("request-access")

  const document = (await mock.uploadDocumentApi({ role: "qz", name: "泉州月报.docx", size: "1 MB", type: "常规报告", scene: "月度运行分析", tags: ["月度运行分析"] })).data
  const extracted = (await mock.startExtractionApi(document.id, "qz")).data
  expect(extracted.candidates.length).toBeGreaterThan(0)
  await mock.reviewCandidateApi({ documentId: document.id, candidateId: extracted.candidates[0].id, role: "qz", action: "confirm" })
  expect(() => mock.reviewCandidateApi({ documentId: document.id, candidateId: extracted.candidates[1].id, role: "qz", action: "discard" })).toThrow("丢弃候选知识时请填写原因")
  const reviewed = (await mock.reviewCandidateApi({ documentId: document.id, candidateId: extracted.candidates[1].id, role: "qz", action: "discard", reason: "与已有知识重复" })).data
  expect(reviewed.candidates[1].discardReason).toBe("与已有知识重复")
  expect((await mock.completeExtractionApi(document.id, "qz")).data).toBe(1)
  expect((await mock.getDocumentsApi({ role: "qz" })).data.find(item => item.id === document.id)?.status).toBe("已抽取")
  expect((await mock.getKnowledgeUnitsApi({ role: "qz", keyword: extracted.candidates[0].title })).data.some(unit => unit.how === "文档抽取")).toBe(true)
  expect(() => mock.completeExtractionApi(document.id, "qz")).toThrow("不在校核阶段")

  const before = (await mock.getKnowledgeUnitApi("Q1", "fj")).data.cites
  const qa = (await mock.askQuestionApi("美国加征关税对福建用电影响多大？", "fj")).data
  expect(qa.kind).toBe("similar")
  await mock.runQaActionApi({ role: "fj", question: qa.question, action: "adopt", unitId: "Q1" })
  expect((await mock.getKnowledgeUnitApi("Q1", "fj")).data.cites).toBe(before + 1)

  const referenceBefore = (await mock.getKnowledgeUnitApi("F1", "fj")).data.cites
  await mock.runQaActionApi({ role: "fj", question: "福建10月用电增速为什么回落？", action: "good", referenceIds: ["F1", "C1"] })
  expect((await mock.getKnowledgeUnitApi("F1", "fj")).data.cites).toBe(referenceBefore + 1)

  await mock.runQaActionApi({ role: "fj", question: "新增问题", action: "delegate", assignee: "ex" })
  const supplement = (await mock.getTodosApi("ex")).data.find(task => task.category === "问答补充")
  expect(supplement).toBeDefined()
  await mock.completeSupplementApi({ id: supplement!.id, role: "ex", content: "依据专家复核，建议补充月度数据。" })
  expect((await mock.getTodosApi("ex")).data.some(task => task.id === supplement!.id)).toBe(false)
  expect((await mock.getTodosApi("fj")).data.find(task => task.id === supplement!.id)?.status).toBe("待提问人确认")
  await mock.confirmSupplementApi({ id: supplement!.id, role: "fj", content: "依据专家复核，建议补充月度数据。" })
  expect((await mock.getKnowledgeUnitsApi({ role: "ex", keyword: "新增问题" })).data[0].type).toBe("问答对")
  expect(() => mock.runKnowledgeActionApi({ id: "Q4", role: "ex", action: "certify" })).toThrow("请填写处理意见")
  await mock.runKnowledgeActionApi({ id: "Q4", role: "ex", action: "certify", reason: "建议补充行业对照区间" })
  expect((await mock.getKnowledgeUnitApi("Q4", "ex")).data.lv).toBe(2)
})

it("待办按钮按原型完成省级加急认证、专家反馈和总部试用", async () => {
  const mock = await import("../src/pages/knowledge-base/mock")
  const { default: TodosTab } = await import("../src/pages/knowledge-base/components/TodosTab.vue")
  const province = mount(TodosTab, { props: { role: "fj" }, attachTo: document.body })
  await flushPromises()
  const cityTask = province.findAll(".todo-card").find(row => row.text().includes("晋江鞋服企业春节后复工偏慢"))!
  expect(cityTask.find(".todo-kind").text()).toBe("地市提交")
  expect(cityTask.find(".todo-kind").classes()).toContain("todo-kind--green")
  expect(cityTask.find(".todo-title").text()).toContain("泉州市：")
  expect(cityTask.find(".todo-status").text()).toBe("待省审核")
  expect(province.findAll(".todo-status").some(status => status.text() === "待认可")).toBe(true)
  expect(cityTask.find(".todo-meta").text()).toContain("出处")
  expect(cityTask.text()).toContain("贡献")
  expect(cityTask.findAll(".todo-actions button").map(button => button.text())).toEqual(["退回地市", "通过并提请专家认证", "通过，入省级库"])
  expect(cityTask.text()).toContain("通过，入省级库")
  const tagTask = province.findAll(".todo-card").find(row => row.text().includes("鞋服出口"))!
  expect(tagTask.find(".todo-kind").classes()).toContain("todo-kind--orange")
  expect(tagTask.findAll(".todo-actions button").map(button => button.text())).toEqual(["合并到已有标签", "确认为本省标签"])
  await cityTask.findAll("button").find(button => button.text() === "通过并提请专家认证")!.trigger("click")
  await flushPromises()
  ;(document.querySelector(".expert-choices button") as HTMLButtonElement).click()
  await nextTick()
  ;(document.querySelector(".expert-choices")?.closest(".el-dialog")?.querySelector(".el-dialog__footer .el-button--primary") as HTMLButtonElement).click()
  await flushPromises()
  expect((await mock.getKnowledgeUnitApi("Z1", "fj")).data.stage).toBe("p")
  province.unmount()

  const expert = mount(TodosTab, { props: { role: "ex" } })
  await flushPromises()
  const expertTask = expert.findAll(".todo-card").find(row => row.text().includes("晋江鞋服企业春节后复工偏慢"))!
  expect(expertTask.text()).toContain("认证通过")
  await expertTask.findAll("button").find(button => button.text() === "提修改意见")!.trigger("click")
  await flushPromises()
  const prompt = document.querySelector(".el-message-box__input input") as HTMLInputElement
  prompt.value = "请补充证据或修正参数区间"
  prompt.dispatchEvent(new Event("input", { bubbles: true }))
  ;(document.querySelector(".el-message-box__btns .el-button--primary") as HTMLButtonElement).click()
  await flushPromises()
  expect((await mock.getKnowledgeUnitApi("Z1", "qz")).data.actions).toContain("revise-return")
  expect((await mock.getTodosApi("qz")).data.find(task => task.sourceId === "Z1")?.note).toContain("请补充证据或修正参数区间")
  expert.unmount()

  await mock.runKnowledgeActionApi({ id: "Z3", role: "md", action: "reject-city", reason: "请补充样本期和适用旗县" })
  const returned = (await mock.getKnowledgeUnitApi("Z3", "cf")).data
  expect(returned.stage).toBe("c0")
  expect(returned.lv).toBe(1)
  expect(returned.returnReason).toBe("请补充样本期和适用旗县")
  expect(returned.actions).toContain("revise-return")
  await mock.runKnowledgeActionApi({ id: "Z3", role: "cf", action: "revise-return", reason: `${returned.content}\n已补充样本期和适用旗县` })
  expect((await mock.getKnowledgeUnitApi("Z3", "cf")).data.actions).toContain("submit-province")

  const headquarters = mount(TodosTab, { props: { role: "hq" } })
  await flushPromises()
  const shareTask = headquarters.findAll(".todo-card").find(row => row.text().includes("赤峰农排 2026-05 预测偏低复盘"))!
  await shareTask.findAll("button").find(button => button.text() === "先在 2 个同类省试用")!.trigger("click")
  await flushPromises()
  const trial = (await mock.getKnowledgeUnitApi("C2", "hq")).data
  expect(trial.trial).toBe(true)
  expect(trial.scope).toContain("试用：吉林、黑龙江")
  headquarters.unmount()
}, 40000)

it("知识列表展示详情和流转记录，新增知识进入独立页面", async () => {
  const { default: UnitsTab } = await import("../src/pages/knowledge-base/components/UnitsTab.vue")
  const router = testRouter()
  await router.push("/knowledge-base")
  const wrapper = mount(UnitsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()

  const card = wrapper.findAll(".kb-list .kb-unit").find(item => item.text().includes("2026 年 10 月福建全社会用电同比"))!
  const listHeading = wrapper.find(".kb-sec--list .kb-sec-hd")
  expect(listHeading.text()).not.toContain("序号")
  expect(listHeading.text()).not.toContain("引用 / 命中")
  expect(listHeading.text()).toContain("知识列表")
  expect(card.find(".kb-ucites").text()).toContain("被引用")
  expect(card.find(".kb-ribbon").text()).toBe("后验验证")
  const statuses = wrapper.findAll(".kb-uflow .unit-flow-step")
  expect(statuses.some(item => item.text() === "后验验证" && item.attributes("data-state") === "done")).toBe(true)
  expect(statuses.some(item => item.text() === "申请共享" && item.attributes("data-state") === "current")).toBe(true)
  expect(statuses.some(item => item.text() === "专家认证" && item.attributes("data-state") === "current")).toBe(true)
  expect(card.find(".kb-umain").exists()).toBe(true)
  expect(card.find(".kb-ucontent").text()).toContain("较 9 月回落")
  expect(card.find(".unit-library").text()).toContain("福建库（本省）")
  expect(card.find(".kb-ubody").text()).toContain("入库时间")
  expect(card.find(".kb-ubody").text()).toContain("福建 林工")
  expect(card.find(".summary-detail-action").exists()).toBe(false)
  expect(card.find(".kb-uflow").text()).toContain("后验验证")
  expect(card.find(".unit-log").exists()).toBe(false)
  await card.find(".kb-log-toggle").trigger("click")
  expect(card.find(".unit-log").text()).toContain("2026-02")

  await wrapper.findAll("button").find(button => button.text().includes("新增知识"))!.trigger("click")
  await flushPromises()
  expect(router.currentRoute.value.path).toBe("/knowledge-base/new")
  wrapper.unmount()
}, 15000)

it("知识下拉筛选按知识来源和知识状态缩小列表，重置恢复", async () => {
  const { default: UnitsTab } = await import("../src/pages/knowledge-base/components/UnitsTab.vue")
  const router = testRouter()
  await router.push("/knowledge-base")
  const wrapper = mount(UnitsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()

  const selects = wrapper.findAllComponents({ name: "ElSelect" })
  selects[2].vm.$emit("update:modelValue", "直接录入")
  await wrapper.findAll(".kb-filter-actions button").find(button => button.text() === "搜索")!.trigger("click")
  await flushPromises()
  expect(wrapper.findAll(".kb-list .unit-source").length).toBeGreaterThan(0)
  expect(wrapper.findAll(".kb-list .unit-source").every(item => item.text() === "直接录入")).toBe(true)

  selects[1].vm.$emit("update:modelValue", "省公司认可")
  await wrapper.findAll(".kb-filter-actions button").find(button => button.text() === "搜索")!.trigger("click")
  await flushPromises()
  expect(wrapper.findAll(".kb-list .kb-ribbon").length).toBeGreaterThan(0)
  expect(wrapper.findAll(".kb-list .kb-ribbon").every(item => item.text() === "省公司认可")).toBe(true)
  await wrapper.findAll(".kb-filter-actions button").find(button => button.text() === "重置")!.trigger("click")
  await flushPromises()
  expect(wrapper.findAll(".kb-list .kb-unit")).toHaveLength(10)
  wrapper.unmount()
}, 15000)

it("独立新增知识页面按类型录入并保存", async () => {
  const { default: NewKnowledge } = await import("../src/pages/knowledge-base/new.vue")
  const mock = await import("../src/pages/knowledge-base/mock")
  const router = testRouter()
  await router.push("/knowledge-base/new")
  const wrapper = mount(NewKnowledge, { global: { plugins: [router] } })
  await flushPromises()
  expect(wrapper.findAll(".entry-card")).toHaveLength(3)
  await wrapper.findAll(".entry-card")[1].trigger("click")
  await wrapper.findAll("button").find(button => button.text() === "事实结论")!.trigger("click")
  const inputs = wrapper.findAll(".manual-card input")
  await inputs[2].setValue("工业用电同比 −2.5%")
  await inputs[3].setValue("泉州工业用电回落")
  await wrapper.findAll("button").find(button => button.text() === "保存")!.trigger("click")
  await flushPromises()

  expect(router.currentRoute.value.query.tab).toBe("units")
  const created = (await mock.getKnowledgeUnitsApi({ role: "fj", keyword: "泉州工业用电回落" })).data[0]
  expect(created.lv).toBe(1)
  expect(created.log.map(entry => entry[2])).toContain("本单位认可")
  wrapper.unmount()
}, 15000)

it("其他模块可直接跳转到指定知识类型的录入表单", async () => {
  const { default: NewKnowledge } = await import("../src/pages/knowledge-base/new.vue")
  const router = testRouter()
  await router.push("/knowledge-base/new?mode=manual&type=研判案例")
  const wrapper = mount(NewKnowledge, { global: { plugins: [router] } })
  await flushPromises()
  expect(wrapper.find(".manual-card").text()).toContain("现象")
  expect(wrapper.find(".manual-card").text()).toContain("证据")
  wrapper.unmount()
})

it("新增与上传页面的返回按钮回到对应入口", async () => {
  const { default: NewKnowledge } = await import("../src/pages/knowledge-base/new.vue")
  const { default: UploadDocument } = await import("../src/pages/knowledge-base/upload.vue")
  const router = testRouter()
  await router.push("/knowledge-base/new")
  const newPage = mount(NewKnowledge, { global: { plugins: [router] } })
  await newPage.find(".flow-back").trigger("click")
  await flushPromises()
  expect(router.currentRoute.value.query.tab).toBe("units")
  newPage.unmount()

  await router.push("/knowledge-base/upload?from=new")
  const uploadPage = mount(UploadDocument, { global: { plugins: [router] } })
  await uploadPage.find(".flow-back").trigger("click")
  await flushPromises()
  expect(router.currentRoute.value.path).toBe("/knowledge-base/new")
  uploadPage.unmount()
}, 15000)

it("文档库入口跳转到同一上传页面", async () => {
  const { default: DocumentsTab } = await import("../src/pages/knowledge-base/components/DocumentsTab.vue")
  const router = testRouter()
  await router.push("/knowledge-base")
  const wrapper = mount(DocumentsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()
  await wrapper.findAll("button").find(button => button.text().includes("上传文档"))!.trigger("click")
  await flushPromises()
  expect(router.currentRoute.value.path).toBe("/knowledge-base/upload")
  expect(wrapper.find(".el-dialog").exists()).toBe(false)
  wrapper.unmount()
}, 15000)

it("文档库按每页 10 份请求，翻页只展示对应页", async () => {
  const { getDocuments } = await import("../src/pages/knowledge-base/api")
  const firstPage = (await getDocuments({ role: "fj", page: 1, pageSize: 10 })).data
  const secondPage = (await getDocuments({ role: "fj", page: 2, pageSize: 10 })).data
  expect(firstPage.items).toHaveLength(10)
  expect(secondPage.items[0].id).not.toBe(firstPage.items[0].id)

  const { default: DocumentsTab } = await import("../src/pages/knowledge-base/components/DocumentsTab.vue")
  const router = testRouter()
  await router.push("/knowledge-base")
  const wrapper = mount(DocumentsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()
  expect(wrapper.findAll(".document-name")).toHaveLength(10)
  await wrapper.find(".document-pagination .btn-next").trigger("click")
  await flushPromises()
  expect(wrapper.findAll(".document-name")).toHaveLength(secondPage.items.length)
  expect(wrapper.find(".document-name").text()).toContain(secondPage.items[0].name)
  await wrapper.find(".documents-table tbody tr td").trigger("click")
  expect(wrapper.findComponent({ name: "ElDialog" }).props("modelValue")).toBe(true)
  wrapper.unmount()
}, 30000)

it("知识、文档库、待办统一显示完整分页并按每页条数重新请求", async () => {
  const { getDocuments, getTodos } = await import("../src/pages/knowledge-base/api")
  const { default: UnitsTab } = await import("../src/pages/knowledge-base/components/UnitsTab.vue")
  const { default: DocumentsTab } = await import("../src/pages/knowledge-base/components/DocumentsTab.vue")
  const { default: TodosTab } = await import("../src/pages/knowledge-base/components/TodosTab.vue")
  const router = testRouter()
  await router.push("/knowledge-base")

  const units = mount(UnitsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()
  const unitPager = units.findComponent({ name: "ElPagination" })
  expect(unitPager.props("layout")).toBe("total, prev, pager, next, sizes, jumper")
  unitPager.vm.$emit("size-change", 20)
  await flushPromises()
  expect(unitPager.props("pageSize")).toBe(20)
  expect(units.findAll(".kb-unit").length).toBeGreaterThan(10)
  units.unmount()

  const documents = mount(DocumentsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()
  const documentPager = documents.findComponent({ name: "ElPagination" })
  expect(documentPager.props("layout")).toBe("total, prev, pager, next, sizes, jumper")
  documentPager.vm.$emit("size-change", 20)
  await flushPromises()
  expect(documents.findAll(".document-name")).toHaveLength((await getDocuments({ role: "fj", page: 1, pageSize: 20 })).data.items.length)
  documents.unmount()

  const todos = mount(TodosTab, { props: { role: "fj" } })
  await flushPromises()
  const todoPager = todos.findComponent({ name: "ElPagination" })
  expect(todoPager.exists()).toBe(true)
  expect(todos.find(".todo-pagination .el-pagination__total").exists()).toBe(true)
  expect(todoPager.props("layout")).toBe("total, prev, pager, next, sizes, jumper")
  todoPager.vm.$emit("size-change", 20)
  await flushPromises()
  expect(todoPager.props("pageSize")).toBe(20)
  expect((await getTodos("fj", 1, 20)).data.pageSize).toBe(20)
  expect((await getTodos("fj", 1, 50)).data.pageSize).toBe(50)
  todos.unmount()
}, 30000)

it("文档库展示统计概览和文档详情，并可同步新发布成果", async () => {
  const { default: DocumentsTab } = await import("../src/pages/knowledge-base/components/DocumentsTab.vue")
  const router = testRouter()
  await router.push("/knowledge-base")
  const wrapper = mount(DocumentsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()

  expect(wrapper.find(".module-heading").text()).toContain("文档库")
  expect(wrapper.findAll(".document-stat")).toHaveLength(3)
  expect(wrapper.find(".document-stats").text()).toContain("已同步成果")
  expect(wrapper.find(".document-size").exists()).toBe(true)
  await wrapper.findAll(".heading-actions button").find(button => button.text() === "同步成果")!.trigger("click")
  await flushPromises()
  expect(wrapper.find(".sync-result").text()).toContain("已同步 3 份新发布成果")
  expect(wrapper.text()).toContain("待抽取")

  const restored = mount(DocumentsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()
  expect(restored.find(".sync-result").text()).toContain("已同步 3 份新发布成果")
  restored.unmount()

  wrapper.findAllComponents({ name: "ElSelect" })[1].vm.$emit("update:modelValue", "经验成果库")
  await wrapper.findAll(".document-filter-actions button").find(button => button.text() === "搜索")!.trigger("click")
  await flushPromises()
  const sources = wrapper.findAll(".source-tag")
  expect(sources.length).toBeGreaterThan(0)
  expect(sources.every(source => source.text() === "成果库")).toBe(true)
  wrapper.unmount()
}, 30000)

it("独立上传页面完成抽取、逐条校核和入库", async () => {
  const { default: UploadDocument } = await import("../src/pages/knowledge-base/upload.vue")
  const router = testRouter()
  await router.push("/knowledge-base/upload")
  const wrapper = mount(UploadDocument, { global: { plugins: [router] } })
  await flushPromises()
  expect(wrapper.find(".el-dialog").exists()).toBe(false)

  await wrapper.findAll("button").find(button => button.text() === "上传并智能抽取")!.trigger("click")
  await flushPromises()
  await vi.waitFor(() => expect(wrapper.findAll(".candidate-card").length).toBeGreaterThan(0), { timeout: 4000 })
  expect(wrapper.text()).toContain("当前为演示候选")
  await wrapper.findAll(".candidate-card button").find(button => button.text() === "确认")!.trigger("click")
  await flushPromises()
  await wrapper.findAll("button").find(button => button.text() === "完成入库")!.trigger("click")
  await flushPromises()
  expect(router.currentRoute.value.query.tab).toBe("units")
  wrapper.unmount()
}, 30000)

it("已有文档可直达逐条校核页面", async () => {
  const { default: UploadDocument } = await import("../src/pages/knowledge-base/upload.vue")
  const mock = await import("../src/pages/knowledge-base/mock")
  const doc = (await mock.uploadDocumentApi({ role: "fj", name: "待校核月报.docx", size: "1 MB", type: "常规报告", scene: "月度运行分析", tags: ["月度运行分析"] })).data
  await mock.startExtractionApi(doc.id, "fj")
  const router = testRouter()
  await router.push(`/knowledge-base/upload?documentId=${doc.id}`)
  const wrapper = mount(UploadDocument, { global: { plugins: [router] } })
  await flushPromises()

  expect(wrapper.text()).toContain("待校核月报.docx")
  expect(wrapper.findAll(".candidate-card").length).toBeGreaterThan(0)
  expect(wrapper.find(".el-dialog").exists()).toBe(false)
  wrapper.unmount()
}, 15000)

it("知识卡片入口打开独立共享弹框，取消不提交，确认后共享", async () => {
  const api = await import("../src/pages/knowledge-base/api")
  const { default: UnitsTab } = await import("../src/pages/knowledge-base/components/UnitsTab.vue")
  const mock = await import("../src/pages/knowledge-base/mock")
  const router = testRouter()
  await router.push("/knowledge-base")
  const wrapper = mount(UnitsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()

  const card = wrapper.findAll(".kb-list .kb-unit").find(item => item.text().includes("台风过境用电"))!
  const send = vi.spyOn(api, "runKnowledgeAction")
  await card.findAll(".kb-uacts button").find(button => button.text() === "申请全网共享")!.trigger("click")
  await flushPromises()
  const dialog = wrapper.findComponent({ name: "ElDialog" })
  expect(dialog.props("modelValue")).toBe(true)
  expect(card.find(".kb-umain").exists()).toBe(true)
  expect(wrapper.find(".share-panel").exists()).toBe(false)
  const share = document.querySelector(".share-dialog")!
  expect(share.closest(".kb-list")).toBeNull()
  expect(share.querySelector(".share-target")?.textContent).toContain("台风过境用电")
  const buttons = () => Array.from(share.querySelectorAll<HTMLButtonElement>("button"))
  buttons().find(button => button.textContent?.trim() === "取消")!.click()
  await flushPromises()
  expect(dialog.props("modelValue")).toBe(false)
  expect(send).not.toHaveBeenCalled()

  await card.findAll(".kb-uacts button").find(button => button.text() === "申请全网共享")!.trigger("click")
  await flushPromises()
  expect(dialog.props("modelValue")).toBe(true)
  vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce("cancel")
  buttons().find(button => button.textContent?.trim() === "提交总部审核")!.click()
  await flushPromises()
  expect(send).not.toHaveBeenCalled()
  expect(dialog.props("modelValue")).toBe(true)
  buttons().find(button => button.textContent?.trim() === "提交总部审核")!.click()
  await flushPromises()

  expect(send).toHaveBeenCalledExactlyOnceWith({ id: "A2", role: "fj", action: "request-share", shareScope: "全网" })
  expect(dialog.props("modelValue")).toBe(false)
  const unit = (await mock.getKnowledgeUnitApi("A2", "fj")).data
  expect(unit.stage).toBe("s")
  expect(unit.shareScope).toBe("全网")
  wrapper.unmount()
}, 15000)

it("共享弹框校验省份和必选确认项，提交选定范围", async () => {
  const api = await import("../src/pages/knowledge-base/api")
  const mock = await import("../src/pages/knowledge-base/mock")
  const { default: UnitsTab } = await import("../src/pages/knowledge-base/components/UnitsTab.vue")
  const unit = (await mock.createKnowledgeUnitApi({ role: "fj", type: "研判案例", title: "指定省份共享样例", content: "测试内容", src: "人工录入", scope: "福建" })).data
  await mock.runKnowledgeActionApi({ id: unit.id, role: "fj", action: "request-expert" })
  await mock.runKnowledgeActionApi({ id: unit.id, role: "ex", action: "certify", reason: "专家确认通过" })
  await mock.runKnowledgeActionApi({ id: unit.id, role: "fj", action: "accept-expert" })
  await mock.runKnowledgeActionApi({ id: unit.id, role: "fj", action: "verify", reason: "已完成后验验证" })
  const router = testRouter()
  await router.push("/knowledge-base")
  const wrapper = mount(UnitsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()
  const card = wrapper.find(`article[data-id="${unit.id}"]`)
  await card.findAll("button").find(button => button.text() === "申请全网共享")!.trigger("click")
  await flushPromises()
  const share = document.querySelector(".share-dialog")!
  const buttons = () => Array.from(share.querySelectorAll<HTMLButtonElement>("button"))
  buttons().find(button => button.textContent?.trim() === "指定省份")!.click()
  await nextTick()
  const send = vi.spyOn(api, "runKnowledgeAction")
  const submit = buttons().find(button => button.textContent?.trim() === "提交总部审核")!
  submit.click()
  await flushPromises()
  expect(send).not.toHaveBeenCalled()
  expect(ElMessageBox.confirm).not.toHaveBeenCalled()

  wrapper.findComponent({ name: "ElCheckboxGroup" }).vm.$emit("update:modelValue", ["浙江", "江苏"])
  const keepLocal = wrapper.findAllComponents({ name: "ElCheckbox" }).find(checkbox => checkbox.text().includes("保留本省版本"))!
  keepLocal.vm.$emit("update:modelValue", false)
  await nextTick()
  submit.click()
  await flushPromises()
  expect(send).not.toHaveBeenCalled()
  expect(ElMessageBox.confirm).not.toHaveBeenCalled()
  keepLocal.vm.$emit("update:modelValue", true)
  await nextTick()
  vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce("cancel")
  submit.click()
  await flushPromises()
  expect(send).not.toHaveBeenCalled()
  expect(share.querySelector(".selected-provinces")?.textContent).toContain("浙江、江苏")
  submit.click()
  await flushPromises()
  expect(send).toHaveBeenCalledExactlyOnceWith({ id: unit.id, role: "fj", action: "request-share", shareScope: "指定省份：浙江、江苏" })
  expect(wrapper.findComponent({ name: "ElDialog" }).props("modelValue")).toBe(false)
  wrapper.unmount()
}, 15000)

it("知识列表每页 10 条，切页请求下一页并在切换分类时重置", async () => {
  const { getKnowledgeUnits } = await import("../src/pages/knowledge-base/api")
  const firstPage = (await getKnowledgeUnits({ role: "fj", page: 1, pageSize: 10 })).data
  const secondPage = (await getKnowledgeUnits({ role: "fj", page: 2, pageSize: 10 })).data
  expect(firstPage.items).toHaveLength(10)
  expect(secondPage.page).toBe(2)
  expect(secondPage.items[0].id).not.toBe(firstPage.items[0].id)

  const { default: UnitsTab } = await import("../src/pages/knowledge-base/components/UnitsTab.vue")
  const router = testRouter()
  await router.push("/knowledge-base")
  const wrapper = mount(UnitsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()
  expect(wrapper.findAll(".kb-list .kb-unit")).toHaveLength(10)

  await wrapper.find(".unit-pagination .btn-next").trigger("click")
  await flushPromises()
  expect(wrapper.findAll(".kb-list .kb-unit")).toHaveLength(10)
  expect(wrapper.find(".kb-list .kb-unit").attributes("data-id")).toBe(secondPage.items[0].id)

  await wrapper.findAll(".typecard").find(button => button.text().includes("事实知识"))!.trigger("click")
  await wrapper.findAll(".typecard").find(button => button.text().includes("全部"))!.trigger("click")
  await flushPromises()
  expect(wrapper.findAll(".kb-list .kb-unit")).toHaveLength(10)
  wrapper.unmount()
}, 15000)

it("生成回答的参考条目可选择，业务补充独立填写并转给他人", async () => {
  const { default: QaTab } = await import("../src/pages/knowledge-base/components/QaTab.vue")
  const mock = await import("../src/pages/knowledge-base/mock")
  const question = "美国加征关税对福建用电影响多大？"
  const points = (await mock.askQuestionApi(question, "fj")).data.answer!.points
  const wrapper = mount(QaTab, { props: { role: "fj" } })
  await flushPromises()

  await wrapper.find(".qa-inputbox input").setValue(question)
  await wrapper.findAll("button").find(button => button.text() === "提问")!.trigger("click")
  await flushPromises()
  await wrapper.findAll("button").find(button => button.text() === "不适用")!.trigger("click")
  const input = wrapper.find(".answer-edit textarea")
  const checks = wrapper.findAll(".answer-point input[type='checkbox']")
  expect(checks.every(check => (check.element as HTMLInputElement).checked)).toBe(true)
  expect((input.element as HTMLTextAreaElement).value).toBe("")
  await input.setValue("请核实最新业务口径")
  await checks[1].setValue(false)
  expect((input.element as HTMLTextAreaElement).value).toBe("请核实最新业务口径")
  expect(wrapper.find(".answer-edit").text()).not.toContain("确认，入库为问答对")
  await wrapper.findAll(".answer-edit button").find(button => button.text() === "转给他人补充")!.trigger("click")
  expect(wrapper.find(".supplement-panel").text()).toContain(points[0][0])
  expect(wrapper.findAll(".supplement-point")[1].find("span").text()).toBe("")
  expect(wrapper.findAll(".supplement-panel button").some(button => button.text() === "发给所选人员补充")).toBe(true)
  wrapper.unmount()
}, 15000)

it("依据不足时按新版原型转给补充人，补充后由提问人确认入库", async () => {
  const { default: QaTab } = await import("../src/pages/knowledge-base/components/QaTab.vue")
  const mock = await import("../src/pages/knowledge-base/mock")
  const question = "未收录的专项问题 12345"
  const wrapper = mount(QaTab, { props: { role: "fj" }, attachTo: document.body })
  await flushPromises()
  await wrapper.find(".qa-inputbox input").setValue(question)
  await wrapper.findAll("button").find(button => button.text() === "提问")!.trigger("click")
  await flushPromises()
  expect(wrapper.find(".supplement-panel").exists()).toBe(true)
  await wrapper.find(".supplement-panel textarea").setValue("请核实新增影响及数据口径")
  await wrapper.findAll(".supplement-panel button").find(button => button.text() === "发给所选人员补充")!.trigger("click")
  await flushPromises()

  const task = (await mock.getTodosApi("fj")).data.find(item => item.title.includes(question))!
  expect(task.note).toContain("数据口径")
  await mock.completeSupplementApi({ id: task.id, role: "fj", content: "经业务人员核实，暂无新增影响。" })
  await mock.confirmSupplementApi({ id: task.id, role: "fj", content: "经业务人员核实，暂无新增影响。" })
  const created = (await mock.getKnowledgeUnitsApi({ role: "fj", keyword: question })).data[0]
  expect(created.type).toBe("问答对")
  expect(created.content).toContain("经业务人员核实")
  wrapper.unmount()
}, 15000)

it("选择补充专家支持按组选择、搜索，确认后保留已选人员", async () => {
  const { default: QaTab } = await import("../src/pages/knowledge-base/components/QaTab.vue")
  const wrapper = mount(QaTab, { props: { role: "fj" }, attachTo: document.body })
  await flushPromises()
  await wrapper.find(".qa-inputbox input").setValue("需要专家补充的专项问题")
  await wrapper.findAll("button").find(button => button.text() === "提问")!.trigger("click")
  await flushPromises()
  await wrapper.findAll(".recipient-row button").find(button => button.text() === "选择+")!.trigger("click")
  await flushPromises()
  expect(document.querySelectorAll(".qa-expert-dialog .expert-group")).toHaveLength(4)
  const groups = Array.from(document.querySelectorAll<HTMLButtonElement>(".qa-expert-dialog .expert-group"))
  groups.find(button => button.textContent?.includes("蒙东"))!.click()
  await nextTick()
  expect(document.querySelector(".qa-expert-dialog .expert-selected")?.textContent).toContain("赵高工")
  ;(document.querySelector(".qa-expert-dialog .el-dialog__footer .el-button--primary") as HTMLButtonElement).click()
  await flushPromises()
  expect(wrapper.find(".recipient-row").text()).toContain("蒙东 赵高工")
  await wrapper.findAll(".recipient-row button").find(button => button.text() === "选择+")!.trigger("click")
  await flushPromises()
  expect(document.querySelector(".qa-expert-dialog .expert-selected")?.textContent).toContain("尚未选择专家")
  expect(wrapper.find(".recipient-row").text()).toContain("蒙东 赵高工")
  wrapper.unmount()
}, 15000)

it("新版抽取结果可撤销，农排问题返回多条可分别采用的答案", async () => {
  const mock = await import("../src/pages/knowledge-base/mock")
  const doc = (await mock.uploadDocumentApi({ role: "md", name: "撤销校核示例.pdf", size: "1 MB", type: "常规报告", scene: "农业排灌", tags: ["农业排灌", "沙地井灌"] })).data
  const extracted = (await mock.startExtractionApi(doc.id, "md")).data
  const id = extracted.candidates[0].id
  await mock.reviewCandidateApi({ documentId: doc.id, candidateId: id, role: "md", action: "discard", reason: "需要修改" })
  expect((await mock.reviewCandidateApi({ documentId: doc.id, candidateId: id, role: "md", action: "undo" })).data.candidates[0].status).toBe("pending")
  await mock.reviewCandidateApi({ documentId: doc.id, candidateId: id, role: "md", action: "confirm" })

  const result = (await mock.askQuestionApi("蒙东农排用电为什么比去年早启动？", "md")).data
  expect(result.matchedUnits).toHaveLength(2)
  const second = result.matchedUnits![1]
  const before = second.cites
  await mock.runQaActionApi({ role: "md", question: result.question, action: "adopt", unitId: second.id })
  expect((await mock.getKnowledgeUnitApi(second.id, "md")).data.cites).toBe(before + 1)
})

it("多位补充人各有待办，补充结果由提问人确认后入库", async () => {
  const mock = await import("../src/pages/knowledge-base/mock")
  const question = `多方补充问题 ${Date.now()}`
  await mock.runQaActionApi({ role: "fj", question, action: "delegate", assignees: ["ex", "md"] })
  const expertTask = (await mock.getTodosApi("ex")).data.find(item => item.title.includes(question))!
  const provinceTask = (await mock.getTodosApi("md")).data.find(item => item.title.includes(question))!
  expect(expertTask).toBeDefined()
  expect(provinceTask).toBeDefined()
  await mock.completeSupplementApi({ id: expertTask.id, role: "ex", content: "专家补充的依据与结论" })
  const confirmTask = (await mock.getTodosApi("fj")).data.find(item => item.id === expertTask.id)!
  expect(confirmTask.status).toBe("待提问人确认")
  expect((await mock.getKnowledgeUnitsApi({ role: "fj", keyword: question })).data).toHaveLength(0)
  await mock.confirmSupplementApi({ id: expertTask.id, role: "fj", content: confirmTask.content! })
  expect((await mock.getKnowledgeUnitsApi({ role: "fj", keyword: question })).data[0].type).toBe("问答对")
})

it("分类与标签操作同步到待办、统一分类和上传可选项", async () => {
  const mock = await import("../src/pages/knowledge-base/mock")
  const suffix = Date.now()
  const localTag = `测试场景${suffix}`
  const documentType = `测试报告${suffix}`
  await mock.manageTaxonomyApi({ role: "qz", action: "add-extension", group: "外贸关税", name: localTag })
  expect((await mock.getTodosApi("fj")).data.some(item => item.sourceId === localTag)).toBe(true)
  await mock.manageTaxonomyApi({ role: "fj", action: "confirm-extension", name: localTag })
  await mock.manageTaxonomyApi({ role: "fj", action: "request-unified", name: localTag })
  expect((await mock.getTodosApi("hq")).data.some(item => item.sourceId === localTag)).toBe(true)
  await mock.manageTaxonomyApi({ role: "hq", action: "include-unified", name: localTag })
  expect((await mock.getTaxonomyApi()).data["场景"]).toContain(localTag)
  await mock.manageTaxonomyApi({ role: "fj", action: "request-type", name: documentType })
  expect((await mock.getTodosApi("hq")).data.some(item => item.sourceId === documentType)).toBe(true)
  await mock.manageTaxonomyApi({ role: "hq", action: "approve-type", name: documentType })
  expect((await mock.getTaxonomyApi()).data["文档类型"]).toContain(documentType)
  expect((await mock.getDocumentTypeTemplatesApi()).data[documentType]).toEqual(["研判案例", "事实结论"])
  const doc = (await mock.uploadDocumentApi({ role: "fj", name: `${documentType}.pdf`, size: "1 MB", type: documentType, scene: "外贸关税", tags: [localTag] })).data
  const extracted = (await mock.startExtractionApi(doc.id, "fj")).data
  expect(extracted.candidates.every(item => ["研判案例", "事实结论"].includes(item.type))).toBe(true)
})

it("专家被邀请回复可提交并留存处理状态", async () => {
  const mock = await import("../src/pages/knowledge-base/mock")
  const before = (await mock.getTodosApi("ex")).data.find(item => item.id === "expert-mention")!
  expect(before.actions).toContain("submit-reply")
  await mock.handleExpertMentionApi({ role: "ex", reply: "建议弹性区间为 −0.9 ~ −0.5，并继续跟踪出口订单。" })
  const after = (await mock.getTodosApi("ex")).data.find(item => item.id === "expert-mention")!
  expect(after.status).toContain("−0.9 ~ −0.5")
  expect(after.actions).toHaveLength(0)
})

it("智能问答模糊检索已入库的研判案例，并可引用知识", async () => {
  const mock = await import("../src/pages/knowledge-base/mock")
  const { default: QaTab } = await import("../src/pages/knowledge-base/components/QaTab.vue")
  const suffix = Date.now()
  const unit = (await mock.createKnowledgeUnitApi({ role: "fj", type: "研判案例", title: `模糊检索样例${suffix}`, content: `专属正文${suffix}`, src: "人工录入", scope: "福建" })).data
  const keyword = `检索样例${suffix}`
  expect((await mock.askQuestionApi(keyword, "fj")).data.matchedUnit?.id).toBe(unit.id)
  expect((await mock.askQuestionApi(`专属正文${suffix}`, "md")).data.kind).toBe("none")

  const wrapper = mount(QaTab, { props: { role: "fj" } })
  await flushPromises()
  await wrapper.find(".qa-inputbox input").setValue(keyword)
  await wrapper.findAll("button").find(button => button.text() === "提问")!.trigger("click")
  await flushPromises()
  expect(wrapper.find(".similar-heading").text()).toContain("找到相关知识")
  expect(wrapper.find(".similar-card").text()).toContain(unit.content)
  expect(wrapper.find(".similar-card").text()).toContain("适用，引用知识")
  expect(wrapper.find(".similar-card").text()).toContain("转给他人补充")
  expect(wrapper.find(".similar-card").text()).toContain("不适用")
  expect(wrapper.find(".similar-card").text()).not.toContain("需要修改后采用")
  await wrapper.findAll(".similar-card button").find(button => button.text() === "转给他人补充")!.trigger("click")
  expect(wrapper.find(".supplement-panel").exists()).toBe(true)
  await wrapper.findAll(".similar-card button").find(button => button.text() === "适用，引用知识")!.trigger("click")
  await flushPromises()
  expect((await mock.getKnowledgeUnitApi(unit.id, "fj")).data.cites).toBe(unit.cites + 1)
  expect(wrapper.find(".similar-card").text()).toContain("已引用知识")
  expect(wrapper.find(".supplement-panel").exists()).toBe(false)
  wrapper.unmount()

  const another = mount(QaTab, { props: { role: "fj" } })
  await flushPromises()
  await another.find(".qa-inputbox input").setValue(keyword)
  await another.findAll("button").find(button => button.text() === "提问")!.trigger("click")
  await flushPromises()
  await another.findAll(".similar-card button").find(button => button.text() === "不适用")!.trigger("click")
  expect(another.find(".similar-card").exists()).toBe(false)
  expect(another.find(".supplement-panel").exists()).toBe(true)
  another.unmount()
}, 15000)

it("提请专家认证等待确认，取消或关闭时不调用接口", async () => {
  const api = await import("../src/pages/knowledge-base/api")
  const mock = await import("../src/pages/knowledge-base/mock")
  const { default: UnitsTab } = await import("../src/pages/knowledge-base/components/UnitsTab.vue")
  const unit = (await mock.createKnowledgeUnitApi({ role: "fj", type: "事实结论", title: "二次确认认证样例", content: "测试内容", src: "人工录入", scope: "福建" })).data
  const router = testRouter()
  await router.push("/knowledge-base")
  const wrapper = mount(UnitsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()
  const send = vi.spyOn(api, "runKnowledgeAction")
  const confirm = vi.mocked(ElMessageBox.confirm)
  const button = wrapper.findAll(`article[data-id="${unit.id}"] button`).find(item => item.text() === "提请专家认证")!
  for (const action of ["cancel", "close"]) {
    confirm.mockRejectedValueOnce(action)
    await button.trigger("click")
    await flushPromises()
    expect(send).not.toHaveBeenCalled()
  }
  let accept!: (value: never) => void
  confirm.mockReturnValueOnce(new Promise((resolve) => {
    accept = resolve
  }))
  await button.trigger("click")
  await flushPromises()
  expect(send).not.toHaveBeenCalled()
  expect(confirm.mock.lastCall?.[0]).toContain(unit.title)
  accept("confirm" as never)
  await flushPromises()
  expect(send).toHaveBeenCalledExactlyOnceWith({ id: unit.id, role: "fj", action: "request-expert", reason: "" })
  wrapper.unmount()
}, 15000)

it("确认为本省标签在取消时保留待办，确认后才提交", async () => {
  const api = await import("../src/pages/knowledge-base/api")
  const mock = await import("../src/pages/knowledge-base/mock")
  const { default: TodosTab } = await import("../src/pages/knowledge-base/components/TodosTab.vue")
  const name = "二次确认标签样例"
  await mock.manageTaxonomyApi({ role: "qz", action: "add-extension", group: "外贸关税", name })
  const wrapper = mount(TodosTab, { props: { role: "fj" } })
  await flushPromises()
  wrapper.findComponent({ name: "ElPagination" }).vm.$emit("size-change", 50)
  await flushPromises()
  const send = vi.spyOn(api, "resolveTag")
  const row = wrapper.findAll(".todo-card").find(item => item.text().includes(name))!
  const button = row.findAll("button").find(item => item.text() === "确认为本省标签")!
  vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce("cancel")
  await button.trigger("click")
  await flushPromises()
  expect(send).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain(name)
  await button.trigger("click")
  await flushPromises()
  expect(send).toHaveBeenCalledExactlyOnceWith({ role: "fj", name, action: "confirm" })
  wrapper.unmount()
}, 15000)

it("批量校核只确认一次，取消校核或入库时不提交", async () => {
  const api = await import("../src/pages/knowledge-base/api")
  const mock = await import("../src/pages/knowledge-base/mock")
  const { default: UploadDocument } = await import("../src/pages/knowledge-base/upload.vue")
  const doc = (await mock.uploadDocumentApi({ role: "fj", name: "二次确认抽取样例.pdf", size: "1 MB", type: "专题报告", scene: "迎峰度夏", tags: ["迎峰度夏"] })).data
  const extracted = (await mock.startExtractionApi(doc.id, "fj")).data
  const router = testRouter()
  await router.push(`/knowledge-base/upload?documentId=${doc.id}`)
  const wrapper = mount(UploadDocument, { global: { plugins: [router] } })
  await flushPromises()
  const review = vi.spyOn(api, "reviewCandidate")
  const finish = vi.spyOn(api, "completeExtraction")
  const confirm = vi.mocked(ElMessageBox.confirm)
  const batch = wrapper.findAll("button").find(button => button.text() === "其余全部确认")!
  confirm.mockRejectedValueOnce("cancel")
  await batch.trigger("click")
  await flushPromises()
  expect(review).not.toHaveBeenCalled()
  confirm.mockClear()
  await batch.trigger("click")
  await flushPromises()
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(review).toHaveBeenCalledTimes(extracted.candidates.length)
  const complete = wrapper.findAll("button").find(button => button.text() === "完成入库")!
  confirm.mockRejectedValueOnce("close")
  await complete.trigger("click")
  await flushPromises()
  expect(finish).not.toHaveBeenCalled()
  expect(router.currentRoute.value.path).toBe("/knowledge-base/upload")
  await complete.trigger("click")
  await flushPromises()
  expect(finish).toHaveBeenCalledExactlyOnceWith(doc.id, "fj")
  expect(router.currentRoute.value.query.tab).toBe("documents")
  wrapper.unmount()
}, 15000)

it("批量校核失败即停止，完成入库等待确认时不重复提交", async () => {
  const api = await import("../src/pages/knowledge-base/api")
  const mock = await import("../src/pages/knowledge-base/mock")
  const { default: UploadDocument } = await import("../src/pages/knowledge-base/upload.vue")
  const doc = (await mock.uploadDocumentApi({ role: "fj", name: "并发校核.pdf", size: "1 MB", type: "专题报告", scene: "迎峰度夏", tags: ["迎峰度夏"] })).data
  await mock.startExtractionApi(doc.id, "fj")
  const router = testRouter()
  await router.push(`/knowledge-base/upload?documentId=${doc.id}`)
  const wrapper = mount(UploadDocument, { global: { plugins: [router] } })
  try {
    await flushPromises()
    const review = vi.spyOn(api, "reviewCandidate").mockRejectedValueOnce(new Error("校核失败"))
    await wrapper.findAll("button").find(button => button.text() === "其余全部确认")!.trigger("click")
    await flushPromises()
    expect(review).toHaveBeenCalledTimes(1)
    review.mockRestore()
    await wrapper.findAll("button").find(button => button.text() === "其余全部确认")!.trigger("click")
    await flushPromises()
    let accept!: (value: never) => void
    vi.mocked(ElMessageBox.confirm).mockImplementationOnce(() => new Promise((resolve) => {
      accept = resolve
    }))
    const finish = vi.spyOn(api, "completeExtraction")
    const complete = wrapper.findAll("button").find(button => button.text() === "完成入库")!
    await complete.trigger("click")
    await complete.trigger("click")
    expect(finish).not.toHaveBeenCalled()
    accept("confirm" as never)
    await flushPromises()
    expect(finish).toHaveBeenCalledExactlyOnceWith(doc.id, "fj")
  } finally {
    wrapper.unmount()
  }
}, 15000)

it("取消新增知识保留填写内容，确认后保存", async () => {
  const api = await import("../src/pages/knowledge-base/api")
  const { default: NewKnowledge } = await import("../src/pages/knowledge-base/new.vue")
  const router = testRouter()
  await router.push("/knowledge-base/new?mode=manual&type=事实结论")
  const wrapper = mount(NewKnowledge, { global: { plugins: [router] } })
  await flushPromises()
  const inputs = wrapper.findAll(".manual-card input")
  await inputs[2].setValue("二次确认保存内容")
  await inputs[3].setValue("二次确认保存标题")
  const send = vi.spyOn(api, "createKnowledgeUnit")
  const save = wrapper.findAll("button").find(button => button.text() === "保存")!
  vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce("cancel")
  await save.trigger("click")
  await flushPromises()
  expect(send).not.toHaveBeenCalled()
  expect((inputs[3].element as HTMLInputElement).value).toBe("二次确认保存标题")
  expect(router.currentRoute.value.path).toBe("/knowledge-base/new")
  await save.trigger("click")
  await flushPromises()
  expect(send).toHaveBeenCalledTimes(1)
  expect(router.currentRoute.value.query.tab).toBe("units")
  wrapper.unmount()
}, 15000)

it("文档同步和分类维护取消时不提交接口", async () => {
  const api = await import("../src/pages/knowledge-base/api")
  const { default: DocumentsTab } = await import("../src/pages/knowledge-base/components/DocumentsTab.vue")
  const { default: OperationsTab } = await import("../src/pages/knowledge-base/components/OperationsTab.vue")
  const router = testRouter()
  await router.push("/knowledge-base")
  const documents = mount(DocumentsTab, { props: { role: "fj" }, global: { plugins: [router] } })
  await flushPromises()
  const sync = vi.spyOn(api, "syncPublishedDocuments")
  vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce("cancel")
  await documents.findAll("button").find(button => button.text() === "同步成果")!.trigger("click")
  await flushPromises()
  expect(sync).not.toHaveBeenCalled()
  documents.unmount()

  const operations = mount(OperationsTab, { props: { role: "fj" } })
  await flushPromises()
  operations.findComponent({ name: "ElRadioGroup" }).vm.$emit("update:modelValue", "taxonomy")
  await nextTick()
  const input = operations.find("input[placeholder=\"二级标签名称\"]")
  await input.setValue("二次确认维护标签")
  const taxonomy = vi.spyOn(api, "manageTaxonomy")
  const add = operations.findAll("button").find(button => button.text() === "添加")!
  vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce("cancel")
  await add.trigger("click")
  await flushPromises()
  expect(taxonomy).not.toHaveBeenCalled()
  expect((input.element as HTMLInputElement).value).toBe("二次确认维护标签")
  await add.trigger("click")
  await flushPromises()
  expect(taxonomy).toHaveBeenCalledTimes(1)
  operations.unmount()
}, 15000)

it("取消问答分派保留补充内容，确认后才发送", async () => {
  const api = await import("../src/pages/knowledge-base/api")
  const { default: QaTab } = await import("../src/pages/knowledge-base/components/QaTab.vue")
  const wrapper = mount(QaTab, { props: { role: "fj" } })
  await flushPromises()
  await wrapper.find(".qa-inputbox input").setValue("二次确认未收录问题 98765")
  await wrapper.findAll("button").find(button => button.text() === "提问")!.trigger("click")
  await flushPromises()
  expect(ElMessageBox.confirm).not.toHaveBeenCalled()
  const input = wrapper.find(".supplement-panel textarea")
  await input.setValue("请补充最新依据")
  const send = vi.spyOn(api, "runQaAction")
  const submit = wrapper.findAll("button").find(button => button.text() === "发给所选人员补充")!
  vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce("cancel")
  await submit.trigger("click")
  await flushPromises()
  expect(send).not.toHaveBeenCalled()
  expect((input.element as HTMLTextAreaElement).value).toBe("请补充最新依据")
  await submit.trigger("click")
  await flushPromises()
  expect(send).toHaveBeenCalledTimes(1)
  wrapper.unmount()
}, 15000)

it("流转步骤与原型一致：地市、省级、总部三种来源", async () => {
  const { flowSteps } = await import("../src/pages/knowledge-base/flow")
  const base: KnowledgeUnit = { id: "T1", type: "研判案例", title: "标题", content: "正文", src: "出处", scope: "福建", until: "2026-12", by: "张三", lib: "福建", city: "泉州", lv: 2, stage: "p", cites: 0, hit: "—", log: [] }
  const labels = (unit: KnowledgeUnit) => flowSteps(unit).map(step => step.label)
  // 专家认证在入省级库之前，且没有单独的“省级认可专家认证”节点。
  expect(labels(base)).toEqual(["地市录入", "地市确认", "省级审核", "专家认证", "入省级库", "后验验证", "申请共享", "总部审核", "入通用库"])
  expect(labels({ ...base, city: undefined })).toEqual(["省级录入", "省级审核", "专家认证", "入省级库", "后验验证", "申请共享", "总部审核", "入通用库"])
  expect(labels({ ...base, city: undefined, lib: "通用库" })).toEqual(["总部录入", "总部认可", "专家认证", "后验验证"])
  // 事实结论不走共享流程。
  expect(labels({ ...base, type: "事实结论" })).toEqual(["地市录入", "地市确认", "省级审核", "专家认证", "入省级库", "后验验证"])
  // 退回件固定高亮地市确认。
  const returned = flowSteps({ ...base, lv: 0, stage: "c0", returnReason: "补充证据" })
  expect(returned.find(step => step.state === "current")?.label).toBe("地市确认")
}, 15000)
