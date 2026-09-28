<script setup lang="ts">
</script>

<template>
  <div class="pad">
    <table class="tbl">
      <tr><th>订单号</th><th>用户</th><th>套餐</th><th>金额</th><th>状态</th><th>支付时间</th></tr>
      <tr><td>ORD20260918001</td><td>简永</td><td>专业版 月付</td><td>¥99</td><td><span class="badge b-ok">已支付</span></td><td>2026-09-18 10:22</td></tr>
      <tr><td>ORD20260917043</td><td>张敏</td><td>专业版 季付</td><td>¥267</td><td><span class="badge b-ok">已支付</span></td><td>2026-09-17 16:05</td></tr>
      <tr><td>ORD20260917041</td><td>王芳</td><td>专业版 月付</td><td>¥99</td><td><span class="badge b-warn">待支付</span></td><td>—</td></tr>
    </table>
  </div>
</template>

<style scoped>
.pad{padding:22px;}
</style>
