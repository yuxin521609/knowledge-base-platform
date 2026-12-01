import { flushPromises, mount } from "@vue/test-utils"
import { beforeAll, expect, test } from "vitest"

beforeAll(() => {
  localStorage.removeItem("knowledge-base-mock-v1")
})

test("知识库页面显示五个业务 Tab 和原型示例问题", async () => {
  const { default: KnowledgeBase } = await import("../src/pages/knowledge-base/index.vue")
  const wrapper = mount(KnowledgeBase)
  await flushPromises()
  for (const label of ["智能问答", "知识", "文档库", "待办", "运营"]) expect(wrapper.text()).toContain(label)
  expect(wrapper.text()).toContain("福建10月用电增速为什么回落")
  wrapper.unmount()
}, 15000)

test("知识流转、跨省授权、文档抽取和问答引用共用同一份 Mock 数据", async () => {
  const mock = await import("../src/pages/knowledge-base/mock")

  const cityUnit = (await mock.getKnowledgeUnitApi("Z2", "qz")).data
  expect(cityUnit.actions).toContain("confirm-city")
  await mock.runKnowledgeActionApi({ id: "Z2", role: "qz", action: "confirm-city" })
  await mock.runKnowledgeActionApi({ id: "Z2", role: "qz", action: "submit-province" })
  expect((await mock.getTodosApi("fj")).data.some(task => task.sourceId === "Z2")).toBe(true)
  await mock.runKnowledgeActionApi({ id: "Z2", role: "fj", action: "approve-province" })
  expect((await mock.getKnowledgeUnitApi("Z2", "fj")).data.stage).toBe("p")
  expect((await mock.getKnowledgeUnitApi("Z2", "fj")).data.log.at(-1)?.[2]).toBe("省级审核通过")

  expect((await mock.getKnowledgeUnitApi("C1", "md")).data.locked).toBe(true)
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
  expect((await mock.getKnowledgeUnitsApi({ role: "ex", keyword: "新增问题" })).data[0].type).toBe("问答对")
  expect(() => mock.runKnowledgeActionApi({ id: "Q4", role: "ex", action: "certify" })).toThrow("请填写处理意见")
  await mock.runKnowledgeActionApi({ id: "Q4", role: "ex", action: "certify", reason: "建议补充行业对照区间" })
  expect((await mock.getKnowledgeUnitApi("Q4", "ex")).data.lv).toBe(2)
})
