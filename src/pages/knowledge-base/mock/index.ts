import type { Candidate, DocumentFilters, DocumentView, Factor, KnowledgeDocument, KnowledgeType, KnowledgeUnit, LibrarySummary, OperationsData, QaAnswer, QaResult, RoleCode, SampleFile, TodoItem, UnitAction, UnitFilters, UnitView, UploadDocumentInput } from "../types"
import seed from "./seed.json"

const STORAGE_KEY = "knowledge-base-mock-v1"
const roleInfo: Record<RoleCode, { lib: string, city?: string, name: string }> = {
  fj: { lib: "福建", name: "福建 林工" },
  qz: { lib: "福建", city: "泉州", name: "泉州 郑工" },
  md: { lib: "蒙东", name: "蒙东 赵工" },
  cf: { lib: "蒙东", city: "赤峰", name: "赤峰 孙工" },
  hq: { lib: "通用库", name: "总部 知识运营组" },
  ex: { lib: "", name: "王教授" }
}

interface MockState {
  units: KnowledgeUnit[]
  documents: KnowledgeDocument[]
  access: Record<string, { status: "pending" | "granted" | "denied", from: string, lib: string, unitId: string }>
  expertQueue: string[]
  evaluationCount: number
  evaluated: string[]
  feedback: { question: string, helpful: boolean, at: string }[]
  supplements: { id: string, question: string, from: RoleCode, assignee: RoleCode }[]
  operationResults: Record<string, string>
  syncDone: boolean
}

function initialState(): MockState {
  return {
    units: structuredClone(seed.units) as unknown as KnowledgeUnit[],
    documents: structuredClone(seed.documents) as KnowledgeDocument[],
    access: {},
    expertQueue: ["Q4"],
    evaluationCount: 103,
    evaluated: [],
    feedback: [],
    supplements: [],
    operationResults: {},
    syncDone: false
  }
}

let state: MockState | undefined

function db() {
  if (!state) {
    try {
      state = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") as MockState | null || initialState()
    } catch {
      state = initialState()
    }
    state.supplements ||= []
  }
  return state
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db()))
}

