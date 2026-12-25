import { AxiosHeaders } from "axios"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

beforeEach(() => {
  vi.resetModules()
  sessionStorage.clear()
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it("按 USERMODEL 的 persName 查询通讯录并缓存知识库身份", async () => {
  sessionStorage.setItem("USERMODEL", JSON.stringify({ persName: "白雪", token: "host-token" }))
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
  expect(JSON.parse(fetch.mock.calls[0][1].body as string)).toMatchObject({ pageIndex: 1, pageSize: 20, queryObject: { stfName: "白雪" } })
  expect(session).toMatchObject({ userName: "白雪", userId: "1340", role: "province", provinceName: "福建" })
  expect(config.headers.get("X-Knowledge-Role")).toBe("province")
  expect(config.headers.get("X-Knowledge-Actor")).toBe(encodeURIComponent("白雪"))
  expect(config.headers.get("X-Knowledge-Province")).toBe(encodeURIComponent("福建"))
  expect(JSON.parse(sessionStorage.getItem("knowledge-base-contact-session") || "null")).toMatchObject({ userId: "1340", sourceName: "白雪" })
  expect(JSON.parse(sessionStorage.getItem("user_info") || "null")).toMatchObject({ userName: "白雪", userId: "1340", role: "province" })
})

it("专家认证通用库发送库房并省略省份", async () => {
  sessionStorage.setItem("USERMODEL", JSON.stringify({ persName: "白雪", role: "expert", provinceName: "福建", library: "common" }))
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: { records: [] } }) }))
  const { applyKnowledgeHeaders } = await import("@/pages/knowledge-base/client/http")
  const config = await applyKnowledgeHeaders({ url: "/documents", headers: new AxiosHeaders() } as never)

  expect(config.headers.get("X-Knowledge-Library")).toBe("common")
  expect(config.headers.has("X-Knowledge-Province")).toBe(false)
})
