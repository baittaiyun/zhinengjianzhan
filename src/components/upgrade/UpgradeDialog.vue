<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import ReleaseNotes from '@/components/upgrade/ReleaseNotes.vue'
import { upgradeDialogOpen } from '@/composables/upgrade-dialog'
import { onUpgradeProgress, upgradeGate, upgradeInstall, upgradeSnapshot } from '@/api/upgrade'
import type { UpgradeProgress, UpgradeSnapshot } from '@/shared/upgrade'

const snap = ref<UpgradeSnapshot | null>(null)
const progress = ref<UpgradeProgress | null>(null)
const error = ref('')
const busy = ref(false)
const locked = ref(false)
let stopProgress: (() => void) | undefined

const latest = computed(() => snap.value?.latest || null)
const canInstall = computed(() => Boolean(latest.value?.newer && !latest.value.withdrawn))

function plainError(err: unknown, fallback: string) {
  const message = err instanceof Error ? err.message : ''
  if (!message || message.includes('柏态云')) return fallback
  return message
}

async function load() {
  error.value = ''
  try {
    snap.value = await upgradeSnapshot(true)
    locked.value = Boolean(snap.value.packaged && latest.value?.newer && latest.value.force)
  } catch (err) {
    error.value = plainError(err, '没有读到更新说明')
  }
}

async function install() {
  if (!latest.value || !canInstall.value || busy.value) return
  busy.value = true
  error.value = ''
  progress.value = { percent: 0, message: '正在下载安装包…' }
  try {
    await upgradeInstall(latest.value.id)
    busy.value = false
  } catch (err) {
    error.value = plainError(err, '没有装上')
    busy.value = false
  }
}

function close() {
  if (locked.value || busy.value) return
  upgradeDialogOpen.value = false
}

watch(upgradeDialogOpen, (open) => {
  progress.value = null
  busy.value = false
  if (open) void load()
})

onMounted(async () => {
  stopProgress = onUpgradeProgress((next) => {
    progress.value = next
  })
  if (upgradeDialogOpen.value) void load()
  try {
    if ((await upgradeGate()).force) {
      locked.value = true
      upgradeDialogOpen.value = true
    }
  } catch {
    locked.value = false
  }
})

onUnmounted(() => stopProgress?.())
</script>

<template>
  <div v-if="upgradeDialogOpen" class="up-mask" @click.self="close">
    <div class="up-dialog" role="dialog" aria-modal="true" aria-label="升级">
      <header>
        <h4>升级</h4>
        <button v-if="!locked" type="button" aria-label="关闭" :disabled="busy" @click="close">×</button>
      </header>
      <p v-if="!snap" class="muted">正在查看版本…</p>
      <template v-else>
        <p class="ver">当前版本 {{ snap.current }}</p>
        <p v-if="snap.offline" class="muted">没有读到更新说明</p>
        <template v-else-if="latest">
          <p class="ver">{{ latest.version }} · {{ latest.published }}</p>
          <p v-if="locked" class="muted">这一版必须安装，装完才能继续用。</p>
          <ReleaseNotes :notes="latest.notes" />
          <p v-if="!latest.newer" class="muted">已经是最新版。</p>
          <div v-if="progress" class="progress">
            <div class="track" aria-hidden="true">
              <i :style="{ width: progress.percent + '%' }" />
            </div>
            <p class="muted">{{ progress.message }}</p>
          </div>
          <button v-if="canInstall" type="button" class="btn btn-primary" :disabled="busy" @click="install">
            {{ busy ? '正在安装…' : '下载并安装' }}
          </button>
        </template>
        <p v-else class="muted">还没有新版本。</p>
        <p v-if="error" class="muted">{{ error }}</p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.up-mask {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(16, 18, 24, 0.46);
}
.up-dialog {
  width: min(420px, calc(100% - 48px));
  max-height: calc(100% - 48px);
  overflow: auto;
  padding: 18px 18px 20px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 18px 50px rgba(16, 18, 24, 0.18);
}
.up-dialog header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.up-dialog h4 {
  margin: 0;
  font-size: 16px;
}
.up-dialog header button {
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  font-size: 20px;
  cursor: pointer;
  color: var(--muted);
}
.up-dialog header button:disabled {
  opacity: 0.4;
  cursor: default;
}
.ver {
  margin: 0 0 4px;
  font-size: 13px;
}
.muted {
  color: var(--muted);
  font-size: 13px;
}
.btn {
  margin-top: 14px;
}
.btn:disabled {
  opacity: 0.72;
  cursor: default;
}
.progress {
  margin-top: 14px;
}
.track {
  height: 8px;
  border-radius: 99px;
  background: #eef2f7;
  overflow: hidden;
}
.track i {
  display: block;
  height: 100%;
  width: 0;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--brand), #60a5fa);
  transition: width 0.6s ease;
  position: relative;
  overflow: hidden;
}
.track i::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.55), transparent);
  animation: shine 1.1s linear infinite;
}
.progress .muted {
  margin: 8px 0 0;
}
.progress + .btn {
  margin-top: 10px;
}
@keyframes shine {
  from { transform: translateX(-100%); }
  to { transform: translateX(100%); }
}
@media (prefers-reduced-motion: reduce) {
  .track i { transition: none; }
  .track i::after { animation: none; }
}
</style>
