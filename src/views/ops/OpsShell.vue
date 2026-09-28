<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()
const isLogin = computed(() => route.path === '/ops/login')

const items = [
  { path: '/ops/dashboard', label: '数据总览' },
  { path: '/ops/users', label: '用户管理' },
  { path: '/ops/plans', label: '套餐管理' },
  { path: '/ops/orders', label: '订单管理' },
  { path: '/ops/sites', label: '站点管理' },
  { path: '/ops/license', label: '授权席位' }
]
</script>

<template>
  <div v-if="isLogin" class="app-fill ops-login-bg">
    <router-view />
  </div>
  <div v-else class="app-fill">
    <aside class="ops-nav">
      <div class="tit">建站智脑后台</div>
      <a
        v-for="it in items"
        :key="it.path"
        href="javascript:;"
        :class="{ on: route.path === it.path }"
        @click.prevent="router.push(it.path)"
      >{{ it.label }}</a>
      <a href="javascript:;" style="margin-top:18px;opacity:.8;" @click.prevent="router.push('/dashboard')">← 回桌面壳</a>
    </aside>
    <div class="app-main" style="background:#fff;">
      <router-view />
    </div>
  </div>
</template>

<style scoped>
.ops-login-bg{background:#F4F6FA;align-items:center;justify-content:center;}
</style>
