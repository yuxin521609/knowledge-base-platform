import type { KnowledgeUnit } from "./types"

// 与原型一致：地市、省级、总部三类来源各自的流转步骤与完成条件。
export function flowSteps(unit: KnowledgeUnit) {
  const inProvince = ["p", "s", "g"].includes(unit.stage)
  const headquartersOrigin = unit.lib === "通用库" && !unit.origin
  // 退回件固定高亮地市确认。
  const returned = !!unit.city && !!unit.returnReason
  const steps: [string, boolean][] = unit.city
    ? [["地市录入", true], ["地市确认", returned || unit.lv >= 1 || unit.stage !== "c0"], ["省级审核", inProvince], ["专家认证", unit.lv >= 2], ["入省级库", unit.lv >= 2]]
    : headquartersOrigin
      ? [["总部录入", true], ["总部认可", unit.lv >= 1]]
      : [["省级录入", true], ["省级审核", unit.lv >= 1]]
  if (unit.city) steps.push(["后验验证", unit.lv >= 3])
  else if (headquartersOrigin) steps.push(["专家认证", unit.lv >= 2], ["后验验证", unit.lv >= 3])
  else steps.push(["专家认证", unit.lv >= 2], ["入省级库", unit.lv >= 2], ["后验验证", unit.lv >= 3])
  if (!headquartersOrigin && unit.type !== "事实结论") {
    steps.push(["申请共享", unit.stage === "s" || unit.stage === "g"], ["总部审核", unit.stage === "g"], ["入通用库", unit.stage === "g"])
  }
  const current = steps.findIndex(([, done]) => !done)
  const highlight = unit.city ? "地市确认" : headquartersOrigin ? "总部录入" : "省级录入"
  return steps.map(([label, done], index) => ({
    label: unit.trial && index === steps.length - 1 ? `${label}（试用）` : label,
    state: returned && label === highlight ? "current" : done ? "done" : index === current ? "current" : "upcoming",
    last: index === steps.length - 1
  }))
}

export function flowStatus(unit: KnowledgeUnit) {
  const steps = flowSteps(unit)
  return steps.find(step => step.state === "current")?.label || steps.at(-1)!.label
}
