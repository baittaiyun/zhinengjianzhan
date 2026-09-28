<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue'
import type { ConfirmedNeedSpec } from '../../../electron/preload/api'

const props = defineProps<{
  open: boolean
  side: 'proto' | 'dev'
  before: ConfirmedNeedSpec | null
  after: ConfirmedNeedSpec | null
  /** 对话 / 预览编辑等写入的变动流水（protoChanges 或 devChanges） */
  changeLog?: string
}>()
const emit = defineEmits<{ close: [] }>()

const leftTitle = computed(() => (props.side === 'proto' ? '需求阶段' : '原型需求'))
const rightTitle = computed(() => (props.side === 'proto' ? '原型变动后' : '开发变动后'))

function audienceName(value: ConfirmedNeedSpec['audience'] | undefined) {
  if (value === 'c') return 'To C'
  if (value === 'both') return 'To B 和 To C'
  if (value === 'b') return 'To B'
  return '未选择'
}

function columnText(spec: ConfirmedNeedSpec | null) {
  return (spec?.columns || []).map((item) => item.name.trim()).filter(Boolean).join('、') || '未写'
}

function pageNames(left: ConfirmedNeedSpec | null, right: ConfirmedNeedSpec | null) {
  const names: string[] = []
  for (const page of left?.pages || []) if (page.name && !names.includes(page.name)) names.push(page.name)
  for (const page of right?.pages || []) if (page.name && !names.includes(page.name)) names.push(page.name)
  return names
}

function pageText(spec: ConfirmedNeedSpec | null, name: string) {
  const page = spec?.pages.find((item) => item.name === name)
  if (!page) return '未写'
  const kind = page.kind?.trim()
  const brief = page.brief?.trim() || '未写'
  return kind ? `${kind}。${brief}` : brief
}

function sameText(left: string, right: string) {
  return left.replace(/\s+/g, '') === right.replace(/\s+/g, '')
}

type ChangeRow = { name: string; before: string; after: string }

const groups = computed(() => {
  const left = props.before
  const right = props.after || props.before
  const basic: ChangeRow[] = [
    ['品牌名称', left?.brand?.trim() || '未填写', right?.brand?.trim() || '未填写'],
    ['所属行业', left?.industry?.trim() || '未填写', right?.industry?.trim() || '未填写'],
    ['一句话定位', left?.slogan?.trim() || '未填写', right?.slogan?.trim() || '未填写'],
    ['目标客户', audienceName(left?.audience), audienceName(right?.audience)]
  ]
    .filter((row) => !sameText(row[1], row[2]))
    .map((row) => ({ name: row[0], before: row[1], after: row[2] }))
  const columns: ChangeRow[] = sameText(columnText(left), columnText(right))
    ? []
    : [{ name: '栏目', before: columnText(left), after: columnText(right) }]
  const blocks: ChangeRow[] = pageNames(left, right)
    .map((name) => ({ name, before: pageText(left, name), after: pageText(right, name) }))
    .filter((row) => !sameText(row.before, row.after))
  const logRows = changeLines.value.map((line, index) => logRow(line, index))
  const next = [
    ...(logRows.length ? [{ name: '变动记录', rows: logRows }] : []),
    { name: '基础', rows: basic },
    { name: '栏目', rows: columns },
    { name: '板块', rows: blocks }
  ].filter((group) => group.rows.length)
  return next
})

const changeLines = computed(() =>
  (props.changeLog || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
)

function logRow(line: string, index: number): ChangeRow {
  const previewText = line.match(/^已改动 预览「([^」]+)」#(e\d+) 文案：(.+) → (.+)$/)
  if (previewText) {
    return { name: `${previewText[1]} ${previewText[2]}`, before: previewText[3], after: previewText[4] }
  }
  const previewImg = line.match(/^已改动 预览「([^」]+)」#(e\d+) 换了图片$/)
  if (previewImg) {
    return { name: `换图 · ${previewImg[1]} ${previewImg[2]}`, before: '—', after: '已换图片' }
  }
  const previewAi = line.match(/^已改动 预览「([^」]+)」#(e\d+)（AI）：(.+)$/)
  if (previewAi) {
    return { name: `AI · ${previewAi[1]} ${previewAi[2]}`, before: '—', after: previewAi[3] }
  }
  const plain = line.replace(/^已改动[：:]?\s*/, '').trim() || line
  const short = plain.length > 28 ? `${plain.slice(0, 28)}…` : plain
  return { name: `记录 ${index + 1}：${short}`, before: '—', after: plain }
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}

watch(
  () => props.open,
  (open) => {
    if (open) window.addEventListener('keydown', onKey)
    else window.removeEventListener('keydown', onKey)
  }
)

onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="mask" @click.self="emit('close')">
      <div class="dialog" role="dialog" aria-modal="true" aria-label="需求变动">
        <header class="head">
          <h4>需求变动</h4>
          <button type="button" class="close" aria-label="关闭" @click="emit('close')">×</button>
        </header>
        <div class="body thin-scroll">
          <p v-if="!groups.length" class="empty">暂无变动需求</p>
          <table v-else>
            <thead>
              <tr>
                <th>条目</th>
                <th>{{ leftTitle }}</th>
                <th>{{ rightTitle }}</th>
              </tr>
            </thead>
            <tbody v-for="group in groups" :key="group.name">
              <tr>
                <th class="group" colspan="3">{{ group.name }}</th>
              </tr>
              <tr v-for="row in group.rows" :key="group.name + row.name">
                <th>{{ row.name }}</th>
                <td class="before">{{ row.before }}</td>
                <td class="after">{{ row.after }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.mask{
  position:fixed;inset:0;z-index:5000;
  background:rgba(15,23,42,.38);backdrop-filter:blur(4px);
  display:flex;align-items:center;justify-content:center;padding:24px;
  -webkit-app-region:no-drag;
}
.dialog{
  width:min(94vw,980px);height:min(80vh,720px);
  background:#1C1F24;border:1px solid #3A3F46;border-radius:14px;
  box-shadow:0 20px 50px rgba(0,0,0,.45);
  display:flex;flex-direction:column;min-height:0;color:#E8EAED;
}
.head{display:flex;align-items:center;gap:12px;padding:16px 18px 12px;border-bottom:1px solid #3A3F46;}
.head h4{margin:0;font-size:16px;color:#F5F6F7;white-space:nowrap;}
.close{margin-left:auto;
  width:28px;height:28px;border:none;border-radius:8px;background:transparent;
  color:#9AA3AF;font-size:18px;line-height:28px;cursor:pointer;font-family:inherit;
}
.close:hover{background:#2A2E33;color:#F5F6F7;}
.body{flex:1;padding:14px 16px 16px;overflow:auto;min-height:0;}
table{width:100%;border-collapse:collapse;font-size:13px;}
th,td{border:1px solid #3A3F46;padding:8px 10px;text-align:left;vertical-align:top;line-height:1.6;}
thead th{background:#23272C;color:#F5F6F7;font-weight:600;}
tbody th{width:168px;color:#9AA3AF;font-weight:600;background:#23272C;white-space:nowrap;}
tbody th.group{width:auto;color:#F5F6F7;background:#2A2E33;}
td.before{background:#4A1D24;color:#FECACA;}
td.after{background:#14301F;color:#BBF7D0;}
.empty{margin:28px 0 0;font-size:14px;color:#9AA3AF;text-align:center;}
</style>
