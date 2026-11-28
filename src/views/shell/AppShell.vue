<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppNav from '@/components/shell/AppNav.vue'
import TrialEndedMask from '@/components/shell/TrialEndedMask.vue'
import GuidedTour from '@/components/shell/GuidedTour.vue'
import { APP_TOUR_STEPS } from '@/config/app-tour'
import { appTourOpen } from '@/composables/app-tour-controller'
import { installSplashOpen } from '@/composables/install-splash-controller'
import { useSessionStore } from '@/stores/session'
import { useTourStore } from '@/stores/tour'

const route = useRoute()
const session = useSessionStore()
const tour = useTourStore()

function phone(): string {
  return session.user?.phone || ''
}

async function tryStartTour() {
  if (installSplashOpen.value || !phone() || tour.completed || route.path !== '/dashboard') return
  await nextTick()
  window.setTimeout(() => {
    if (installSplashOpen.value || !phone() || tour.completed || route.path !== '/dashboard' || appTourOpen.value) return
    appTourOpen.value = true
  }, 450)
}

async function onTourDone() {
  const current = phone()
  if (current) await tour.complete(current)
}

let planReadAt = 0

function refreshPlan(force = false) {
  if (!force && Date.now() - planReadAt < 30_000) return
  planReadAt = Date.now()
  void session.refreshPlan()
}

function onFocus() {
  refreshPlan()
}

onMounted(async () => {
  refreshPlan(true)
  window.addEventListener('focus', onFocus)
  await tour.refresh(phone())
  await tryStartTour()
})

onUnmounted(() => window.removeEventListener('focus', onFocus))

watch(
  [() => route.path, installSplashOpen, () => session.user?.phone],
  async () => {
    const current = phone()
    if (!current) return
    if (!tour.ready || tour.state === null) await tour.refresh(current)
    if (tour.completed || appTourOpen.value) return
    await tryStartTour()
  }
)
</script>

<template>
  <div class="app-fill">
    <AppNav />
    <div class="app-main">
      <div class="main-drag" aria-hidden="true" />
      <div class="main-body thin-scroll">
        <router-view v-slot="{ Component }">
          <keep-alive include="BuildView">
            <component :is="Component" />
          </keep-alive>
        </router-view>
      </div>
      <TrialEndedMask />
    </div>
    <GuidedTour
      v-model="appTourOpen"
      :steps="APP_TOUR_STEPS"
      @complete="onTourDone"
      @skip="onTourDone"
    />
  </div>
</template>

<style scoped>
.app-main{position:relative;display:flex;flex-direction:column;min-height:0;}
.main-body{position:relative;flex:1;min-height:0;min-width:0;overflow:auto;display:flex;flex-direction:column;}
.main-drag{
  position:absolute;top:0;left:0;right:142px;height:40px;z-index:5;
  -webkit-app-region:drag;user-select:none;pointer-events:auto;
}
.main-body :is(a,input:not(.password-input),textarea,select,label.search,.filter-chips,button:not(.password-toggle)){
  position:relative;z-index:10;
}
.main-body .password-wrap{
  position:relative;z-index:10;
}
.main-body .password-wrap .password-toggle{
  z-index:2;
}
</style>