function result<T>(data: T): Promise<ApiResponseData<T>> {
  return Promise.resolve({ code: 0, data, message: "操作成功" })
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

function requireUnit(id: string) {
  const unit = db().units.find(item => item.id === id)
  if (!unit) throw new Error("知识单元不存在")
  return unit
}

function requireDocument(id: string) {
  const doc = db().documents.find(item => item.id === id)
  if (!doc) throw new Error("文档不存在")
  return doc
}

function accessKey(role: RoleCode, id: string) {
  return `${role}:${id}`
}

function visible(unit: KnowledgeUnit, role: RoleCode) {
  const own = roleInfo[role]
  if (unit.stage === "c0") return unit.city === own.city && !!own.city
  if (unit.stage === "c1") return unit.city === own.city || (unit.lib === own.lib && !own.city)
  return true
}

function locked(unit: KnowledgeUnit, role: RoleCode) {
  const own = roleInfo[role]
  return role !== "hq" && role !== "ex" && unit.lib !== "通用库" && unit.lib !== own.lib
    && db().access[accessKey(role, unit.id)]?.status !== "granted"
}

function actionsFor(unit: KnowledgeUnit, role: RoleCode): UnitAction[] {
  if (locked(unit, role)) return db().access[accessKey(role, unit.id)]?.status === "pending" ? [] : ["request-access"]
  const own = roleInfo[role]
  const actions: UnitAction[] = []
  if (own.city && unit.city === own.city && unit.stage === "c0") {
    actions.push(unit.lv === 0 ? "confirm-city" : "submit-province")
  }
  if (!own.city && role !== "hq" && role !== "ex" && unit.lib === own.lib) {
    if (unit.stage === "c1") actions.push("approve-province", "reject-city")
    if (unit.stage === "p" && unit.lv === 0) actions.push("recognize")
    if (unit.stage === "p" && unit.lv === 1 && !db().expertQueue.includes(unit.id)) actions.push("request-expert")
    if (unit.stage === "p" && unit.lv === 2) actions.push("verify")
    if (unit.stage === "p" && unit.lv === 3 && unit.type !== "事实结论") actions.push("request-share")
  }
  if (role === "ex" && db().expertQueue.includes(unit.id)) actions.push("certify")
  if (role === "hq" && unit.stage === "s") actions.push("publish", "trial", "reject-share")
  if (unit.lv >= 1 && (unit.stage === "p" || unit.stage === "g")) actions.push("cite")
  return actions
}

function viewUnit(unit: KnowledgeUnit, role: RoleCode): UnitView {
  const isLocked = locked(unit, role)
  const accessStatus = db().access[accessKey(role, unit.id)]?.status
  return {
    ...structuredClone(unit),
    content: isLocked ? "" : unit.content,
    src: isLocked ? "" : unit.src,
    use: isLocked ? "" : unit.use,
    log: isLocked ? [] : structuredClone(unit.log),
    locked: isLocked,
    accessStatus: accessStatus || "none",
    actions: actionsFor(unit, role)
  }
}

export function getOverviewApi(role: RoleCode) {
  const own = roleInfo[role]
  return result({
    libraries: seed.libraries as LibrarySummary[],
    unitCount: db().units.length,
    documentCount: db().documents.length,
    todoCount: makeTodos(role).length,
    scope: own.city || own.lib || "专家认证"
  })
}

export function getQuestionsApi() {
  return result(seed.questions)
}

export function getSampleFilesApi() {
  return result(seed.sampleFiles as SampleFile[])
}

export function getTaxonomyApi() {
  return result(structuredClone(seed.taxonomy))
}

export function getKnowledgeUnitsApi(filters: UnitFilters) {
  const own = roleInfo[filters.role]
  const units = db().units.filter(unit => {
    if (!visible(unit, filters.role)) return false
    if (filters.lib === "pub" && unit.lib !== "通用库") return false
    if (filters.lib === "mine" && unit.lib !== own.lib) return false
    if (filters.lib === "other" && (unit.lib === "通用库" || unit.lib === own.lib)) return false
    if (filters.type && filters.type !== "all" && unit.type !== filters.type) return false
    if (filters.level && filters.level !== "all" && unit.lv !== Number(filters.level)) return false
    if (filters.source && filters.source !== "all" && unit.how !== filters.source) return false
    if (filters.keyword && !(unit.title + (locked(unit, filters.role) ? "" : unit.content)).includes(filters.keyword.trim())) return false
    return true
  }).map(unit => viewUnit(unit, filters.role))
  return result(units)
}

export function getKnowledgeUnitApi(id: string, role: RoleCode) {
  const unit = requireUnit(id)
  if (!visible(unit, role)) throw new Error("无权查看该知识单元")
  return result(viewUnit(unit, role))
}

export function createKnowledgeUnitApi(input: { role: RoleCode, type: KnowledgeType, title: string, content: string, src: string, scope: string }) {
  if (input.role === "ex") throw new Error("专家贡献需总部授权")
  if (!input.title.trim() || !input.content.trim()) throw new Error("请填写标题和内容")
  const own = roleInfo[input.role]
  const unit: KnowledgeUnit = {
    id: `N${Date.now()}`,
    type: input.type,
    title: input.title.trim(),
    content: input.content.trim(),
    src: input.src.trim() || "人工录入",
    scope: input.scope.trim() || own.city || own.lib || "全网",
    until: "2028-12",
    by: own.name,
    lib: own.lib || "通用库",
    city: own.city,
    lv: input.role === "hq" ? 1 : 0,
    stage: own.city ? "c0" : own.lib === "通用库" ? "g" : "p",
    cites: 0,
    hit: "—",
    how: "人工录入",
    use: "待调用",
    log: [[today(), own.name, "录入", "人工新建"]]
  }
  db().units.unshift(unit)
  save()
  return result(viewUnit(unit, input.role))
}

export function runKnowledgeActionApi(input: { id: string, role: RoleCode, action: UnitAction, reason?: string, shareScope?: string }) {
  const unit = requireUnit(input.id)
  if (!actionsFor(unit, input.role).includes(input.action)) throw new Error("当前角色或状态不允许此操作")
  const own = roleInfo[input.role]
  if (["reject-city", "reject-share", "certify", "verify"].includes(input.action) && !input.reason?.trim()) throw new Error("请填写处理意见或验证结果")
  const label: Record<UnitAction, string> = {
    "confirm-city": "地市确认", "submit-province": "提交省级", "approve-province": "省级审核通过", "reject-city": "退回地市",
    "recognize": "省级认可", "request-expert": "提请专家认证", "certify": "专家认证", "verify": "后验验证",
    "request-share": "申请全网共享", "publish": "发布通用库", "trial": "通用库试用", "reject-share": "退回省级库", "cite": "引用", "request-access": "申请查看"
  }
  switch (input.action) {
    case "confirm-city": unit.lv = 1; break
    case "submit-province": unit.stage = "c1"; break
    case "approve-province": unit.stage = "p"; unit.lv = Math.max(unit.lv, 1) as KnowledgeUnit["lv"]; break
    case "reject-city": unit.stage = "c0"; unit.lv = 0; break
    case "recognize": unit.lv = 1; break
    case "request-expert": db().expertQueue.push(unit.id); break
    case "certify": unit.lv = 2; db().expertQueue = db().expertQueue.filter(id => id !== unit.id); break
    case "verify": unit.lv = 3; unit.hit = input.reason!.trim(); break
    case "request-share":
      if (!input.shareScope) throw new Error("请选择共享范围")
      unit.stage = "s"; unit.shareScope = input.shareScope; break
    case "publish":
    case "trial": unit.origin = unit.lib; unit.lib = "通用库"; unit.stage = "g"; unit.trial = input.action === "trial"; break
    case "reject-share": unit.stage = "p"; break
    case "cite": unit.cites += 1; break
    case "request-access":
      db().access[accessKey(input.role, unit.id)] = { status: "pending", from: own.lib, lib: unit.lib, unitId: unit.id }
      break
  }
  unit.log.push([today(), own.name, label[input.action], input.reason || input.shareScope || ""])
  save()
  return result(viewUnit(unit, input.role))
}

export function getDocumentsApi(filters: DocumentFilters) {
  const own = roleInfo[filters.role]
  const docs: DocumentView[] = db().documents.filter(doc => {
    if (filters.lib === "pub" && doc.lib !== "通用库") return false
    if (filters.lib === "mine" && doc.lib !== own.lib) return false
    if (filters.lib === "other" && (doc.lib === "通用库" || doc.lib === own.lib)) return false
    return (!filters.type || filters.type === "all" || doc.type === filters.type)
      && (!filters.source || filters.source === "all" || doc.source === filters.source)
      && (!filters.keyword || doc.name.includes(filters.keyword.trim()))
  }).map((doc) => {
    const isLocked = filters.role !== "hq" && filters.role !== "ex" && doc.lib !== "通用库" && doc.lib !== own.lib
    return { ...structuredClone(doc), candidates: isLocked ? [] : structuredClone(doc.candidates), locked: isLocked, canExtract: !isLocked && doc.lib === own.lib }
  })
  return result(docs)
}

export function getDocumentApi(id: string, role: RoleCode) {
  const doc = requireDocument(id)
  const own = roleInfo[role]
  if (doc.lib !== own.lib) throw new Error("无权处理该文档")
  return result(structuredClone(doc))
}

export function uploadDocumentApi(input: UploadDocumentInput) {
  const own = roleInfo[input.role]
  if (input.role === "ex") throw new Error("专家贡献需总部授权")
  if (!input.name.trim() || !input.type || !input.tags.length) throw new Error("请选择文件、类型和标签")
  const doc: KnowledgeDocument = {
    id: `D${Date.now()}`, name: input.name.trim(), size: input.size || "—", type: input.type,
    lib: own.lib, scene: input.scene || input.tags[0], by: `${own.name} · ${today()}`,
    extractedCount: 0, status: "待抽取", source: "本库上传", tags: input.tags, candidates: []
  }
  db().documents.unshift(doc)
  save()
  return result(doc)
}

export function syncPublishedDocumentsApi(role: RoleCode) {
  if (role !== "hq" && role !== "fj" && role !== "md") throw new Error("当前角色不能同步成果")
  if (db().syncDone) return result(0)
  const lib = roleInfo[role].lib
  const code = lib === "福建" ? "FJ" : lib === "蒙东" ? "MD" : "HQ"
  const prefix = lib === "通用库" ? "全网" : lib
  const entries = [
    [`【成果】2026 年三季度${prefix}用电形势分析（优秀成果）.pdf`, "常规报告", "月度运行分析", "3.0 MB", "044"],
    [`【成果】${prefix}迎峰度夏负荷预测工作经验.docx`, "专题报告", "迎峰度夏", "1.6 MB", "051"],
    ["【成果】高载能企业用电监测方法.pdf", "专题报告", "高载能", "2.2 MB", "058"]
  ]
  entries.forEach(([name, type, scene, size, number], index) => db().documents.unshift({
    id: `CG-${code}-${index}`, name, type, lib, scene, size,
    by: `成果库同步 · CG-${code}-2026-${number}`, extractedCount: 0,
    status: "待抽取", source: "经验成果库", tags: [scene], candidates: []
  }))
  db().syncDone = true
  save()
  return result(entries.length)
}

export function startExtractionApi(id: string, role: RoleCode, selectedTypes?: KnowledgeType[]) {
  const doc = requireDocument(id)
  if (doc.lib !== roleInfo[role].lib) throw new Error("无权抽取该文档")
  const templates = seed.candidateTemplates as Record<string, Omit<Candidate, "id" | "status">[]>
  const defaults = templates[doc.type] || templates["专题报告"]
  const candidates = selectedTypes?.length ? defaults.filter(item => selectedTypes.includes(item.type)) : defaults
  if (!candidates.length) throw new Error("所选模板没有可抽取的知识类型")
  doc.candidates = candidates.map((item, index) => ({ ...item, id: `${doc.id}-C${index + 1}`, status: "pending" }))
  doc.status = "待逐条校核"
  save()
  return result(structuredClone(doc))
}

export function reviewCandidateApi(input: { documentId: string, candidateId: string, role: RoleCode, action: "confirm" | "discard", content?: string, reason?: string }) {
  const doc = requireDocument(input.documentId)
  if (doc.lib !== roleInfo[input.role].lib) throw new Error("无权校核该文档")
  const candidate = doc.candidates.find(item => item.id === input.candidateId)
  if (!candidate || candidate.status !== "pending") throw new Error("候选知识已处理")
  if (input.action === "discard" && !input.reason?.trim()) throw new Error("丢弃候选知识时请填写原因")
  if (input.action === "confirm" && input.content !== undefined) candidate.content = input.content
  candidate.status = input.action === "confirm" ? "confirmed" : "discarded"
  if (input.action === "discard") candidate.discardReason = input.reason!.trim()
  save()
  return result(structuredClone(doc))
}

export function completeExtractionApi(id: string, role: RoleCode) {
  const doc = requireDocument(id)
  if (doc.lib !== roleInfo[role].lib) throw new Error("无权完成该文档入库")
  if (doc.status !== "待逐条校核") throw new Error("文档当前不在校核阶段")
  const confirmed = doc.candidates.filter(item => item.status === "confirmed")
  if (!confirmed.length) throw new Error("请至少确认一条候选知识")
  const own = roleInfo[role]
  confirmed.forEach((candidate, index) => {
    const unit: KnowledgeUnit = {
      id: `N${Date.now()}-${index}`, type: candidate.type, title: candidate.title, content: candidate.content,
      src: `${doc.name} · ${candidate.src}`, scope: `${own.city || own.lib} · ${doc.tags.join("、")}`,
      until: "2028-12", by: own.name, lib: doc.lib, city: own.city,
      lv: 1, stage: own.city ? "c0" : doc.lib === "通用库" ? "g" : "p",
      cites: 0, hit: "—", how: "文档抽取", use: "待调用",
      log: [[today(), own.name, "抽取确认", `来自${doc.name}，置信度 ${candidate.conf}`]]
    }
    db().units.unshift(unit)
  })
  doc.extractedCount += confirmed.length
  doc.status = "已抽取"
  save()
  return result(confirmed.length)
}

export function askQuestionApi(question: string, role: RoleCode) {
  const text = question.trim()
  if (!text) throw new Error("请输入问题")
  const key = /关税/.test(text) ? "a2" : /农排|灌溉/.test(text) ? "a4" : /空调|度夏/.test(text) ? "a3" : /回落|增速|为什么/.test(text) ? "a1" : ""
  if (!key) return result<QaResult>({ kind: "none", question: text, references: [] })
  const answer = (seed.answers as unknown as Record<string, QaAnswer>)[key]
  const matchedId = ({ a2: "Q1", a3: "Q2", a4: "Q3" } as Record<string, string>)[key]
  return result<QaResult>({
    kind: matchedId ? "similar" : "generated", question: text, answer,
    matchedUnit: matchedId ? viewUnit(requireUnit(matchedId), role) : undefined,
    references: answer.refs.map(id => viewUnit(requireUnit(id), role))
  })
}

export function runQaActionApi(input: { role: RoleCode, question: string, action: "adopt" | "revise" | "confirm" | "good" | "bad" | "evaluate" | "delegate", unitId?: string, content?: string, referenceIds?: string[], assignee?: RoleCode }) {
  const own = roleInfo[input.role]
  if (input.action === "adopt" || input.action === "revise") {
    const unit = requireUnit(input.unitId || "")
    if (unit.type !== "问答对" || locked(unit, input.role)) throw new Error("不能采用该问答")
    if (input.action === "revise") {
      if (!input.content?.trim()) throw new Error("请填写修改后的回答")
      unit.versions ||= []
      unit.versions.push({ version: unit.version || 1, content: unit.content, at: today() })
      unit.version = (unit.version || 1) + 1
      unit.content = input.content.trim()
    }
    unit.cites += 1
    unit.log.push([today(), own.name, input.action === "adopt" ? "采用问答" : "修订并采用", `问题：${input.question}`])
  } else if (input.action === "confirm") {
    if (!input.content?.trim()) throw new Error("请填写确认后的回答")
    const unit: KnowledgeUnit = {
      id: `N${Date.now()}`, type: "问答对", title: input.question, content: input.content.trim(),
      src: `智能问答 · ${own.name}`, scope: own.city || own.lib || "全网", until: "2028-12",
      by: own.name, lib: own.lib || "通用库", city: own.city, lv: 1,
      stage: own.city ? "c0" : own.lib === "通用库" ? "g" : "p", cites: 0, hit: "—",
      how: "流程沉淀", use: "智能问答 · 评测集", log: [[today(), own.name, "问答确认入库", ""]]
    }
    db().units.unshift(unit)
    db().evaluationCount += 1
  } else if (input.action === "good" || input.action === "bad") {
    db().feedback.push({ question: input.question, helpful: input.action === "good", at: today() })
    if (input.action === "good") (input.referenceIds || (input.unitId ? [input.unitId] : [])).forEach(id => { requireUnit(id).cites += 1 })
  } else if (input.action === "evaluate") {
    if (!db().evaluated.includes(input.question)) {
      db().evaluated.push(input.question)
      db().evaluationCount += 1
    }
  } else if (input.action === "delegate") {
    if (!input.assignee) throw new Error("请选择补充人")
    db().supplements.push({ id: `SUP-${Date.now()}`, question: input.question, from: input.role, assignee: input.assignee })
  }
  save()
  return result({ evaluationCount: db().evaluationCount })
}

function makeTodos(role: RoleCode): TodoItem[] {
  const own = roleInfo[role]
  const unitTasks: TodoItem[] = db().units.filter(unit => visible(unit, role)).flatMap(unit => {
    const actions = actionsFor(unit, role).filter(action => !["cite", "request-share", "request-access", "verify"].includes(action))
    return actions.length ? [{ id: `unit-${unit.id}`, title: unit.title, category: "知识审核", sourceId: unit.id, actions, status: unit.stage, owner: unit.by }] : []
  })
  const accessTasks: TodoItem[] = Object.entries(db().access).filter(([, request]) => request.status === "pending" && request.lib === own.lib && !own.city).map(([key, request]) => ({
    id: `access-${key}`, title: `${request.from}申请查看「${requireUnit(request.unitId).title}」`, category: "授权申请",
    sourceId: key, actions: ["grant-access", "deny-access"], status: "待处理", owner: request.from
  }))
  const supplementTasks: TodoItem[] = db().supplements.filter(item => item.assignee === role).map(item => ({
    id: item.id, title: `补充回答：${item.question}`, category: "问答补充", sourceId: item.id,
    actions: ["complete-supplement"], status: "待补充", owner: roleInfo[item.from].name
  }))
  return [...unitTasks, ...accessTasks, ...supplementTasks]
}

export async function completeSupplementApi(input: { id: string, role: RoleCode, content: string }) {
  const item = db().supplements.find(task => task.id === input.id && task.assignee === input.role)
  if (!item) throw new Error("无权处理该补充任务")
  if (!input.content.trim()) throw new Error("请填写补充回答")
  await runQaActionApi({ role: input.role, question: item.question, action: "confirm", content: `标准回答：${input.content.trim()}` })
  db().supplements = db().supplements.filter(task => task.id !== input.id)
  save()
  return result("已补充并入库")
}

export function getTodosApi(role: RoleCode) {
  return result(makeTodos(role))
}

export function handleAccessApi(input: { role: RoleCode, key: string, granted: boolean, reason?: string }) {
  const request = db().access[input.key]
  if (!request || request.status !== "pending" || request.lib !== roleInfo[input.role].lib || roleInfo[input.role].city) throw new Error("无权处理该申请")
  if (!input.granted && !input.reason?.trim()) throw new Error("拒绝时请填写原因")
  request.status = input.granted ? "granted" : "denied"
  requireUnit(request.unitId).log.push([today(), roleInfo[input.role].name, input.granted ? "同意授权" : "拒绝授权", input.reason || ""])
  save()
  return result(request.status)
}

export function getOperationsApi(role: RoleCode) {
  const units = db().units
  const tasks = [
    { id: "dup", title: "疑似重复 3 组（同一气温弹性在 3 个省重复录入）", action: "合并", done: "✓ 已合并，保留最高等级版本" },
    { id: "exp", title: "12 条知识将于 30 天内过期", action: "通知贡献人", done: "✓ 已通知 9 位贡献人" },
    { id: "cls", title: "九大类因素分类核对：27 条未打类别", action: "自动补标", done: "✓ 已补标，待人工抽查" },
    { id: "rep", title: "生成 10 月运营月报（贡献、调用、命中率）", action: "生成", done: "✓ 月报已生成" }
  ]
  const data: OperationsData = {
    kpis: [
      { label: "知识单元（全平台）", value: "14,294", note: `本月新增 612 · 原型样例 ${units.length} 条` },
      { label: "问答评测集", value: `${db().evaluationCount} 题`, note: "通过率 84% · 目标常见问题全覆盖" },
      { label: "后验验证占比", value: "24%", note: `原型样例 ${units.filter(unit => unit.lv === 3).length}/${units.length}` },
      { label: "研判后验命中率", value: "82%", note: "较上季 +5 个百分点" }
    ],
    rank: [
      { name: "福建 林工", unit: "福建", count: 86, cites: 412, hit: "89%" },
      { name: "总部 需求分析组", unit: "总部", count: 203, cites: 1880, hit: "86%" },
      { name: "江苏 吴工", unit: "江苏", count: 64, cites: 330, hit: "84%" },
      { name: "泉州 郑工", unit: "泉州（福建）", count: 23, cites: 61, hit: "85%" },
      { name: "蒙东 赵工", unit: "蒙东", count: 41, cites: 156, hit: "88%" },
      { name: "王教授（专家）", unit: "柔性专家", count: "认证 46", cites: 270, hit: "87%" }
    ],
    tasks: tasks.map(task => ({ ...task, done: db().operationResults[task.id] || (role === "hq" ? "" : "总部运营组负责") })),
    taxonomy: structuredClone(seed.taxonomy),
    extensions: structuredClone(seed.extensions)
  }
  return result(data)
}

export function runOperationTaskApi(id: string, role: RoleCode) {
  if (role !== "hq") throw new Error("仅总部知识运营组可处理")
  const task = ["dup", "exp", "cls", "rep"].find(item => item === id)
  if (!task) throw new Error("运营任务不存在")
  db().operationResults[id] = { dup: "✓ 已合并，保留最高等级版本", exp: "✓ 已通知 9 位贡献人", cls: "✓ 已补标，待人工抽查", rep: "✓ 月报已生成" }[id] || "已处理"
  save()
  return result(db().operationResults[id])
}

export function getFactorsApi() {
  return result(structuredClone(seed.factors) as Factor[])
}
