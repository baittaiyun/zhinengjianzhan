<script setup lang="ts">
</script>

<template>
  <div class="pad">
    <div style="display:flex;align-items:center;margin-bottom:16px;"><h3 style="font-size:17px;">套餐定义</h3><div style="flex:1;" /><button type="button" class="btn btn-primary">+ 新增套餐</button></div>
    <table class="tbl">
      <tr><th>套餐</th><th>价格</th><th>站点上限</th><th>上线/月</th><th>功能</th><th>状态</th></tr>
      <tr><td>免费版</td><td>¥0</td><td>1</td><td>0</td><td>本地预览</td><td><span class="badge b-ok">启用</span></td></tr>
      <tr><td>专业版</td><td>¥99/月</td><td>5</td><td>3</td><td>宝塔上线/SSL/备份</td><td><span class="badge b-ok">启用</span></td></tr>
      <tr><td>旗舰版</td><td>¥299/月</td><td>不限</td><td>不限</td><td>全部+优先支持</td><td><span class="badge b-ok">启用</span></td></tr>
    </table>
  </div>
</template>

<style scoped>
.pad{padding:22px;}
</style>
