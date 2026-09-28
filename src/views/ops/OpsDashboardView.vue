<script setup lang="ts">
</script>

<template>
  <div class="pad">
    <div class="kv" style="margin-bottom:20px;">
      <div class="item"><div class="k">总用户</div><div class="v">1,286</div></div>
      <div class="item"><div class="k">今日新增</div><div class="v">32</div></div>
      <div class="item"><div class="k">活跃站点</div><div class="v">764</div></div>
      <div class="item"><div class="k">本月收入</div><div class="v">¥18,420</div></div>
    </div>
    <div class="card" style="padding:18px;">
      <h4 class="sec-title" style="margin-bottom:12px;">近 30 天新增用户与订单</h4>
      <svg viewBox="0 0 600 150" style="width:100%;height:140px;">
        <line x1="0" y1="130" x2="600" y2="130" stroke="#E6E9F0" />
        <polyline points="0,110 50,100 100,105 150,88 200,92 250,75 300,80 350,60 400,66 450,48 500,52 550,38 600,34" fill="none" stroke="#2E6BE6" stroke-width="2.5" />
        <polyline points="0,122 50,120 100,117 150,114 200,110 250,107 300,102 350,98 400,93 450,86 500,82 550,74 600,70" fill="none" stroke="#94D8C3" stroke-width="2.5" />
      </svg>
      <div class="muted" style="display:flex;gap:18px;">
        <span>新增用户</span><span>付费订单</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pad{padding:24px;}
</style>
