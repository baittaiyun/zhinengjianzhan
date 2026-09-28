<script setup lang="ts">
import { useRouter } from 'vue-router'
const router = useRouter()
</script>

<template>
  <div class="card" style="width:360px;padding:36px;">
    <h4 class="sec-title" style="margin-bottom:4px;">建站智脑 · 运营后台</h4>
    <p class="muted" style="margin-bottom:22px;">stub：仅运营界面预览，与桌面账号分开</p>
    <div class="fld"><label>管理员账号</label><input class="input" placeholder="admin" /></div>
    <div class="fld"><label>密码</label><input class="input" type="password" /></div>
    <button type="button" class="btn btn-primary" style="width:100%;justify-content:center;padding:11px;" @click="router.push('/ops/dashboard')">登 录</button>
  </div>
</template>
