import { ref } from "vue"
import { getLibrary } from "./api"
import { errorText } from "./http"

/** 库房字典共用后端省份原值；common 是接口约定的通用库标识。 */
export function useLibraryOptions(enabled: boolean) {
  const options = ref<{ value: string, label: string }[]>([{ value: "all", label: "全部" }])
  const provinces = ref<string[]>([])
  const loading = ref(enabled)
  const error = ref("")
  if (enabled) {
    getLibrary().then((data) => {
      provinces.value = data.provinces
      options.value = [{ value: "all", label: "全部" }, { value: "common", label: "通用库" }, ...data.provinces.map(value => ({ value, label: value }))]
    }).catch((reason) => {
      error.value = errorText(reason)
    }).finally(() => {
      loading.value = false
    })
  }
  return { options, provinces, loading, error }
}
