import type { RoleCode } from "./types"

export const roles: { value: RoleCode, label: string }[] = [
  { value: "fj", label: "福建省公司 · 分析专责" },
  { value: "qz", label: "泉州市公司 · 分析专责" },
  { value: "md", label: "蒙东省公司 · 分析专责" },
  { value: "cf", label: "赤峰市公司 · 分析专责" },
  { value: "hq", label: "国网总部 · 知识运营组" },
  { value: "ex", label: "柔性专家 · 王教授" }
]

export function getKnowledgeRole(): RoleCode {
  const saved = localStorage.getItem("kb-demo-role")
  return roles.some(item => item.value === saved) ? saved as RoleCode : "fj"
}
