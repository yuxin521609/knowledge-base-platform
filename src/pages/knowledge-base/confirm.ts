import { ElMessageBox } from "element-plus"

/** 取消或关闭确认框时不提交业务请求。 */
export async function confirmAction(action: string, target: string) {
  try {
    await ElMessageBox.confirm(`确定要对「${target}」执行“${action}”吗？`, "操作确认", {
      confirmButtonText: "确定",
      cancelButtonText: "取消",
      type: "warning",
      closeOnClickModal: false
    })
    return true
  } catch (error) {
    if (error === "cancel" || error === "close") return false
    throw error
  }
}
