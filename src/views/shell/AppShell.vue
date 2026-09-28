<script setup lang="ts">
import { nextTick, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppNav from '@/components/shell/AppNav.vue'
import GuidedTour from '@/components/shell/GuidedTour.vue'
import { APP_TOUR_STEPS } from '@/config/app-tour'
import { appTourOpen } from '@/composables/app-tour-controller'
import { useTourStore } from '@/stores/tour'

const route = useRoute()
const tour = useTourStore()

async function tryStartTour() {
  if (tour.completed || route.path !== '/dashboard') return
  await nextTick()
  window.setTimeout(() => {
    appTourOpen.value = true
  }, 450)
}

async function onTourDone() {
  await tour.complete()
}

onMounted(async () => {
  await tour.refresh()
  await tryStartTour()
})

watch(
  () => route.path,
  () => {
    if (!tour.ready || tour.completed || appTourOpen.value) return
    void tryStartTour()
  }
)
</script>

<template>
  <div class="app-fill">
    <AppNav />
    <div class="app-main">
      <div class="main-drag" aria-hidden="true" />
      <div class="main-body thin-scroll">
        <router-view />
      </div>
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
.main-body{flex:1;min-height:0;min-width:0;overflow:auto;display:flex;flex-direction:column;}
.main-drag{
  position:absolute;top:0;left:0;right:138px;height:40px;z-index:5;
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
