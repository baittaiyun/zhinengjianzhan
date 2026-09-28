<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ProtoElementPatch } from '@/utils/protoHtmlEdit'
import type { ProtoPickPayload } from '@/components/build/proto-edit-types'

const props = defineProps<{
  open: boolean
  pageName: string
  pick: ProtoPickPayload | null
  saveHint?: string
}>()

const emit = defineEmits<{
  close: []
  apply: [patch: ProtoElementPatch]
  'ai-edit': [note: string]
}>()

const imgDraft = ref('')
const localName = ref('')
const localPreview = ref('')
const localHint = ref('')
const aiNote = ref('')

const canText = computed(() => Boolean(props.pick?.isText))
const canImg = computed(() => Boolean(props.pick?.hasImg))
const textPreview = computed(() => props.pick?.text?.trim() || '')

watch(
  () => props.pick?.editId,
  () => {
    const src = props.pick?.imgSrc || ''
    imgDraft.value = src.startsWith('data:') ? '' : src
    localName.value = ''
    localPreview.value = ''
    localHint.value = ''
    aiNote.value = ''
  },
  { immediate: true }
)

function applyImg() {
  if (!canImg.value) return
  const value = imgDraft.value.trim()
  if (!value) {
    localHint.value = '请先粘贴图片网址，或使用本地上传'
    return
  }
  localHint.value = ''
  emit('apply', { kind: 'img', value })
}

function onImageFile(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result !== 'string') return
    localName.value = file.name
    localPreview.value = reader.result
    imgDraft.value = reader.result
    applyImg()
    imgDraft.value = ''
  }
  reader.readAsDataURL(file)
  input.value = ''
}

function sendAi() {
  const note = aiNote.value.trim()
  if (!note) return
  emit('ai-edit', note)
}
</script>

<template>
  <aside v-if="open" class="edit-panel" aria-label="原型编辑">
    <div class="edit-head">
      <strong>编辑模式</strong>
      <span class="muted">{{ pageName }}</span>
      <button type="button" class="btn-close" title="关闭编辑" @click="emit('close')">×</button>
    </div>
    <p v-if="!pick" class="hint">在预览里点击要选中的区块（顶栏、正文、页脚均可）。</p>
    <template v-else>
      <p class="pick-banner">当前选中：<strong>{{ pick.tag }}</strong> <code>#{{ pick.editId }}</code></p>
      <p class="tag-line"><span class="tag">{{ pick.tag }}</span><span class="id">#{{ pick.editId }}</span></p>
      <section v-if="canText" class="block">
        <label>编辑文字</label>
        <p class="sub-hint">
          先<strong>单击</strong>选中，再<strong>双击同一段</strong>才能改字（只点一次不能输入）；改完点空白处，侧栏会提示「已保存，并记入需求变动」。
        </p>
        <p v-if="textPreview" class="text-preview" :title="textPreview">{{ textPreview }}</p>
        <p v-if="saveHint" class="save-hint">{{ saveHint }}</p>
      </section>
      <section v-if="canImg" class="block">
        <label>替换图片</label>
        <p class="sub-hint">本地上传后会立刻换到预览里。粘贴网址时，点「保存」再写入。</p>
        <img v-if="localPreview" class="local-thumb" :src="localPreview" alt="" />
        <p v-if="localName" class="local-name">已选用：{{ localName }}</p>
        <input v-model="imgDraft" type="text" placeholder="或粘贴图片网址，再点保存" @input="localHint = ''" />
        <label class="file-btn">
          本地上传
          <input type="file" accept="image/*" hidden @change="onImageFile" />
        </label>
        <button type="button" class="btn btn-primary btn-sm" @click="applyImg">保存</button>
        <p v-if="saveHint" class="save-hint">{{ saveHint }}</p>
        <p v-else-if="localHint" class="warn-hint">{{ localHint }}</p>
      </section>
      <section class="block ai-block">
        <label>交给 AI 改（布局、样式、整块重做）</label>
        <textarea v-model="aiNote" rows="3" placeholder="说明要怎么改，会填进左侧原型对话" />
        <button type="button" class="btn btn-default btn-sm" :disabled="!aiNote.trim()" @click="sendAi">
          发到原型对话
        </button>
      </section>
    </template>
  </aside>
</template>

<style scoped>
.edit-panel{
  flex:0 0 260px;min-width:240px;max-width:300px;
  border-left:1px solid var(--line);background:#fff;
  display:flex;flex-direction:column;gap:10px;padding:10px 12px;
  overflow:auto;
}
.edit-head{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;}
.edit-head strong{font-size:13px;}
.muted{font-size:11px;color:var(--muted);}
.btn-close{margin-left:auto;border:0;background:transparent;font-size:20px;line-height:1;cursor:pointer;color:#667085;}
.hint{margin:0;font-size:12px;color:var(--muted);line-height:1.5;}
.pick-banner{
  margin:0;padding:8px 10px;border-radius:8px;background:#EFF4FF;border:1px solid #BFD0FF;
  font-size:12px;color:#1e3a8a;line-height:1.45;
}
.pick-banner code{font-family:ui-monospace,monospace;font-weight:700;color:#1747FF;}
.tag-line{margin:0;display:flex;align-items:center;gap:8px;font-size:12px;}
.tag{padding:2px 8px;border-radius:6px;background:#eef2ff;color:#1747ff;font-weight:600;}
.id{color:var(--muted);font-family:ui-monospace,monospace;font-size:11px;}
.block{display:flex;flex-direction:column;gap:6px;}
.block label{font-size:11px;font-weight:600;color:#344054;}
.sub-hint{margin:0;font-size:11px;color:var(--muted);line-height:1.45;}
.text-preview{
  margin:0;padding:8px 10px;border-radius:8px;background:#f9fafb;border:1px solid var(--line);
  font-size:12px;color:#475467;line-height:1.45;
  display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;
}
.save-hint{margin:0;font-size:11px;color:#15803d;font-weight:600;}
.warn-hint{margin:0;font-size:11px;color:#b45309;font-weight:600;}
.local-thumb{width:100%;max-height:88px;object-fit:cover;border-radius:8px;border:1px solid var(--line);background:#f3f4f6;}
.local-name{margin:0;font-size:11px;color:#344054;word-break:break-all;}
textarea,input[type=text]{
  width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px;
  font-size:12px;font-family:inherit;resize:vertical;
}
.file-btn{
  display:inline-flex;align-items:center;justify-content:center;
  padding:6px 10px;border-radius:8px;border:1px dashed var(--line);
  font-size:11px;cursor:pointer;color:var(--muted);
}
.ai-block{border-top:1px solid var(--line);padding-top:10px;}
.btn-sm{align-self:flex-start;padding:6px 12px;font-size:12px;border-radius:10px;}
</style>
