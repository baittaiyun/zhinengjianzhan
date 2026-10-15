<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps<{ expire: string }>()
const emit = defineEmits<{ ended: [] }>()

const dateText = ref('—')
const hm = ref('00:00')
const sec = ref('00')
const ms = ref('000')
const ticking = ref(false)

let timer = 0
let fired = false

function parseEnd(text: string): number | null {
  const raw = text.trim()
  if (!raw || raw === '—') return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return Date.parse(`${raw}T23:59:59`)
  const end = Date.parse(raw.replace(' ', 'T'))
  return Number.isNaN(end) ? null : end
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0')
}

function tick() {
  const raw = props.expire.trim()
  const end = parseEnd(raw)
  dateText.value = raw.slice(0, 10) || '—'
  if (end === null) {
    ticking.value = false
    hm.value = '—'
    sec.value = '00'
    ms.value = '000'
    return
  }
  ticking.value = true
  const remain = Math.max(0, end - Date.now())
  const totalSec = Math.floor(remain / 1000)
  const minute = Math.floor(totalSec / 60)
  hm.value = `${pad(Math.floor(minute / 60), 2)}:${pad(minute % 60, 2)}`
  sec.value = pad(totalSec % 60, 2)
  ms.value = pad(remain % 1000, 3)
  if (remain <= 0 && !fired) {
    fired = true
    emit('ended')
  }
}

watch(
  () => props.expire,
  () => {
    fired = false
    tick()
  }
)

onMounted(() => {
  tick()
  timer = window.setInterval(tick, 16)
})

onUnmounted(() => {
  window.clearInterval(timer)
})
</script>

<template>
  <div class="expire-clock">
    <span class="lbl">到期时间：<b>{{ dateText }}</b></span>
    <div v-if="ticking" class="count">
      <span class="cell">
        <b class="hm">{{ hm }}</b>
      </span>
      <span class="cell">
        <b class="sec">{{ sec }}</b>
        <em>秒</em>
      </span>
      <span class="cell">
        <b class="ms">{{ ms }}</b>
        <em>毫秒</em>
      </span>
    </div>
    <strong v-else>—</strong>
  </div>
</template>

<style scoped>
.expire-clock{display:flex;flex-direction:column;gap:2px;min-width:0;}
.lbl{display:block;font-size:11px;color:var(--muted);font-weight:600;line-height:1.2;margin-bottom:2px;}
.lbl b{color:var(--text);font-weight:700;}
.count{display:flex;align-items:baseline;height:22px;}
.cell{display:inline-flex;align-items:baseline;flex:0 0 auto;}
.cell b{
  font-size:20px;font-weight:800;line-height:1;letter-spacing:0;
  font-variant-numeric:tabular-nums;font-feature-settings:"tnum";
  color:var(--text);
}
.hm{min-width:5.6ch;text-align:left;}
.sec,.ms{color:var(--brand-deep);text-align:right;}
.sec{min-width:2ch;}
.ms{min-width:3.4ch;}
.cell em{
  font-style:normal;font-size:11px;font-weight:600;line-height:1;
  color:var(--muted);margin-left:3px;margin-right:12px;
}
.cell:last-child em{margin-right:0;}
</style>
