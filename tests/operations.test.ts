import type { VueWrapper } from "@vue/test-utils"
import type { RoleCode } from "@/pages/knowledge-base/types"
import { flushPromises, mount } from "@vue/test-utils"
import { ElMessage, ElMessageBox } from "element-plus"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createMemoryHistory, createRouter } from "vue-router"
import { getOperationList, getOperations } from "@/pages/knowledge-base/api"
import * as api from "@/pages/knowledge-base/api"
import OperationsTab from "@/pages/knowledge-base/components/OperationsTab.vue"
import TodosTab from "@/pages/knowledge-base/components/TodosTab.vue"
import KnowledgeBase from "@/pages/knowledge-base/index.vue"

let wrapper: VueWrapper | undefined

function router() {
  return createRouter({ history: createMemoryHistory(), routes: [
    { path: "/knowledge-base", component: { template: "<div />" } },
    { path: "/knowledge-base/upload", component: { template: "<div />" } }
  ] })
}

async function openTaxonomy(role: RoleCode) {
  const navigation = router()
  await navigation.push("/knowledge-base")
  const view = mount(OperationsTab, { props: { role }, global: { plugins: [navigation] } })
  wrapper = view
  await flushPromises()
  view.findComponent({ name: "ElRadioGroup" }).vm.$emit("update:modelValue", "taxonomy")
  await flushPromises()
  return view
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.spyOn(ElMessageBox, "confirm").mockResolvedValue("confirm" as never)
})

afterEach(() => {
  wrapper?.unmount()
  vi.restoreAllMocks()
})

it.each([
  ["fj", "福建省公司 · 我的库房", ["省级审核", "专家认证", "入省级库", "后验验证", "申请共享"], "维护"],
  ["qz", "泉州市公司 · 福建省级库房（地市）", ["地市录入", "地市确认"], "本市上传 · 全省可读"],
  ["md", "蒙东省公司 · 我的库房", ["省级审核", "专家认证", "入省级库", "后验验证", "申请共享"], "维护"],
  ["cf", "赤峰市公司 · 蒙东省级库房（地市）", ["地市录入", "地市确认"], "本市上传 · 全省可读"],
  ["hq", "总部 · 知识运营视角", ["总部审核", "入通用库"], "运营查看"],
  ["ex", "柔性专家 · 王教授", ["专家认证"], "认证范围内可见"]
] as const)("运营概览根据 %s 身份展示流程和库房权限", async (role, title, flow, permission) => {
  const navigation = router()
  await navigation.push("/knowledge-base")
  wrapper = mount(OperationsTab, { props: { role }, global: { plugins: [navigation] } })
  await flushPromises()
  expect(wrapper.find(".overview-title").text()).toBe(title)
  expect(wrapper.findAll(".flow-steps span.active").map(item => item.text())).toEqual(flow)
  expect(wrapper.findAll(".asset-card")).toHaveLength(3)
  expect(wrapper.findAll(".asset-count")[2].text()).toBe("26 条规则")
  expect(wrapper.find(".library-table").text()).toContain(permission)
  const data = (await getOperations(role)).data.home
  expect(wrapper.findAll(".asset-count")[0].text()).toBe(`${data.documentCount} 份`)
  expect(wrapper.findAll(".asset-count")[1].text()).toBe(`${data.unitCount} 条`)
}, 30000)

