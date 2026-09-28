<script setup lang="ts">
</script>

<template>
  <div class="pad">
    <div style="display:flex;align-items:center;margin-bottom:16px;"><h3 style="font-size:17px;">授权码 / 席位</h3><div style="flex:1;" /><button type="button" class="btn btn-primary">+ 生成授权码</button></div>
    <table class="tbl">
      <tr><th>授权码</th><th>绑定用户</th><th>席位</th><th>到期时间</th><th>状态</th></tr>
      <tr><td>JZN-XXXX-8F3A</td><td>简永</td><td>2</td><td>2026-12-01</td><td><span class="badge b-ok">有效</span></td></tr>
      <tr><td>JZN-XXXX-2B71</td><td>未绑定</td><td>1</td><td>2027-01-01</td><td><span class="badge b-gray">未使用</span></td></tr>
      <tr><td>JZN-XXXX-9D0C</td><td>李工</td><td>5</td><td>2026-08-30</td><td><span class="badge b-warn">已过期</span></td></tr>
    </table>
  </div>
</template>

<style scoped>
.pad{padding:22px;}
</style>
