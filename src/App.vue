<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import TitleBar from '@/components/shell/TitleBar.vue'
import InstallSplash from '@/components/shell/InstallSplash.vue'
import UpgradeDialog from '@/components/upgrade/UpgradeDialog.vue'
import LowBalanceBar from '@/components/shell/LowBalanceBar.vue'
import {
  closeInstallSplash,
  installSplashOpen,
  installSplashPlayId
} from '@/composables/install-splash-controller'

const route = useRoute()
const webChrome = computed(() => route.path.startsWith('/ops'))

watch(
  installSplashOpen,
  (open) => {
    document.documentElement.classList.toggle('transparent-shell', open)
  },
  { immediate: true }
)
const isFullBleed = computed(() => route.path === '/login')
</script>

<template>
  <InstallSplash
    v-if="installSplashOpen"
    :key="installSplashPlayId"
    @finish="closeInstallSplash"
  />
  <div v-show="!installSplashOpen" class="app-root">
    <div v-if="isFullBleed" class="drag-top is-login"></div>
    <TitleBar :web="webChrome" />
    <router-view />
    <UpgradeDialog v-if="!webChrome" />
    <LowBalanceBar v-if="!webChrome" />
  </div>
</template>
