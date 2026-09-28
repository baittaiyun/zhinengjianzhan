<script setup lang="ts">
defineProps<{ theme: string; title: string; subtitle?: string }>()

const tones = ['blue', 'rose', 'warm', 'slate'] as const

function toneOf(id: string): (typeof tones)[number] {
  let n = 0
  for (let i = 0; i < id.length; i += 1) n += id.charCodeAt(i)
  return tones[n % tones.length]
}
</script>

<template>
  <div class="shot">
    <div class="sheet" :class="toneOf(theme)">
      <div class="nav">
        <span class="logo"></span><span class="lnk"></span><span class="lnk"></span><span class="lnk"></span><span class="cta"></span>
      </div>
      <div class="body">
        <div class="copy">
          <h4>{{ title }}</h4>
          <p>{{ subtitle || '本机站点' }}</p>
          <span class="pill"></span>
        </div>
        <div class="photo"></div>
      </div>
      <div class="cap">{{ title }}</div>
    </div>
  </div>
</template>

<style scoped>
.shot{
  height:188px;border-radius:14px;overflow:hidden;background:#F6F7FB;
  display:flex;align-items:stretch;justify-content:center;padding:10px 10px 0;
}
.sheet{
  width:100%;border-radius:12px 12px 0 0;overflow:hidden;background:#fff;
  box-shadow:0 8px 18px rgba(20,40,80,.08);display:flex;flex-direction:column;
}
.nav{height:16px;display:flex;align-items:center;gap:5px;padding:0 8px;background:#fff;border-bottom:1px solid #F0F2F6;}
.nav .logo{width:28px;height:6px;border-radius:3px;background:#D7DDE8;}
.nav .lnk{width:14px;height:5px;border-radius:3px;background:#E6EAF1;}
.nav .cta{margin-left:auto;width:18px;height:8px;border-radius:8px;background:#2E6BE6;}
.body{flex:1;display:flex;gap:8px;padding:10px 10px 8px;min-height:0;}
.copy{flex:1;min-width:0;}
.copy h4{
  font-size:12px;line-height:1.25;margin-bottom:4px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.copy p{font-size:9px;color:#8A97AB;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.pill{display:block;width:36px;height:8px;border-radius:6px;background:#2E6BE6;margin-top:8px;}
.photo{width:42%;border-radius:8px;flex:0 0 42%;}
.cap{
  height:28px;display:flex;align-items:center;justify-content:center;
  font-size:9px;color:#fff;background:#111827;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 8px;
}
.blue .body{background:linear-gradient(180deg,#EAF1FE,#fff);}
.blue .photo{background:linear-gradient(160deg,#93C5FD,#1D4ED8);}
.blue .cap{background:#1D4ED8;}
.rose .body{background:linear-gradient(180deg,#FFF1F2,#fff);}
.rose .photo{background:linear-gradient(160deg,#FDA4AF,#9F1239);}
.rose .cap{background:#9F1239;}
.warm .body{background:linear-gradient(180deg,#FFF7ED,#fff);}
.warm .photo{background:linear-gradient(160deg,#FDBA74,#C2410C);}
.warm .cap{background:#C2410C;}
.slate .body{background:linear-gradient(180deg,#F1F5F9,#fff);}
.slate .photo{background:linear-gradient(160deg,#94A3B8,#334155);}
.slate .cap{background:#334155;}
</style>
