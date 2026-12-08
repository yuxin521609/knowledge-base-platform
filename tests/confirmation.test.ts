import { flushPromises, mount } from "@vue/test-utils"
import { ElConfigProvider, ElMessageBox } from "element-plus"
import { afterEach, expect, it, vi } from "vitest"
import { confirmAction } from "@/pages/knowledge-base/confirm"

afterEach(() => {
  ElMessageBox.close()
  vi.restoreAllMocks()
})

it.each([
  ["确定", ".kb-message-box__btns .kb-button--primary", true],
  ["取消", ".kb-message-box__btns .kb-button:not(.kb-button--primary)", false],
  ["关闭", ".kb-message-box__headerbtn", false]
])("操作确认框点击%s返回对应结果", async (_label, selector, expected) => {
  const wrapper = mount(ElConfigProvider, { props: { namespace: "kb" } })
  const result = confirmAction("提请专家认证", "测试知识")
  await flushPromises()
  const box = Array.from(document.querySelectorAll(".kb-message-box")).at(-1)!
  expect(box.querySelector(".kb-message-box__message")?.textContent).toContain("测试知识")
  expect(box.querySelector(".kb-message-box__message")?.textContent).toContain("提请专家认证")
  ;(box.querySelector(selector) as HTMLButtonElement).click()
  await expect(result).resolves.toBe(expected)
  wrapper.unmount()
})

it("确认框异常不会被误判成确认成功", async () => {
  const error = new Error("弹窗异常")
  vi.spyOn(ElMessageBox, "confirm").mockRejectedValueOnce(error)
  await expect(confirmAction("提交", "测试知识")).rejects.toBe(error)
})
