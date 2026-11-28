<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { INDUSTRY_GROUPS, industryItemMatches, industryMatchRank } from '@/components/build/industry-catalog'

const model = defineModel<string>({ default: '' })

const open = ref(false)
const q = ref('')
const root = ref<HTMLElement | null>(null)
const searchEl = ref<HTMLInputElement | null>(null)
const panelStyle = ref({ top: '0px', left: '0px', width: '280px' })

const filtered = computed(() => {
  const query = q.value.trim().toLowerCase()
  if (!query) return INDUSTRY_GROUPS
  return INDUSTRY_GROUPS.map((group) => {
    const groupHit = group.name.toLowerCase().includes(query)
    const items = (groupHit ? group.items : group.items.filter((name) => industryItemMatches(name, query)))
      .slice()
      .sort((a, b) => industryMatchRank(b, query) - industryMatchRank(a, query))
    return { name: group.name, items }
  }).filter((group) => group.items.length > 0)
})

function place() {
  const el = root.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  panelStyle.value = {
    top: `${Math.round(rect.bottom + 6)}px`,
    left: `${Math.round(rect.left)}px`,
    width: `${Math.round(rect.width)}px`
  }
}

async function toggle() {
  open.value = !open.value
  if (!open.value) return
  q.value = ''
  place()
  await nextTick()
  searchEl.value?.focus()
}

function choose(name: string) {
  model.value = name
  open.value = false
}

function onPointer(event: MouseEvent) {
  const target = event.target as Node
  if (root.value?.contains(target)) return
  const panel = document.getElementById('industry-picker-panel')
  if (panel?.contains(target)) return
  open.value = false
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
}

function onReflow() {
  if (open.value) place()
}

onMounted(() => {
  document.addEventListener('mousedown', onPointer)
  document.addEventListener('keydown', onKey)
  window.addEventListener('resize', onReflow)
  window.addEventListener('scroll', onReflow, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onPointer)
  document.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', onReflow)
  window.removeEventListener('scroll', onReflow, true)
})

watch(open, (shown) => {
  if (shown) place()
})
</script>

<template>
  <div ref="root" class="industry">
    <button type="button" class="industry-trigger input" :class="{ open }" @click="toggle">
      <span :class="model ? 'value' : 'placeholder'">{{ model || '请选择行业' }}</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path d="M6 9l6 6 6-6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <Teleport to="body">
      <div v-if="open" id="industry-picker-panel" class="industry-panel" :style="panelStyle">
        <label class="industry-search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3-3" stroke-linecap="round" />
          </svg>
          <input ref="searchEl" v-model="q" class="industry-q" placeholder="搜索行业，如 软件、餐饮" />
        </label>
        <div class="industry-list thin-scroll">
          <p v-if="!filtered.length" class="industry-empty">没有匹配的行业</p>
          <section v-for="group in filtered" :key="group.name" class="industry-group">
            <h4>{{ group.name }}</h4>
            <button
              v-for="name in group.items"
              :key="group.name + name"
              type="button"
              class="industry-item"
              :class="{ on: model === name }"
              @click="choose(name)"
            >
              {{ name }}
            </button>
          </section>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.industry{position:relative;min-width:0;}
.industry-trigger{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  text-align:left;cursor:pointer;
}
.industry-trigger svg{width:16px;height:16px;flex:0 0 16px;color:var(--muted);}
.industry-trigger.open{border-color:var(--brand);box-shadow:0 0 0 3px rgba(46,107,230,.12);}
.placeholder{color:var(--muted);}
.value{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text);}
.industry-panel{
  position:fixed;z-index:5200;background:#fff;border:1px solid var(--line);border-radius:12px;
  box-shadow:0 16px 40px rgba(15,23,42,.16);overflow:hidden;
}
.industry-search{
  display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line2);
}
.industry-search svg{width:16px;height:16px;flex:0 0 16px;color:var(--muted);}
.industry-q{
  flex:1;min-width:0;border:none;outline:none;background:transparent;
  font-size:13px;font-family:inherit;color:var(--text);
}
.industry-list{max-height:280px;overflow:auto;padding:6px;}
.industry-empty{margin:12px 8px;font-size:12px;color:var(--muted);}
.industry-group h4{
  margin:8px 8px 4px;font-size:11px;font-weight:700;color:var(--muted);letter-spacing:.02em;
}
.industry-item{
  display:block;width:100%;text-align:left;border:none;background:transparent;
  border-radius:8px;padding:8px 10px;font-size:13px;font-family:inherit;color:var(--text);cursor:pointer;
}
.industry-item:hover{background:var(--brand-soft);color:var(--brand-deep);}
.industry-item.on{background:var(--brand-soft);color:var(--brand-deep);font-weight:700;}
</style>
