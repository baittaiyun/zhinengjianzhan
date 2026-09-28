<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import iconBaota from '@/assets/env/baota.ico'
import iconFlyenv from '@/assets/env/flyenv.ico'
import iconPhpStudy from '@/assets/env/phpstudy.ico'
import * as localenvApi from '@/api/localenv'
import type {
  LocalEnvDrive,
  LocalEnvDriveInfo,
  LocalEnvInstallProgress,
  LocalEnvItem,
  LocalEnvUiId
} from '../../../electron/preload/api'

type EnvProvider = LocalEnvItem & { icon: string }

const ENV_ICONS: Record<LocalEnvUiId, string> = {
  phpstudy: iconPhpStudy,
  'bt-win': iconBaota,
  flyenv: iconFlyenv
}

const CORE_TO_UI: Record<'bt' | 'xp', LocalEnvUiId> = {
  bt: 'bt-win',
  xp: 'phpstudy'
}

const providers = ref<EnvProvider[]>([])
const scannedAt = ref('—')
const loading = ref(false)
const hint = ref('')
const pickingId = ref<LocalEnvUiId | null>(null)
const installingId = ref<LocalEnvUiId | null>(null)
const drives = ref<LocalEnvDriveInfo[]>([])
const progress = ref<LocalEnvInstallProgress | null>(null)
let stopProgress: (() => void) | undefined

const readyCount = computed(() => providers.value.filter((p) => p.status === 'ready').length)
const activeName = computed(() => {
  const selected = providers.value.find((p) => p.selected && p.installed)
  if (selected) return selected.name
  const ready = providers.value.find((p) => p.status === 'ready')
  return ready?.name ?? '无'
})

function withIcons(items: LocalEnvItem[]): EnvProvider[] {
  return items.map((item) => ({ ...item, icon: ENV_ICONS[item.id] }))
}

function badgeClass(status: LocalEnvItem['status']): string {
  if (status === 'ready') return 'b-ok'
  if (status === 'missing') return 'b-warn'
  return 'b-gray'
}

function folderName(id: LocalEnvUiId): string {
  return id === 'bt-win' ? 'BtSoft' : 'phpstudy_pro'
}

async function applyDetect(force = false) {
  loading.value = true
  hint.value = ''
  try {
    const result = await localenvApi.detect(force)
    providers.value = withIcons(result.items)
    scannedAt.value = result.scannedAt
  } catch (error) {
    hint.value = error instanceof Error ? error.message : '检测失败'
  } finally {
    loading.value = false
  }
}

async function rescan() {
  await applyDetect(true)
}

async function openPanel(item: EnvProvider) {
  hint.value = ''
  try {
    await localenvApi.openPanel(item.id)
  } catch (error) {
    hint.value = error instanceof Error ? error.message : '打开面板失败'
  }
}

async function openPath(item: EnvProvider) {
  hint.value = ''
  try {
    await localenvApi.openPath(item.id)
  } catch (error) {
    hint.value = error instanceof Error ? error.message : '打开目录失败'
  }
}

async function startInstallPick(item: EnvProvider) {
  if (item.id === 'flyenv') {
    await downloadProvider(item)
    return
  }
  pickingId.value = item.id
  try {
    drives.value = await localenvApi.listDrives()
  } catch (error) {
    pickingId.value = null
    hint.value = error instanceof Error ? error.message : '读取磁盘失败'
  }
}

async function installToDrive(id: LocalEnvUiId, drive: LocalEnvDrive) {
  installingId.value = id
  pickingId.value = null
  progress.value = { id: id === 'bt-win' ? 'bt' : 'xp', phase: 'download', percent: 0, message: `将安装到 ${drive}:\\${folderName(id)}` }
  hint.value = ''
  try {
    const result = await localenvApi.install(id, drive)
    hint.value = `已启动安装程序，目标目录 ${result.installDir}。装完后请点重新检测。`
    await applyDetect(true)
  } catch (error) {
    hint.value = error instanceof Error ? error.message : '安装失败'
  } finally {
    installingId.value = null
    progress.value = null
  }
}

