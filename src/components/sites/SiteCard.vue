<script setup lang="ts">
import type { StubSite } from '../../../electron/preload/api'
import SitePreview from '@/components/sites/SitePreview.vue'

defineProps<{ site: StubSite }>()
const emit = defineEmits<{ enter: []; versions: []; visit: []; remove: [] }>()

function badgeClass(status: StubSite['status']): string {
  if (status === 'online') return 'b-ok'
  if (status === 'dev') return 'b-warn'
  return 'b-gray'
}
</script>

<template>
  <article class="site-card">
    <button type="button" class="thumb" @click="emit('enter')">
      <img v-if="site.shot" class="shot-img" :src="site.shot" alt="" />
      <SitePreview v-else :theme="site.id" :title="site.name" :subtitle="site.line1" />
      <span class="badge corner" :class="badgeClass(site.status)">{{ site.statusLabel }}</span>
      <span class="open-dot" aria-hidden="true">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L8 18l-4 1 1-4 11.5-11.5z"/></svg>
      </span>
    </button>
    <div class="meta">
      <button type="button" class="name" @click="emit('enter')">{{ site.name }}</button>
      <div class="dom">
        <span class="muted ellipsis">{{ site.domain ? `https://${site.domain}` : site.line1 }}</span>
        <div class="ics">
          <button type="button" class="ic" title="访问" @click="emit('visit')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 5h5v5M19 5l-7 7"/><path d="M19 13v5a1 1 0 01-1 1H6a1 1 0 01-1-1V6a1 1 0 011-1h5"/></svg>
          </button>
          <button type="button" class="ic" title="版本" @click="emit('versions')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>
          </button>
          <button type="button" class="ic" title="删除" @click="emit('remove')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V5h6v2m-7 0v12h8V7"/></svg>
          </button>
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped>
.site-card{
  min-width:0;background:#fff;border:1px solid #EEF0F5;border-radius:18px;padding:10px 10px 12px;
  box-shadow:0 10px 28px rgba(24,40,80,.05);
}
.thumb{
  position:relative;display:block;width:100%;border:none;background:none;padding:0;cursor:pointer;text-align:left;
}
.shot-img{
  display:block;width:100%;height:188px;object-fit:cover;object-position:top center;
  border-radius:14px;background:#F6F7FB;
}
.corner{
  position:absolute;top:10px;right:10px;z-index:1;
  font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;
  box-shadow:0 4px 10px rgba(15,23,42,.12);
}
.corner.b-ok{background:#16A34A;color:#fff;}
.corner.b-warn{background:#D97706;color:#fff;}
.corner.b-gray{background:#475569;color:#fff;}
.open-dot{
  position:absolute;left:12px;bottom:12px;width:38px;height:38px;border-radius:50%;
  background:var(--brand);display:flex;align-items:center;justify-content:center;
  box-shadow:0 6px 14px rgba(46,107,230,.35);
}
.meta{padding:12px 4px 0;}
.name{
  display:block;width:100%;border:none;background:none;text-align:left;font-size:15px;font-weight:700;
  cursor:pointer;font-family:inherit;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.dom{display:flex;align-items:center;gap:8px;margin-top:8px;}
.ellipsis{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;color:var(--sub);}
.ics{display:flex;gap:2px;flex:0 0 auto;}
.ic{
  width:36px;height:36px;border:none;background:transparent;border-radius:10px;color:#4B5B72;cursor:pointer;
  display:flex;align-items:center;justify-content:center;
}
.ic svg{width:20px;height:20px;}
.ic:hover{background:#F1F4FA;color:var(--text);}
</style>
