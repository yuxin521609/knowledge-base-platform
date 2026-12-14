<script setup lang="ts">
import type { Fact } from "./types"
import { kinds, libraryName } from "./display"
import { citationPath, errorText, saveDownload } from "./http"

defineProps<{
  facts: Fact[]
}>()
const emit = defineEmits<{
  share: [
        fact: Fact
  ]
}>()
const busy = ref(false)
async function download(url: string, filename: string) {
  if (busy.value)
    return
  busy.value = true
  try {
    await saveDownload(citationPath(url), filename)
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="client-facts">
    <article v-for="(fact, index) in facts" :key="fact.id || index" class="client-card">
      <div class="client-card-head">
        <el-tag>{{ kinds[fact.kind as keyof typeof kinds] || fact.kind }}</el-tag><h3>{{ fact.title || `${fact.subject} · ${fact.relation}` }}</h3><el-tag type="info">
          {{ libraryName(fact.library) }}
        </el-tag>
      </div>
      <p class="client-pre">
        {{ fact.subject }} · {{ fact.relation }} · {{ fact.object }}
      </p>
      <dl class="client-meta">
        <div><dt>统计期</dt><dd>{{ fact.time_text || '未提供' }}</dd></div><div><dt>地区</dt><dd>{{ fact.region || '未提供' }}</dd></div><div><dt>知识分类</dt><dd>{{ fact.category_path?.join(' / ') || fact.category_id || '未提供' }}</dd></div><div v-if="fact.usage_boundary">
          <dt>适用边界</dt><dd>{{ fact.usage_boundary }}</dd>
        </div>
      </dl>
      <div v-for="(citation, citationIndex) in fact.citations || []" :key="citationIndex" class="client-evidence">
        <strong>[{{ index + 1 }}.{{ citationIndex + 1 }}] {{ citation.filename }}</strong><p>{{ citation.quote }}</p><small>{{ citation.section_path?.join(' / ') }}{{ citation.page_number ? ` · 第${citation.page_number}页` : '' }}</small><el-button v-if="citation.can_download !== false && citation.download_url" link type="primary" :disabled="busy" @click="download(citation.download_url, citation.filename)">
          下载引用原件
        </el-button>
      </div>
      <slot name="actions" :fact="fact">
        <el-button v-if="/^card_[0-9a-f]{64}$/.test(fact.id || '')" @click="emit('share', fact)">
          申请共享
        </el-button>
      </slot>
    </article>
  </div>
</template>