async function downloadProvider(item: EnvProvider) {
  hint.value = ''
  try {
    await localenvApi.openInstall(item.id)
    hint.value = item.id === 'flyenv' ? '已在浏览器打开 FlyEnv 官网' : '已在浏览器打开官网下载页，装好后点重新检测'
  } catch (error) {
    hint.value = error instanceof Error ? error.message : '打开下载页失败'
  }
}

function showProgressFor(item: EnvProvider): boolean {
  if (!progress.value) return false
  const uiId = CORE_TO_UI[progress.value.id]
  return uiId === item.id
}

onMounted(() => {
  stopProgress = localenvApi.onInstallProgress((row) => {
    progress.value = row
  })
  void applyDetect()
})

onUnmounted(() => {
  stopProgress?.()
})
</script>

<template>
  <div class="page">
    <div class="page-body thin-scroll">
      <div class="page-inner">
        <div class="page-gap" aria-hidden="true" />

        <div class="summary-row">
          <div class="summary-card">
            <span class="k">已就绪</span>
            <strong>{{ readyCount }}</strong>
          </div>
          <div class="summary-card">
            <span class="k">检测时间</span>
            <strong>{{ scannedAt }}</strong>
          </div>
          <div class="summary-card wide active-card">
            <div class="active-body">
              <div class="active-text">
                <span class="k">当前可用</span>
                <strong class="active-name">{{ activeName }}</strong>
              </div>
              <button type="button" class="btn btn-primary btn-sm rescan-btn" :disabled="loading" @click="rescan">
                {{ loading ? '检测中…' : '重新检测' }}
              </button>
            </div>
          </div>
        </div>

        <p v-if="hint" class="ai-live hint">{{ hint }}</p>

        <div class="env-grid">
          <article
            v-for="item in providers"
            :key="item.id"
            class="card env-card"
            :class="{ dash: item.status !== 'ready', ready: item.status === 'ready', selected: item.selected }"
          >
            <div class="env-card-head">
              <div class="env-logo-wrap">
                <img :src="item.icon" :alt="item.name" class="env-logo" draggable="false" />
              </div>
              <span class="badge env-badge" :class="badgeClass(item.status)">{{ item.statusLabel }}</span>
            </div>

            <h4 class="env-title">{{ item.name }}</h4>
            <p class="env-desc">{{ item.desc }} · {{ item.platform }}</p>
            <p class="env-detail">{{ item.detail }}</p>

            <div v-if="pickingId === item.id" class="drive-row">
              <button
                v-for="disk in drives"
                :key="disk.letter"
                type="button"
                class="drive-btn"
                :class="{ rec: disk.recommended }"
                :disabled="!disk.ready || installingId === item.id"
                @click="installToDrive(item.id, disk.letter)"
              >
                <strong>{{ disk.letter }} 盘</strong>
                <em>{{ disk.ready ? `${disk.letter}:\\${folderName(item.id)}` : disk.freeLabel }}</em>
                <span v-if="disk.ready">{{ disk.freeLabel }}{{ disk.recommended ? ' · 推荐' : '' }}</span>
              </button>
              <button type="button" class="btn btn-default btn-sm drive-cancel" @click="pickingId = null">取消</button>
            </div>

            <div v-else-if="showProgressFor(item)" class="install-progress">
              <span>{{ progress?.message }}</span>
              <i :style="{ width: `${progress?.percent ?? 0}%` }" />
            </div>

            <template v-else>
              <div v-if="item.installed" class="env-actions">
                <button type="button" class="btn btn-primary env-act" @click="openPanel(item)">打开面板</button>
                <button type="button" class="btn btn-default env-act" @click="openPath(item)">打开目录</button>
              </div>
              <button
                v-else-if="item.status === 'missing'"
                type="button"
                class="btn btn-primary env-act"
                :disabled="installingId === item.id"
                @click="startInstallPick(item)"
              >
                {{ installingId === item.id ? '安装中…' : '下载并安装' }}
              </button>
              <button
                v-else
                type="button"
                class="btn btn-primary env-act"
                @click="downloadProvider(item)"
              >下载 FlyEnv</button>
            </template>
          </article>
        </div>

        <div class="tips card">
          <h4 class="sec-title tips-title">本地环境说明</h4>
          <ul class="tips-list">
            <li>Windows 常用：<strong>小皮面板（phpStudy）</strong>、<strong>宝塔 Windows 面板</strong></li>
            <li>跨平台可选：<strong>FlyEnv</strong>（原 phpwebstudy），支持 Win / macOS / Linux</li>
            <li>建站智脑本地预览依赖 PHP + MySQL + Web 服务器，检测到任一就绪环境即可继续开发</li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page{
  position:relative;height:100%;min-height:0;display:flex;flex-direction:column;
  padding:8px 0 0;box-sizing:border-box;background:#F7F9FC;
}
.page-body{flex:1;min-height:0;overflow:auto;}
.page-inner{padding:0 28px 28px;}
.page-gap{height:8px;margin:0 0 16px;padding-right:138px;}

