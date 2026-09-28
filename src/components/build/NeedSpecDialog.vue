<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue'

export type SpecColumn = { name: string; children: SpecColumn[] }
export type SpecSwatch = { label: string; color: string }
export type SpecDesign = { lines: string[]; colors: SpecSwatch[] }
export type SpecPage = { name: string; kind?: string; summary: string; blocks: string[] }
export type SpecPlan = { config: string[]; homeBlocks: string[]; pages: SpecPage[] }
export type SpecBriefPage = { name: string; kind?: string; brief?: string }

const props = defineProps<{
  open: boolean
  lead: string
  columns: SpecColumn[]
  plan: SpecPlan
  pages: SpecBriefPage[]
  design: SpecDesign
  tail: string
}>()
const emit = defineEmits<{ close: [] }>()

function columnBody(nodes: SpecColumn[], depth = 0): string[] {
  return nodes.flatMap((node) => [
    `${'　'.repeat(depth)}${node.name}`,
    ...columnBody(node.children, depth + 1)
  ])
}

const tableRows = computed(() => {
  const bodies = props.columns.map((col) => columnBody(col.children))
  const height = Math.max(0, ...bodies.map((lines) => lines.length))
  return Array.from({ length: height }, (_, index) => bodies.map((lines) => lines[index] || ''))
})

function splitRows(text: string) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && line !== '技术脚手架')
    .map((line) => {
      const cut = line.indexOf('：')
      if (cut < 0) return { label: line, value: '' }
      return { label: line.slice(0, cut), value: line.slice(cut + 1) }
    })
}

