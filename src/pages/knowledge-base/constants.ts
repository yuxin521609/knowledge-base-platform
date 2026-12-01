import type { QualityLevel, UnitAction, UnitStage } from "./types"

export const knowledgeTypes = ["事实结论", "因素机理", "分析方法", "问答对", "研判案例"] as const
export const qualityLabels = ["草稿", "本单位认可", "专家认证", "后验验证"] as const

export const actionLabels: Record<UnitAction, string> = {
  "confirm-city": "地市确认",
  "submit-province": "提交省级",
  "approve-province": "审核通过",
  "reject-city": "退回地市",
  "recognize": "省级认可",
  "request-expert": "提请专家认证",
  "certify": "专家认证通过",
  "verify": "登记后验验证",
  "request-share": "申请全网共享",
  "publish": "发布到通用库",
  "trial": "先试用",
  "reject-share": "退回省级库",
  "cite": "引用",
  "request-access": "申请查看"
}

export function stageLabel(stage: UnitStage) {
  return ({ c0: "地市待确认", c1: "省级审核中", p: "省级库", s: "总部审核中", g: "通用库" })[stage]
}

export function qualityLabel(level: QualityLevel) {
  return qualityLabels[level]
}
