<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandMark from '@/components/brand/BrandMark.vue'
import defaultAvatar from '@/assets/default-avatar.png'
import { upgradeSnapshot } from '@/api/upgrade'
import { openUpgradeDialog } from '@/composables/upgrade-dialog'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const menuOpen = ref(false)
const hasUpdate = ref(false)
let checkTimer: number | undefined
let checking = false
let checkedAt = 0

async function checkUpdate(refresh: boolean) {
  if (checking) return
  if (!refresh && Date.now() - checkedAt < 15000) return
  checking = true
  try {
    const snap = await upgradeSnapshot(true)
    hasUpdate.value = Boolean(snap.latest?.newer && !snap.latest.withdrawn)
    checkedAt = Date.now()
    if (snap.blocked) openUpgradeDialog()
  } catch {
    /* 连不上时保持上一次的结果，避免菜单闪一下就没了 */
  } finally {
    checking = false
  }
}

function checkWhenVisible() {
  if (document.visibilityState === 'visible') void checkUpdate(false)
}

onMounted(() => {
  void checkUpdate(true)
  checkTimer = window.setInterval(() => void checkUpdate(true), 30000)
  window.addEventListener('focus', checkWhenVisible)
  document.addEventListener('visibilitychange', checkWhenVisible)
})

onUnmounted(() => {
  if (checkTimer) window.clearInterval(checkTimer)
  window.removeEventListener('focus', checkWhenVisible)
  document.removeEventListener('visibilitychange', checkWhenVisible)
})

const items = [
  { path: '/dashboard', label: 'AI 工作台', icon: 'dash', tour: 'nav-dash' },
  { path: '/sites', label: '我的站点', icon: 'sites', tour: 'nav-sites' },
  { path: '/build', label: 'AI 建站', icon: 'chat', tour: 'nav-build' },
  { path: '/servers', label: '服务器', icon: 'server', tour: 'nav-server' },
  { path: '/localenv', label: '本地环境', icon: 'env', tour: 'nav-env' },
  { path: '/models', label: '模型配置', icon: 'gear', tour: 'nav-models' },
  { path: '/preview', label: '客户预览', icon: 'preview', tour: 'nav-preview' }
]

const active = computed(() => (route.path.startsWith('/sites') ? '/sites' : route.path))

function go(path: string) {
  void router.push(path)
}

async function logout() {
  menuOpen.value = false
  await session.logout()
  await router.push('/login')
}

function openMenu(path: string) {
  menuOpen.value = false
  void router.push(path)
}
</script>

<template>
  <nav class="appnav">
    <div class="an-logo">
      <div class="lg">
        <BrandMark :size="26" />
      </div>
      建站智脑
    </div>
    <button
      v-for="it in items"
      :key="it.path"
      type="button"
      class="an-item"
      :class="{ on: active === it.path }"
      :data-tour="it.tour"
      @click="go(it.path)"
    >
      <svg v-if="it.icon === 'sites'" class="ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/></svg>
      <svg v-else-if="it.icon === 'chat'" class="ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>
      <svg v-else-if="it.icon === 'dash'" class="ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="9" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="9" height="5" rx="1"/></svg>
      <svg v-else-if="it.icon === 'server'" class="ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="7" rx="1"/><rect x="2" y="14" width="20" height="7" rx="1"/></svg>
      <svg v-else-if="it.icon === 'env'" class="ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20"/></svg>
      <svg v-else-if="it.icon === 'preview'" class="ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 007.07 0l1.41-1.41a5 5 0 00-7.07-7.07L10 5.93"/><path d="M14 11a5 5 0 00-7.07 0L5.52 12.4a5 5 0 007.07 7.07L14 18.07"/></svg>
      <svg v-else class="ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>
      {{ it.label }}
    </button>
    <div class="an-upgrade">
      <button v-if="hasUpdate" type="button" class="an-item" @click="openUpgradeDialog">
        <svg class="ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/></svg>
        升级中心
        <i class="an-dot" />
      </button>
    <div class="an-me">
      <button type="button" class="me-btn" @click="menuOpen = !menuOpen">
        <div class="avatar">
          <img v-if="session.user?.avatar" :src="session.user.avatar" alt="" class="avatar-img" />
          <img v-else :src="defaultAvatar" alt="" class="avatar-img" />
        </div>
        <div>{{ session.user?.name || '小白' }}<br><span style="opacity:.7">{{ session.user?.plan || '未开通' }}</span></div>
      </button>
      <div v-if="menuOpen" class="me-menu">
        <button type="button" @click="openMenu('/member')">会员中心</button>
        <button type="button" @click="openMenu('/plans')">套餐中心</button>
        <button type="button" class="danger" @click="logout">退出登录</button>
      </div>
    </div>
    </div>
  </nav>
</template>

<style scoped>
.an-me{position:relative;}
.me-btn{
  display:flex;align-items:center;gap:9px;width:100%;border:none;background:transparent;
  color:inherit;text-align:left;cursor:pointer;font-family:inherit;font-size:12px;padding:0;
}
.me-menu{
  position:absolute;left:0;bottom:48px;width:100%;background:#1A1A1A;border:1px solid var(--sidebar-border);border-radius:8px;padding:6px;z-index:6;
}
.me-menu button{
  display:block;width:100%;text-align:left;border:none;background:none;color:var(--sidebar-muted);padding:8px 10px;
  font-size:12px;cursor:pointer;font-family:inherit;border-radius:6px;
}
.me-menu button:hover{background:rgba(255,255,255,.06);color:var(--sidebar-fg);}
.me-menu .danger{color:#FCA5A5;}
.avatar-img{width:100%;height:100%;object-fit:cover;display:block;border-radius:50%;}
</style>
