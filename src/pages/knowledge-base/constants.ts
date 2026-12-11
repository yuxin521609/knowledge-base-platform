/*
 * @Description:
 * @Author: huww 2967725623@qq.com
 * @Date: 2026-12-02 09:15:52
 * @LastEditors: huww 2967725623@qq.com
 * @LastEditTime: 2026-12-11 14:46:36
 * @FilePath: \knowledge-base-platform\src\pages\knowledge-base\constants.ts
 *
 * Copyright (c) 2026 by huww, All Rights Reserved.
 */
import type { QualityLevel, UnitAction, UnitFilterOptions } from "./types"

export const knowledgeTypes = ["事实结论", "分析方法", "流程知识", "因素机理", "研判案例", "问答对"] as const
export const qualityLabels = ["草稿", "本单位认可", "专家认证", "后验验证"] as const

export const unitFilterOptions: UnitFilterOptions = {
  unitType: [{ code: "all", label: "全部", storedValue: "all" }, ...knowledgeTypes.map((label, index) => ({ code: ["fact", "mechanism", "method", "qa", "case", "process"][index], label, storedValue: label }))],
  libraryScope: [{ code: "all", label: "全部", storedValue: "all" }, { code: "pub", label: "通用库", storedValue: "pub" }, { code: "mine", label: "本省库", storedValue: "mine" }, { code: "other", label: "他省库", storedValue: "other" }],
  qualityLevel: [{ code: "all", label: "全部", storedValue: "all" }, ...qualityLabels.map((label, index) => ({ code: String(index), label, storedValue: String(index) }))],
  unitSource: [{ code: "all", label: "全部", storedValue: "all" }, { code: "extracted", label: "文档抽取", storedValue: "文档抽取" }, { code: "manual", label: "人工录入", storedValue: "人工录入" }, { code: "workflow", label: "流程沉淀", storedValue: "流程沉淀" }],
  unitStage: [{ code: "c0", label: "地市待确认", storedValue: "c0" }, { code: "c1", label: "省级审核中", storedValue: "c1" }, { code: "p", label: "省级库", storedValue: "p" }, { code: "s", label: "总部审核中", storedValue: "s" }, { code: "g", label: "通用库", storedValue: "g" }]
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
export function stageLabel(stage: string, options: UnitFilterOptions["unitStage"] = unitFilterOptions.unitStage) {
  return options.find(option => option.storedValue === stage)?.label || stage
}

/** 将质量等级转换为页面展示文案。 */
export function qualityLabel(level: QualityLevel, options: UnitFilterOptions["qualityLevel"] = unitFilterOptions.qualityLevel) {
  return options.find(option => option.storedValue === String(level))?.label || String(level)
}
