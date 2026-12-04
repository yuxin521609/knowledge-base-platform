import type { KnowledgeUnit } from "./types"

export function flowSteps(unit: KnowledgeUnit) {
  const inProvince = ["p", "s", "g"].includes(unit.stage)
  const headquartersOrigin = unit.lib === "通用库" && !unit.origin
  const steps: [string, boolean][] = unit.city
    ? [["地市录入", true], ["地市确认", unit.lv >= 1 || unit.stage !== "c0"], ["省级审核", inProvince], ["入省级库", inProvince]]
    : headquartersOrigin
      ? [["总部录入", true], ["总部认可", unit.lv >= 1]]
      : [["省级录入", true], ["省级认可", unit.lv >= 1]]
  steps.push(["专家认证", unit.lv >= 2])
  if (!headquartersOrigin) steps.push(["省级认可专家认证", unit.lv >= 2 && !unit.expertReviewPending])
  steps.push(["后验验证", unit.lv >= 3])
  if (!headquartersOrigin && unit.type !== "事实结论") {
    steps.push(["申请共享", unit.stage === "s" || unit.stage === "g"], ["总部审核", unit.stage === "g"], ["入通用库", unit.stage === "g"])
  }
  const current = steps.findIndex(([, done]) => !done)
  return steps.map(([label, done], index) => ({
    label: unit.trial && index === steps.length - 1 ? `${label}（试用）` : label,
    state: done ? "done" : index === current ? "current" : "upcoming",
    last: index === steps.length - 1
  }))
}

export function flowStatus(unit: KnowledgeUnit) {
  const steps = flowSteps(unit)
  return steps.find(step => step.state === "current")?.label || steps.at(-1)!.label
}
