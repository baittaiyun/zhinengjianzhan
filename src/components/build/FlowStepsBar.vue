<script setup lang="ts">
import type { BuildPhase } from '../../../electron/preload/api'

const props = defineProps<{ phase: BuildPhase; pulse?: boolean; deployEnabled?: boolean }>()
const emit = defineEmits<{ 'select-phase': [BuildPhase] }>()

const steps: { id: BuildPhase; n: number; label: string }[] = [
  { id: 'need', n: 1, label: '需求' },
  { id: 'proto', n: 2, label: '原型' },
  { id: 'dev', n: 3, label: '开发' },
  { id: 'deploy', n: 4, label: '上线' }
]

function state(id: BuildPhase, phase: BuildPhase): 'done' | 'now' | 'wait' {
  const order = steps.map((s) => s.id)
  const i = order.indexOf(id)
  const p = order.indexOf(phase)
  if (i < p) return 'done'
  if (i === p) return 'now'
  return 'wait'
}
</script>

<template>
  <nav class="flow-tabs" role="tablist" aria-label="建站流程">
    <template v-for="(s, idx) in steps" :key="s.id">
      <button
        type="button"
        class="tab"
        :class="[state(s.id, phase), { pulse: pulse && s.id === 'proto' && state(s.id, phase) === 'now' }]"
        role="tab"
        :aria-selected="state(s.id, phase) === 'now'"
        :disabled="s.id === 'deploy' && !props.deployEnabled"
        @click="emit('select-phase', s.id)"
      >
        <span class="n">{{ s.n }}</span>{{ s.label }}
      </button>
      <span v-if="idx < steps.length - 1" class="sep" aria-hidden="true">—</span>
    </template>
  </nav>
</template>

<style scoped>
.flow-tabs{
  display:flex;align-items:center;justify-content:center;gap:4px;
  -webkit-app-region:no-drag;
}
.tab{
  position:relative;border:none;background:transparent;cursor:pointer;font-family:inherit;
  font-size:13px;color:var(--muted);padding:10px 12px 12px;display:flex;align-items:center;gap:6px;
}
.tab .n{font-size:12px;font-weight:600;opacity:.85;}
.tab.now{color:var(--brand-deep);font-weight:700;}
.tab.now::after{
  content:'';position:absolute;left:10px;right:10px;bottom:0;height:2px;
  background:var(--brand);border-radius:2px 2px 0 0;
}
.tab.now.pulse::after{animation:step-glow 1.2s ease-in-out infinite;}
@keyframes step-glow{0%,100%{opacity:1;box-shadow:0 0 0 rgba(23,71,255,0);}50%{opacity:.85;box-shadow:0 0 10px rgba(23,71,255,.45);}}
.tab.done{color:var(--ok);}
.tab:disabled{cursor:not-allowed;opacity:.45;}
.sep{color:#C5CDDB;font-size:12px;user-select:none;}
</style>
