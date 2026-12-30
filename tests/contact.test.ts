import { AxiosHeaders } from "axios"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

beforeEach(() => {
  vi.resetModules()
  sessionStorage.clear()
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it.each([true, false])("按 USERMODEL 的 persName 查询通讯录并优先使用浏览器登录令牌（DEV=%s）", async (dev) => {
  vi.stubEnv("DEV", dev)
  vi.stubEnv("VITE_APP_MODE", "standalone")
  vi.stubEnv("VITE_CLIENT_DEBUG_WORKFLOW_TOKEN", "debug-token")
  const userModel = JSON.stringify({ persName: "白雪", persId: "model-id", token: "older-token" })
  const userInfo = JSON.stringify({ id: "platform-id", uid: "platform-uid", name: "其他姓名", cnName: "白雪", orgNo: "example-org" })
  sessionStorage.setItem("USERMODEL", userModel)
  sessionStorage.setItem("user_info", userInfo)
  sessionStorage.setItem("access_token", " Bearer login-token ")
  const fetch = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ data: { records: [{ contactsId: "1340", stfName: "白雪", roleName: "普通人员", orgTypeName: "省公司", orgName: "福建省公司", expertFlag: "01" }] } })
  })
  vi.stubGlobal("fetch", fetch)

  const { ensureKnowledgeIdentity } = await import("@/auth/contact")
  const session = await ensureKnowledgeIdentity()
  const { applyKnowledgeHeaders } = await import("@/pages/knowledge-base/client/http")
  const config = await applyKnowledgeHeaders({ url: "/documents", headers: new AxiosHeaders() } as never)

  expect(fetch).toHaveBeenCalledOnce()
  expect(fetch.mock.calls[0][0]).toBe("https://nemap.sgcc.com.cn/ydfxyc-03yygl-service/contactNew/listNew")
  expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer login-token")
  expect(JSON.parse(fetch.mock.calls[0][1].body as string)).toMatchObject({ pageIndex: 1, pageSize: 20, queryObject: { stfName: "白雪" } })
  expect(session).toMatchObject({ userName: "白雪", userId: "1340", role: "province", provinceName: "福建" })
  expect(config.headers.get("Authorization")).toBe("Bearer login-token")
  expect(config.headers.get("X-Knowledge-Role")).toBe("province")
  expect(config.headers.get("X-Knowledge-Actor")).toBe(encodeURIComponent("白雪"))
  expect(config.headers.get("X-Knowledge-Province")).toBe(encodeURIComponent("福建"))
  const cached = JSON.parse(sessionStorage.getItem("user_data") || "null").identity
  expect(cached).toMatchObject({ userId: "1340", userName: "白雪", role: "province", provinceName: "福建" })
  expect(cached).not.toHaveProperty("token")
  expect(cached).not.toHaveProperty("orgNo")
  expect(sessionStorage.getItem("USERMODEL")).toBe(userModel)
  expect(sessionStorage.getItem("user_info")).toBe(userInfo)
  vi.resetModules()
  await (await import("@/auth/contact")).ensureKnowledgeIdentity()
  expect(fetch).toHaveBeenCalledOnce()
})

it("只有主系统 user_info 时用姓名查询，查不到时保留主系统会话和操作人", async () => {
  const userInfo = JSON.stringify({ id: "platform-id", name: "白雪", cnName: "其他姓名", username: "example-account", orgNo: "example-org" })
  sessionStorage.setItem("user_info", userInfo)
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { records: [{ stfName: "其他人", role: "hq" }] } }) })
  vi.stubGlobal("fetch", fetch)
  const { applyKnowledgeHeaders } = await import("@/pages/knowledge-base/client/http")
  const config = await applyKnowledgeHeaders({ url: "/documents", headers: new AxiosHeaders() } as never)

  expect(JSON.parse(fetch.mock.calls[0][1].body).queryObject.stfName).toBe("白雪")
  expect(config.headers.get("X-Knowledge-Actor")).toBe(encodeURIComponent("白雪"))
  expect(config.headers.has("X-Knowledge-Role")).toBe(false)
  expect(config.headers.has("X-Knowledge-Identity")).toBe(false)
  expect(sessionStorage.getItem("user_info")).toBe(userInfo)
  expect(sessionStorage.getItem("user_data")).toBeNull()
})

it("专家认证通用库发送库房并省略省份", async () => {
  sessionStorage.setItem("USERMODEL", JSON.stringify({ persName: "白雪", role: "expert", provinceName: "福建", library: "common" }))
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: { records: [] } }) }))
  const { applyKnowledgeHeaders } = await import("@/pages/knowledge-base/client/http")
  const config = await applyKnowledgeHeaders({ url: "/documents", headers: new AxiosHeaders() } as never)

  expect(config.headers.get("X-Knowledge-Library")).toBe("common")
  expect(config.headers.has("X-Knowledge-Province")).toBe(false)
})
