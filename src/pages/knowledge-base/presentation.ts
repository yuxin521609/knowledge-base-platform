import type { KnowledgeType, KnowledgeUnit } from "./types"

export const typeNames: Record<KnowledgeType, string> = { 事实结论: "事实知识", 因素机理: "推理知识", 分析方法: "方法知识", 问答对: "常见问答", 研判案例: "案例与经验", 流程知识: "流程知识" }
export const knowledgeStatuses = ["草稿", "地市认可", "省公司认可", "专家认证", "已入库"]
export const knowledgeSources = ["直接录入", "本地上传", "经验成果同步", "知识沉淀"]

export function knowledgeStatus(unit: KnowledgeUnit) {
  return unit.lv === 0 ? "草稿" : unit.lv === 1 ? ["c0", "c1"].includes(unit.stage) ? "地市认可" : "省公司认可" : unit.lv === 2 ? "专家认证" : "已入库"
}

export function knowledgeSource(unit: KnowledgeUnit) {
  if (/智能问答|领导提问/.test(unit.src)) return "智能问答对"
  if (/成果库|【成果】/.test(unit.src)) return "经验成果同步"
  if (unit.how === "流程沉淀" || /复盘|八步法/.test(unit.src)) return "知识沉淀"
  return unit.how === "人工录入" ? "直接录入" : "本地上传"
}

const subtypes: Partial<Record<KnowledgeType, string>> = { 事实结论: "术语与定义", 分析方法: "分析框架与范式", 因素机理: "问题拆解", 研判案例: "异动核查案例", 流程知识: "业务流程" }
const prototypeSubtypes: Record<string, string> = { F1: "指标与数据", F2: "指标与数据", F3: "行业与对象", Z2: "行业与对象", A1: "指标体系与公式", A2: "分析框架与范式", A3: "模型与算法", A4: "模型与算法", CG1: "分析框架与范式", M1: "分析路径", M2: "证据与结论", M3: "证据与结论", Z3: "证据与结论", C1: "异动核查案例", C2: "数据处置案例", C3: "异动核查案例", Z1: "行业分析经验" }
export const knowledgeSubtype = (unit: KnowledgeUnit) => unit.subtype || prototypeSubtypes[unit.id] || subtypes[unit.type] || ""

export function scopeFields(unit: KnowledgeUnit) {
  const parts = unit.scope.split("·").map(value => value.trim()).filter(Boolean)
  const last = parts.at(-1) || ""
  const dimension = unit.analysisDimension || ({ "月度运行分析": "月度", "月": "月度", "日/月": "日/月度" } as Record<string, string>)[last]
    || (/^([日周季年]|迎峰度夏|全尺度|\d+[—-]\d+\s*月)$/.test(last) ? last : "")
  if (dimension && !unit.analysisDimension) parts.pop()
  return { space: parts.join(" · ") || "—", dimension: dimension || "未标注" }
}

const storageTimeFormat = new Intl.DateTimeFormat("sv-SE", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "Asia/Shanghai"
})

export function displayStorageTime(value?: string) {
  if (!value) return "—"
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) return value
  const time = new Date(value)
  return Number.isNaN(time.getTime()) ? "—" : storageTimeFormat.format(time)
}

export const storedAt = (unit: KnowledgeUnit) => displayStorageTime(unit.createdAt || unit.log[0]?.[0])
