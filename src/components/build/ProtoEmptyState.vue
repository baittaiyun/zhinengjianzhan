<template>
  <div class="proto-empty">
    <svg class="empty-art" viewBox="0 0 120 90" aria-hidden="true">
      <rect x="18" y="22" width="72" height="52" rx="6" fill="#F2F4F7" stroke="#D0D5DD" />
      <path d="M34 40h40M34 50h28" stroke="#D0D5DD" stroke-width="3" stroke-linecap="round" />
      <circle cx="86" cy="28" r="16" fill="#fff" stroke="#D0D5DD" />
      <path d="M80 28h12M86 22v12" stroke="#98A2B3" stroke-width="2" stroke-linecap="round" />
    </svg>
    <p>暂无数据</p>
  </div>
</template>

<style scoped>
.proto-empty{
  margin:0;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;
  color:#98a2b3;font-size:14px;
}
.proto-empty p{margin:0;}
.empty-art{width:120px;height:90px;}
</style>