const homeBrief = computed(() => props.pages.find((item) => item.name.trim() === '首页')?.brief?.trim() || '')
const basicRows = computed(() => splitRows(props.lead))
const designRows = computed(() => splitRows(props.design.lines.join('\n')))
const tailRows = computed(() => splitRows(props.tail))
const techRows = computed(() => tailRows.value.filter((row) => !row.label.endsWith('优化')))
const optRows = computed(() => tailRows.value.filter((row) => row.label.endsWith('优化')))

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
    <div v-if="open" class="spec-mask" @click.self="emit('close')">
      <div class="spec-dialog" role="dialog" aria-modal="true" aria-label="需求文本">
        <header class="spec-head">
          <h4>需求文本</h4>
          <button type="button" class="spec-close" aria-label="关闭" @click="emit('close')">×</button>
        </header>
        <div class="spec-body thin-scroll">
          <section class="spec-group">
            <h5>基础</h5>
            <dl class="spec-kv">
              <div v-for="row in basicRows" :key="row.label">
                <dt>{{ row.label }}</dt>
                <dd>{{ row.value }}</dd>
              </div>
            </dl>
          </section>

          <section class="spec-group">
            <h5>栏目</h5>
            <div class="spec-table-wrap">
              <table class="spec-table">
                <thead>
                  <tr>
                    <th v-for="col in columns" :key="col.name">{{ col.name }}</th>
                  </tr>
                </thead>
                <tbody v-if="tableRows.length">
                  <tr v-for="(row, ri) in tableRows" :key="ri">
                    <td v-for="(cell, ci) in row" :key="ci">{{ cell }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <ul class="spec-notes">
              <li v-for="(line, i) in plan.config" :key="'cfg-' + i">{{ line }}</li>
            </ul>
          </section>

          <section class="spec-group">
            <h5>首页</h5>
            <p v-if="homeBrief" class="spec-line">{{ homeBrief }}</p>
            <p v-else class="spec-line">栏目点头后，由经理另问首页板块，点头再写入。</p>
          </section>

          <section class="spec-group">
            <h5>各页设计</h5>
            <p v-if="!pages.length" class="spec-line">栏目和种类点头后，由经理写出各页板块，点头再写入。</p>
            <div v-else class="spec-pages">
              <div v-for="page in pages" :key="page.name" class="spec-page">
                <p class="spec-page-name">{{ page.name }}<em v-if="page.kind">{{ page.kind }}</em></p>
                <p class="spec-line">{{ page.brief }}</p>
              </div>
            </div>
          </section>

          <section class="spec-group">
            <h5>设计风格</h5>
            <dl class="spec-kv">
              <div v-for="row in designRows" :key="row.label" :class="{ 'is-full': !row.value }">
                <dt>{{ row.label }}</dt>
                <dd v-if="row.value">{{ row.value }}</dd>
              </div>
            </dl>
            <div v-if="design.colors.length" class="spec-swatches">
              <div v-for="sw in design.colors" :key="sw.label" class="spec-swatch">
                <span class="spec-chip" :style="{ background: sw.color }" />
                <span>{{ sw.label }}</span>
              </div>
            </div>
          </section>

          <section class="spec-group">
            <h5>技术</h5>
            <dl class="spec-kv">
              <div v-for="row in techRows" :key="row.label">
                <dt>{{ row.label }}</dt>
                <dd>{{ row.value }}</dd>
              </div>
            </dl>
          </section>

          <section class="spec-group">
            <h5>优化</h5>
            <dl class="spec-kv">
              <div v-for="row in optRows" :key="row.label">
                <dt>{{ row.label }}</dt>
                <dd>{{ row.value }}</dd>
              </div>
            </dl>
          </section>

        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.spec-mask{
  position:fixed;inset:0;z-index:5000;
  background:rgba(15,23,42,.38);backdrop-filter:blur(4px);
  display:flex;align-items:center;justify-content:center;padding:24px;
  -webkit-app-region:no-drag;
}
.spec-dialog{
  width:min(94vw,920px);max-height:min(80vh,720px);
  background:#1C1F24;border:1px solid #3A3F46;border-radius:14px;
  box-shadow:0 20px 50px rgba(0,0,0,.45);
  display:flex;flex-direction:column;min-height:0;color:#E8EAED;
}
.spec-head{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:16px 18px 12px;border-bottom:1px solid #3A3F46;
}
.spec-head h4{margin:0;font-size:16px;color:#F5F6F7;}
.spec-close{
  width:28px;height:28px;border:none;border-radius:8px;background:transparent;
  color:#9AA3AF;font-size:18px;line-height:28px;cursor:pointer;font-family:inherit;
}
.spec-close:hover{background:#2A2E33;color:#F5F6F7;}
.spec-body{padding:14px 16px 16px;overflow:auto;min-height:0;display:flex;flex-direction:column;gap:12px;}
.spec-group{
  margin:0;padding:12px 14px;border:1px solid #3A3F46;border-radius:10px;background:#23272C;
}
.spec-group h5{margin:0 0 10px;font-size:13px;font-weight:700;color:#F5F6F7;}
.spec-kv{margin:0;display:grid;gap:8px;}
.spec-kv div{display:grid;grid-template-columns:88px minmax(0,1fr);gap:8px;align-items:start;}
.spec-kv div.is-full{grid-template-columns:1fr;}
.spec-kv dt{margin:0;font-size:12px;line-height:1.6;color:#9AA3AF;}
.spec-kv dd{margin:0;font-size:13px;line-height:1.6;color:#E8EAED;}
.spec-notes{margin:10px 0 0;padding-left:1.1em;font-size:13px;line-height:1.7;color:#E8EAED;}
.spec-notes li{margin:0 0 4px;}
.spec-line{margin:0;font-size:13px;line-height:1.6;color:#E8EAED;}
.spec-blocks{margin:0;padding-left:1.2em;font-size:13px;line-height:1.7;color:#E8EAED;}
.spec-blocks li{margin:0 0 6px;}
.spec-pages{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
.spec-page{margin:0;padding:8px 10px;border-radius:8px;background:#1C1F24;border:1px solid #3A3F46;}
.spec-page-name{margin:0 0 4px;font-size:13px;font-weight:700;color:#F5F6F7;}
.spec-page-name em{margin-left:8px;font-style:normal;font-size:11px;font-weight:600;color:#93C5FD;}
.spec-chips{margin:6px 0 0;font-size:12px;color:#9AA3AF;}
.spec-swatches{display:flex;gap:16px;margin-top:12px;}
.spec-swatch{display:flex;flex-direction:column;align-items:flex-start;gap:4px;font-size:11px;color:#9AA3AF;}
.spec-chip{display:block;width:72px;height:28px;border-radius:6px;border:1px solid rgba(255,255,255,.12);}
.spec-table-wrap{overflow-x:auto;}
.spec-table{width:100%;border-collapse:collapse;font-size:13px;background:#fff;}
.spec-table th,.spec-table td{
  border:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top;
  white-space:nowrap;color:var(--text);
}
.spec-table th{background:#F4F7FB;font-weight:600;}
.spec-table td{background:#fff;}
.spec-table td:empty{background:#FAFBFD;}
</style>