it("资产卡片支持跳转上传、知识列表和分页查看规则", async () => {
  const navigation = router()
  await navigation.push("/knowledge-base")
  wrapper = mount(OperationsTab, { props: { role: "fj" }, global: { plugins: [navigation] } })
  await flushPromises()
  await wrapper.findAll(".asset-card button")[0].trigger("click")
  await flushPromises()
  expect(navigation.currentRoute.value.path).toBe("/knowledge-base/upload")
  await wrapper.findAll(".asset-card button")[1].trigger("click")
  expect(wrapper.emitted("openUnits")).toHaveLength(1)
  await wrapper.findAll(".asset-card button")[2].trigger("click")
  await flushPromises()
  const first = (await getOperationList("rules", "fj", 1)).data
  expect(first.total).toBe(26)
  expect(first.items).toHaveLength(10)
  const dialog = document.querySelector(".operations-rules-dialog")!
  expect(dialog.textContent).toContain(first.items[0].name)
  ;(dialog.querySelector(".el-table__expand-icon") as HTMLButtonElement).click()
  await flushPromises()
  expect(dialog.querySelector(".rule-detail")?.textContent).toContain(first.items[0].expression)
  const pager = wrapper.findAllComponents({ name: "ElPagination" }).find(item => item.props("total") === 26)!
  pager.vm.$emit("current-change", 2)
  await flushPromises()
  const second = (await getOperationList("rules", "fj", 2)).data
  expect(dialog.textContent).toContain(second.items[0].name)
  expect(dialog.textContent).not.toContain(first.items[0].name)
  expect(ElMessageBox.confirm).not.toHaveBeenCalled()
}, 30000)

it("概览共享提醒打开对应知识的共享弹框，审核提醒切换待办", async () => {
  const navigation = router()
  await navigation.push("/knowledge-base?tab=operations")
  wrapper = mount(KnowledgeBase, { global: { plugins: [navigation] } })
  await flushPromises()
  const share = (await getOperationList("reminders", "fj")).data.items.find(item => item.action === "share")!
  await wrapper.findAll(".reminder-row button").find(button => button.text() === "去申请")!.trigger("click")
  await flushPromises()
  expect(navigation.currentRoute.value.query.tab).toBe("units")
  expect(wrapper.findComponent({ name: "ElDialog" }).props("modelValue")).toBe(true)
  expect(document.querySelector(".share-dialog .share-target")?.textContent).toBe(share.title.match(/「(.*?)」/)?.[1])
  await navigation.push("/knowledge-base?tab=operations")
  await flushPromises()
  await wrapper.findAll(".reminder-row button").find(button => button.text() === "去审核")!.trigger("click")
  await flushPromises()
  expect(navigation.currentRoute.value.query.tab).toBe("todos")
}, 30000)

// 贡献与运营子页已按需求注释，相关运营任务用例暂不执行。
it.skip("总部运营任务确认后持久化结果，省级只能查看", async () => {
  const navigation = router()
  await navigation.push("/knowledge-base")
  wrapper = mount(OperationsTab, { props: { role: "hq" }, global: { plugins: [navigation] } })
  await flushPromises()
  wrapper.findComponent({ name: "ElRadioGroup" }).vm.$emit("update:modelValue", "contribution")
  await flushPromises()
  const send = vi.spyOn(api, "runOperationTask")
  const button = wrapper.findAll(".task-row button").find(item => item.text() === "合并")!
  vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce("cancel")
  await button.trigger("click")
  await flushPromises()
  expect(send).not.toHaveBeenCalled()
  await button.trigger("click")
  await flushPromises()
  expect(send).toHaveBeenCalledExactlyOnceWith("dup", "hq")
  expect(wrapper.find(".task-row").text()).toContain("已合并")
  wrapper.unmount()
  wrapper = mount(OperationsTab, { props: { role: "fj" }, global: { plugins: [navigation] } })
  await flushPromises()
  wrapper.findComponent({ name: "ElRadioGroup" }).vm.$emit("update:modelValue", "contribution")
  await flushPromises()
  expect(wrapper.findAll(".task-row button")).toHaveLength(0)
  expect(wrapper.findAll(".task-row")[1].text()).toContain("总部运营组负责")
}, 30000)

it("扩展标签空名称不发送请求，添加时清理首尾空格并保留二次确认", async () => {
  const view = await openTaxonomy("qz")
  const send = vi.spyOn(api, "manageTaxonomy")
  const warning = vi.spyOn(ElMessage, "warning")
  const input = view.find(".extension-section input[placeholder=\"二级标签名称\"]")
  const add = view.findAll(".extension-section button").find(button => button.text() === "添加")!
  await input.setValue("  ")
  await add.trigger("click")
  await flushPromises()
  expect(send).not.toHaveBeenCalled()
  expect(ElMessageBox.confirm).not.toHaveBeenCalled()
  expect(warning).toHaveBeenCalledWith("请填写二级标签名称")
  await input.setValue("  跨角色流程标签  ")
  vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce("cancel")
  await add.trigger("click")
  await flushPromises()
  expect(send).not.toHaveBeenCalled()
  expect((input.element as HTMLInputElement).value).toBe("  跨角色流程标签  ")
  await add.trigger("click")
  await flushPromises()
  expect(send).toHaveBeenCalledExactlyOnceWith({ role: "qz", action: "add-extension", name: "跨角色流程标签", group: "气象气候" })
  expect(view.find(".extension-section").text()).toContain("待省确认")
  expect((input.element as HTMLInputElement).value).toBe("")
}, 30000)