.summary-row{
  display:grid;grid-template-columns:120px 180px minmax(0,1fr);gap:12px;margin-bottom:16px;align-items:stretch;
}
.summary-card{
  display:flex;flex-direction:column;justify-content:center;
  background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px 14px;min-height:68px;
}
.summary-card.wide{min-width:0;}
.summary-card .k{display:block;font-size:11px;color:var(--muted);margin-bottom:4px;}
.summary-card > strong{font-size:15px;font-weight:700;color:var(--text);display:block;}
.active-body{
  display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;height:100%;
}
.active-text{flex:1;min-width:0;}
.active-text .k{margin-bottom:4px;}
.active-name{
  display:block;font-size:15px;font-weight:700;color:var(--text);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.rescan-btn{flex:0 0 auto;white-space:nowrap;border-radius:10px;font-weight:600;align-self:center;}

.hint{margin-bottom:14px;}

.env-grid{
  display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;
}
.env-card{
  display:flex;flex-direction:column;padding:18px 18px 16px;min-height:248px;
}
.env-card.dash{border-style:dashed;}
.env-card.ready{
  border-color:#BFD3FA;
  box-shadow:0 8px 24px rgba(46,107,230,.06);
}
.env-card.selected.ready{border-color:var(--brand);}
.env-card-head{
  display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:14px;
}
.env-logo-wrap{
  width:52px;height:52px;border-radius:14px;background:#fff;border:1px solid var(--line2);
  display:flex;align-items:center;justify-content:center;overflow:hidden;flex:0 0 52px;
}
.env-logo{width:40px;height:40px;object-fit:contain;display:block;}
.env-badge{flex:0 0 auto;white-space:nowrap;}
.env-title{
  margin:0 0 6px;font-size:15px;font-weight:700;color:var(--text);line-height:1.35;
}
.env-desc{margin:0 0 10px;font-size:12px;color:var(--sub);line-height:1.5;}
.env-detail{
  flex:1;margin:0 0 16px;font-size:12px;color:var(--muted);line-height:1.65;
  white-space:pre-line;
}
.env-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:auto;}
.env-act{width:100%;justify-content:center;white-space:nowrap;}

.drive-row{display:flex;flex-direction:column;gap:8px;margin-top:auto;}
.drive-btn{
  display:flex;flex-direction:column;align-items:flex-start;gap:2px;
  border:1px solid var(--line);border-radius:8px;background:#fff;padding:8px 10px;
  cursor:pointer;font-family:inherit;text-align:left;
}
.drive-btn:disabled{opacity:.55;cursor:not-allowed;}
.drive-btn.rec{border-color:var(--brand);background:var(--brand-soft);}
.drive-btn strong{font-size:12px;color:var(--text);}
.drive-btn em,.drive-btn span{font-style:normal;font-size:10px;color:var(--muted);}
.drive-cancel{align-self:flex-start;}

.install-progress{
  margin-top:auto;font-size:11px;color:var(--sub);position:relative;padding-bottom:10px;
}
.install-progress i{
  position:absolute;left:0;bottom:0;height:3px;border-radius:999px;background:var(--brand);
  display:block;transition:width .2s ease;
}

.tips{margin-top:16px;padding:16px 18px;}
.tips-title{margin-bottom:10px;font-size:14px;}
.tips-list{
  margin:0;padding-left:18px;color:var(--sub);font-size:13px;line-height:1.85;
}
.tips-list strong{color:var(--text);font-weight:600;}

@media (max-width:1100px){
  .page-gap{padding-right:0;}
  .summary-row{grid-template-columns:1fr;}
  .env-grid{grid-template-columns:1fr;}
}
</style>
