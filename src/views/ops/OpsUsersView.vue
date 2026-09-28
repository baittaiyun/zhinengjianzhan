<script setup lang="ts">
</script>

<template>
  <div class="pad">
    <div style="display:flex;gap:10px;margin-bottom:16px;">
      <input class="input" style="max-width:260px;" placeholder="搜索手机号 / 昵称" />
      <button type="button" class="btn btn-default">筛选套餐</button>
      <div style="flex:1;" />
      <button type="button" class="btn btn-primary">导出</button>
    </div>
    <table class="tbl">
      <tr><th>用户</th><th>手机号</th><th>套餐</th><th>站点数</th><th>状态</th><th>注册时间</th></tr>
      <tr><td>简永</td><td>138****6620</td><td>专业版</td><td>3</td><td><span class="badge b-ok">正常</span></td><td>2026-06-12</td></tr>
      <tr><td>王芳</td><td>139****2210</td><td>免费版</td><td>1</td><td><span class="badge b-ok">正常</span></td><td>2026-08-02</td></tr>
      <tr><td>李工</td><td>186****7743</td><td>旗舰版</td><td>9</td><td><span class="badge b-warn">已到期</span></td><td>2026-03-21</td></tr>
      <tr><td>张敏</td><td>135****0918</td><td>专业版</td><td>2</td><td><span class="badge b-ok">正常</span></td><td>2026-07-30</td></tr>
    </table>
  </div>
</template>

<style scoped>
.pad{padding:22px;}
</style>
