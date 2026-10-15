<script setup lang="ts">
import { computed } from 'vue'
import type { ReleaseNotes } from '@/shared/upgrade'

const props = defineProps<{ notes: ReleaseNotes }>()

const groups = [
  { key: 'added', label: '新增', tone: 'new' },
  { key: 'improved', label: '优化', tone: 'opt' },
  { key: 'fixed', label: '修复', tone: 'fix' }
] as const

const rows = computed(() =>
  groups.flatMap((group) =>
    props.notes[group.key].map((text) => ({
      label: group.label,
      tone: group.tone,
      text
    }))
  )
)
</script>

<template>
  <div class="notes">
    <div v-for="(row, index) in rows" :key="index" class="row">
      <span class="tag" :class="row.tone">{{ row.label }}</span>
      <span class="text">{{ row.text }}</span>
    </div>
  </div>
</template>

<style scoped>
.notes {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}
.row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.tag {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 40px;
  margin-top: 1px;
  padding: 1px 8px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.6;
}
.tag.new {
  background: #ecfdf5;
  color: #059669;
}
.tag.opt {
  background: #eff6ff;
  color: #2563eb;
}
.tag.fix {
  background: #fef2f2;
  color: #dc2626;
}
.text {
  font-size: 13px;
  color: #475569;
  line-height: 1.5;
}
</style>
