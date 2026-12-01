import type * as Tables from "./type"

/** 架构展示用的浏览器内样例数据，刷新后重置 */
const rows: Tables.TableData[] = Array.from({ length: 24 }, (_, index) => ({
  id: index + 1,
  username: `sample${index + 1}`,
  roles: index % 2 === 0 ? "admin" : "editor",
  phone: `1380000${String(index + 1).padStart(4, "0")}`,
  email: `sample${index + 1}@example.com`,
  status: index % 3 !== 0,
  createTime: "2026-01-01"
}))

let nextId = rows.length + 1

function ok<T>(data: T): ApiResponseData<T> {
  return { code: 0, data, message: "操作成功" }
}

/** 增 */
export function createTableDataApi(data: Tables.CreateOrUpdateTableRequestData) {
  rows.unshift({
    id: nextId++,
    username: data.username,
    roles: "editor",
    phone: "",
    email: "",
    status: true,
    createTime: new Date().toISOString().slice(0, 10)
  })
  return Promise.resolve(ok(null))
}

/** 删 */
export function deleteTableDataApi(id: number) {
  const index = rows.findIndex(row => row.id === id)
  if (index !== -1) rows.splice(index, 1)
  return Promise.resolve(ok(null))
}

/** 改 */
export function updateTableDataApi(data: Tables.CreateOrUpdateTableRequestData) {
  const row = rows.find(row => row.id === data.id)
  if (row) row.username = data.username
  return Promise.resolve(ok(null))
}

/** 查 */
export function getTableDataApi(params: Tables.TableRequestData) {
  const filtered = rows.filter(row =>
    (!params.username || row.username.includes(params.username))
    && (!params.phone || row.phone.includes(params.phone))
  )
  const start = (params.currentPage - 1) * params.size
  return Promise.resolve(ok({ list: filtered.slice(start, start + params.size), total: filtered.length }))
}
