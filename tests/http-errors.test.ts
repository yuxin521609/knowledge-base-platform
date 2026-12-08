import { AxiosError, isAxiosError } from "axios"
import { afterEach, expect, it, vi } from "vitest"
import { request } from "@/http/axios"

vi.mock("@/auth/session", () => ({ getAuthToken: () => null }))

afterEach(() => vi.restoreAllMocks())

it("hTTP 400 显示后端业务提示，并保留原始状态和响应", async () => {
  const error = await request({
    url: "knowledge/taxonomy/actions",
    adapter: async (config) => {
      throw new AxiosError("Request failed with status code 400", "ERR_BAD_REQUEST", config, undefined, {
        status: 400,
        statusText: "Bad Request",
        headers: {},
        config,
        data: { code: 400, message: "该标签已存在", data: null }
      })
    }
  }).catch(error => error)
  expect(isAxiosError(error)).toBe(true)
  if (!isAxiosError(error)) throw error
  expect(error.message).toBe("该标签已存在")
  expect(error.response?.status).toBe(400)
  expect(error.response?.data.code).toBe(400)
})

it("hTTP 401 仍发送登录失效事件，网络错误保留原始信息", async () => {
  const dispatch = vi.spyOn(window, "dispatchEvent")
  await expect(request({
    url: "knowledge/taxonomy/actions",
    adapter: async (config) => {
      throw new AxiosError("Request failed with status code 401", "ERR_BAD_REQUEST", config, undefined, {
        status: 401,
        statusText: "Unauthorized",
        headers: {},
        config,
        data: { code: 401, message: "登录已过期" }
      })
    }
  })).rejects.toMatchObject({ message: "登录已过期", response: { status: 401 } })
  expect(dispatch.mock.calls.some(([event]) => event.type === "knowledge-base:unauthorized")).toBe(true)
  const network = new AxiosError("Network Error", "ERR_NETWORK")
  await expect(request({ url: "knowledge/taxonomy/actions", adapter: async () => {
    throw network
  } })).rejects.toBe(network)
})