it("扩展标签贯通省级确认、申请统一与总部审核，同名跨省标签不串单", async () => {
  const name = "同名跨省流程标签"
  await api.manageTaxonomy({ role: "qz", action: "add-extension", name, group: "气象气候" })
  await api.manageTaxonomy({ role: "md", action: "add-extension", name, group: "气象气候" })
  const view = await openTaxonomy("fj")
  const send = vi.spyOn(api, "manageTaxonomy")
  const row = () => view.findAll(".extension-section tbody tr").find(item => item.text().includes(name))!
  await row().findAll("button").find(button => button.text() === "确认为本省标签")!.trigger("click")
  await flushPromises()
  expect(send).toHaveBeenCalledWith({ role: "fj", action: "confirm-extension", name, province: "福建" })
  expect(row().text()).toContain("本省可用")
  await row().findAll("button").find(button => button.text() === "申请纳入统一")!.trigger("click")
  await flushPromises()
  expect(row().text()).toContain("申请纳入统一")
  expect(row().findAll("button")).toHaveLength(0)
  await api.manageTaxonomy({ role: "md", action: "request-unified", name, province: "蒙东" })
  await view.setProps({ role: "hq" })
  await flushPromises()
  await row().findAll("button").find(button => button.text() === "去审核")!.trigger("click")
  expect(view.emitted("openTodos")).toHaveLength(1)
  wrapper?.unmount()
  const todos = mount(TodosTab, { props: { role: "hq" } })
  wrapper = todos
  await flushPromises()
  const pending = todos.findAll(".todo-card").find(item => item.text().includes(`泉州申请将「${name}」`))!
  await pending.findAll("button").find(button => button.text() === "纳入统一")!.trigger("click")
  await flushPromises()
  expect(send).toHaveBeenCalledWith({ role: "hq", action: "include-unified", name, province: "福建" })
  const extensions = (await api.getOperationList("extensions", "hq")).data.items
  expect(extensions.find(item => item.t === name && item.prov === "福建")?.st).toBe("已纳入统一")
  expect(extensions.find(item => item.t === name && item.prov === "蒙东")?.st).toBe("申请纳入统一")
  expect((await api.getTaxonomy()).data["场景"]).toContain(name)
}, 30000)

it("重复标签展示业务错误并保留输入，总部可主动纳入高使用量标签", async () => {
  const view = await openTaxonomy("fj")
  const error = vi.spyOn(ElMessage, "error")
  const input = view.find(".extension-section input[placeholder=\"二级标签名称\"]")
  await input.setValue("台风过境")
  await view.findAll(".extension-section button").find(button => button.text() === "添加")!.trigger("click")
  await flushPromises()
  expect(error).toHaveBeenCalledWith("该标签已存在")
  expect((input.element as HTMLInputElement).value).toBe("台风过境")
  await view.setProps({ role: "hq" })
  await flushPromises()
  const send = vi.spyOn(api, "manageTaxonomy")
  const row = view.findAll(".extension-section tbody tr").find(item => item.text().includes("台风过境"))!
  await row.findAll("button").find(button => button.text() === "主动纳入统一")!.trigger("click")
  await flushPromises()
  expect(send).toHaveBeenCalledExactlyOnceWith({ role: "hq", action: "include-unified", name: "台风过境", province: "福建" })
  expect(view.find(".extension-section").text()).toContain("已纳入统一")
  expect(view.find(".extension-section input").exists()).toBe(false)
}, 30000)
