import type { QualityLevel, UnitAction, UnitFilterOptions, UnitStage } from "./types"

export const knowledgeTypes = ["事实结论", "因素机理", "分析方法", "问答对", "研判案例"] as const
export const qualityLabels = ["草稿", "本单位认可", "专家认证", "后验验证"] as const

export const unitFilterOptions: UnitFilterOptions = {
  unitType: [{ code: "all", label: "全部" }, ...knowledgeTypes.map((label, index) => ({ code: ["fact", "mechanism", "method", "qa", "case"][index], label }))],
  libraryScope: [{ code: "all", label: "全部" }, { code: "pub", label: "通用库" }, { code: "mine", label: "本省库" }, { code: "other", label: "他省库" }],
  qualityLevel: [{ code: "all", label: "全部" }, ...qualityLabels.map((label, index) => ({ code: String(index), label }))],
  unitSource: [{ code: "all", label: "全部" }, { code: "extracted", label: "文档抽取" }, { code: "manual", label: "人工录入" }, { code: "workflow", label: "流程沉淀" }]
}

export const actionLabels: Record<UnitAction, string> = {
  "confirm-city": "地市确认",
  "revise-return": "修改后重新确认",
  "discard-city": "丢弃",
  "submit-province": "提交省级",
  "approve-province": "审核通过",
  "approve-province-expert": "通过并提请专家认证",
  "reject-city": "退回地市",
  "recognize": "省级认可",
  "reject-draft": "退回修改",
  "request-expert": "提请专家认证",
  "certify": "专家认证通过",
  "reject-expert": "提修改意见",
  "accept-expert": "认可专家认证",
  "return-expert": "退回专家修改",
  "verify": "登记后验验证",
  "request-share": "申请全网共享",
  "publish": "发布到通用库",
  "trial": "先试用",
  "reject-share": "退回省级库",
  "cite": "复制引用",
  "request-access": "申请查看"
}

/** 将内部流程状态转换为页面展示文案。 */
export function stageLabel(stage: UnitStage) {
  return ({ c0: "地市待确认", c1: "省级审核中", p: "省级库", s: "总部审核中", g: "通用库" })[stage]
}

/** 将质量等级转换为页面展示文案。 */
export function qualityLabel(level: QualityLevel) {
  return qualityLabels[level]
}
