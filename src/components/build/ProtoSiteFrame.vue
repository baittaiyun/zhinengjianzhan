<script setup lang="ts">
import { computed } from 'vue'
import type { NeedPanelState } from '../../../electron/preload/api'

const props = defineProps<{ panel: NeedPanelState; compact?: boolean }>()
const tab = defineModel<string>('tab', { required: true })

const nav = computed(() => props.panel.columns.map((item) => item.name.trim()).filter(Boolean))
const tone = computed(() => {
  const pick = (label: string) => props.panel.colors.find((item) => item.label === label)?.color || ''
  return { primary: pick('主色'), secondary: pick('辅助色'), accent: pick('点缀色') }
})
const frameStyle = computed(() => ({
  '--proto-primary': tone.value.primary || '#1747FF',
  '--proto-secondary': tone.value.secondary || '#0E2F86',
  '--proto-accent': tone.value.accent || '#FF5A1F'
}))
const page = computed(() => props.panel.pages.find((item) => item.name === tab.value))
const column = computed(() => props.panel.columns.find((item) => item.name === tab.value))
const products = computed(() => {
  const found = props.panel.columns.find((item) => item.name === '产品中心')
  return (found?.children || []).map((item) => item.name).filter(Boolean)
})
const isHome = computed(() => tab.value === '首页')
</script>

<template>
  <div class="site-frame" :class="{ compact }" :style="frameStyle">
    <header class="site-head">
      <div class="brand">
        <span class="logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"><path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>
        </span>
        <span class="name">{{ panel.brand || '未命名站点' }}</span>
      </div>
      <nav class="site-nav" aria-label="站点栏目">
        <button
          v-for="t in nav"
          :key="t"
          type="button"
          class="nav-item"
          :class="{ on: tab === t }"
          @click="tab = t"
        >{{ t }}</button>
      </nav>
    </header>

    <div class="proto-scroll thin-scroll">
      <template v-if="isHome">
        <section class="hero">
          <div class="hero-bg" aria-hidden="true">
            <span class="orb o1"></span>
            <span class="orb o2"></span>
            <span class="grid-lines"></span>
          </div>
          <div class="hero-inner">
            <p class="eyebrow">{{ panel.industry || panel.brand }}</p>
            <h1>{{ panel.brand || '首页' }}</h1>
            <p v-if="panel.slogan" class="lead">{{ panel.slogan }}</p>
            <div class="hero-actions">
              <button type="button" class="hero-btn">免费试用</button>
              <button type="button" class="btn-ghost">看产品</button>
            </div>
          </div>
        </section>
        <section v-if="products.length" class="section">
          <h2 class="sec-title">三条产品线</h2>
          <div class="feat-grid">
            <article v-for="name in products" :key="name" class="feat">
              <h3>{{ name }}</h3>
              <p>点进详情看功能、场景和咨询。</p>
            </article>
          </div>
        </section>
        <section v-if="products.length" class="section">
          <h2 class="sec-title">几套系统怎么配合</h2>
          <div class="logo-row">
            <span v-for="name in products" :key="name" class="logo-ph">{{ name }}</span>
          </div>
        </section>
        <section class="section cta-band">
          <div>
            <h2>咨询与试用</h2>
            <p>留下联系方式，看 {{ panel.brand || '这套系统' }} 怎么搭。</p>
          </div>
          <button type="button" class="hero-btn">提交</button>
        </section>
      </template>

      <template v-else>
        <section class="page-banner">
          <h1>{{ tab }}</h1>
          <p v-if="page?.kind">{{ page.kind }}</p>
        </section>
        <section v-if="column?.children?.length" class="section">
          <div class="product-grid">
            <article v-for="child in column.children" :key="child.name" class="product">
              <h3>{{ child.name }}</h3>
              <p>{{ page?.kind || '详情' }}</p>
            </article>
          </div>
        </section>
      </template>

      <footer class="site-foot">
        <span>© {{ panel.brand || '未命名站点' }}</span>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.site-frame{height:100%;min-height:100%;display:flex;flex-direction:column;background:#fff;}
.site-head{
  display:flex;align-items:center;gap:20px;padding:0 22px;height:52px;
  border-bottom:1px solid var(--line);background:#fff;flex-shrink:0;
}
.brand{display:flex;align-items:center;gap:9px;flex-shrink:0;}
.logo{
  width:30px;height:30px;border-radius:8px;background:var(--proto-primary,#2E6BE6);
  display:flex;align-items:center;justify-content:center;
}
.logo svg{width:15px;height:15px;}
.name{font-size:15px;font-weight:800;letter-spacing:.02em;}
.site-nav{display:flex;align-items:center;gap:4px;flex:1;min-width:0;overflow:auto;}
.nav-item{
  padding:8px 12px;border:none;background:none;color:var(--sub);
  font-size:13px;cursor:pointer;font-family:inherit;border-radius:6px;white-space:nowrap;
}
.nav-item:hover{color:var(--text);background:#F4F6FA;}
.nav-item.on{color:var(--brand-deep);font-weight:600;background:var(--brand-soft);}
.head-cta{
  flex-shrink:0;font-size:13px;font-weight:600;color:var(--brand-deep);
  text-decoration:none;padding:6px 12px;border-radius:999px;background:var(--brand-soft);
}
.proto-scroll{flex:1;min-height:0;overflow:auto;background:#fff;}
.hero{position:relative;padding:48px 28px 56px;overflow:hidden;}
.hero-bg{position:absolute;inset:0;background:linear-gradient(135deg,var(--proto-secondary,#1F4FC4) 0%,var(--proto-primary,#2E6BE6) 100%);}
.orb{position:absolute;border-radius:50%;opacity:.35;}
.o1{width:280px;height:280px;right:-60px;top:-80px;background:radial-gradient(circle,#fff 0%,transparent 70%);}
.o2{width:200px;height:200px;left:10%;bottom:-40px;background:radial-gradient(circle,rgba(255,255,255,.8) 0%,transparent 70%);}
.grid-lines{
  position:absolute;inset:0;opacity:.12;
  background-image:linear-gradient(rgba(255,255,255,.5) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.5) 1px,transparent 1px);
  background-size:32px 32px;
}
.hero-inner{position:relative;max-width:560px;color:#fff;}
.eyebrow{font-size:12px;opacity:.88;margin-bottom:10px;}
.hero-inner h1{font-size:32px;font-weight:800;line-height:1.25;margin-bottom:12px;}
.lead{font-size:14px;line-height:1.7;opacity:.92;max-width:480px;}
.hero-actions{display:flex;gap:10px;margin-top:22px;flex-wrap:wrap;}
.hero-btn{
  padding:8px 16px;border:none;border-radius:8px;background:var(--proto-accent,#FF5A1F);
  color:#fff;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;
}
.btn-ghost{
  padding:8px 16px;border-radius:8px;border:1px solid rgba(255,255,255,.55);
  background:rgba(255,255,255,.12);color:#fff;font-size:13px;cursor:pointer;font-family:inherit;
}
.section{padding:28px;}
.sec-title{font-size:18px;font-weight:800;margin-bottom:16px;}
.feat-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;}
.feat{padding:18px;border:1px solid var(--line);border-radius:12px;background:#FAFBFD;}
.feat h3{font-size:14px;font-weight:700;margin:12px 0 6px;}
.feat p{font-size:12px;color:var(--sub);line-height:1.65;}
.ic{width:40px;height:40px;border-radius:10px;display:flex;align-items:center;justify-content:center;}
.ic svg{width:20px;height:20px;}
.ic.blue{background:#EAF1FE;color:#2E6BE6;}
.ic.violet{background:#F0EBFF;color:#6D3FD4;}
.ic.green{background:#E8F6EE;color:#16A34A;}
.stats-band{
  display:grid;grid-template-columns:repeat(4,1fr);gap:12px;
  background:linear-gradient(180deg,#F8FAFF,#fff);border-top:1px solid var(--line2);border-bottom:1px solid var(--line2);
}
.stat{text-align:center;padding:8px 0;}
.stat strong{display:block;font-size:22px;font-weight:800;color:var(--brand-deep);}
.stat span{font-size:12px;color:var(--muted);}
.logo-row{display:flex;flex-wrap:wrap;gap:12px;}
.logo-ph{
  flex:1;min-width:100px;height:44px;border-radius:8px;border:1px dashed var(--line);
  display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--muted);background:#FAFBFD;
}
.page-banner{padding:36px 28px;background:linear-gradient(180deg,var(--brand-soft),#fff);border-bottom:1px solid var(--line2);}
.page-banner.sm{padding:28px;}
.page-banner h1{font-size:26px;font-weight:800;margin-bottom:6px;}
.page-banner p{font-size:13px;color:var(--sub);}
.split{display:grid;grid-template-columns:1.1fr .9fr;gap:24px;align-items:start;}
.para{font-size:13px;color:var(--sub);line-height:1.75;margin-bottom:12px;}
.illus{
  min-height:200px;border-radius:12px;border:1px solid var(--line);
  background:linear-gradient(145deg,#EAF1FE,#F4F6FA);display:flex;align-items:center;justify-content:center;
}
.illus-card{font-size:13px;color:var(--muted);}
.value-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;}
.value-grid article{padding:16px;border-radius:10px;border:1px solid var(--line);background:#FAFBFD;}
.value-grid h3{font-size:14px;font-weight:700;margin-bottom:6px;}
.value-grid p{font-size:12px;color:var(--sub);line-height:1.6;}
.product-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;}
.product{position:relative;padding:18px;border:1px solid var(--line);border-radius:12px;background:#fff;}
.product .tag{
  position:absolute;top:14px;right:14px;font-size:11px;padding:2px 8px;border-radius:999px;
  background:var(--brand-soft);color:var(--brand-deep);font-weight:600;
}
.product h3{font-size:15px;font-weight:700;margin-bottom:8px;}
.product p{font-size:12px;color:var(--sub);line-height:1.65;margin-bottom:12px;}
.link{font-size:12px;color:var(--brand);text-decoration:none;font-weight:600;}
.cta-band{
  display:flex;align-items:center;justify-content:space-between;gap:16px;
  margin:0 28px 28px;padding:20px 22px;border-radius:12px;
  background:linear-gradient(90deg,#1F4FC4,#2E6BE6);color:#fff;
}
.cta-band h2{font-size:17px;font-weight:700;margin-bottom:4px;}
.cta-band p{font-size:12px;opacity:.9;}
.news-layout{display:grid;grid-template-columns:1fr 180px;gap:20px;}
.news-item{display:flex;gap:14px;padding:14px 0;border-bottom:1px solid var(--line2);}
.news-item:last-child{border-bottom:none;}
.thumb{width:96px;height:64px;border-radius:8px;flex-shrink:0;background:linear-gradient(135deg,#E6E9F0,#F4F6FA);}
.news-item time{font-size:11px;color:var(--muted);}
.news-item h3{font-size:14px;font-weight:700;margin:4px 0 6px;}
.news-item p{font-size:12px;color:var(--sub);line-height:1.6;}
.news-side{padding:14px;border:1px solid var(--line);border-radius:10px;background:#FAFBFD;height:fit-content;}
.news-side h4{font-size:13px;font-weight:700;margin-bottom:10px;}
.news-side li{font-size:12px;color:var(--sub);padding:6px 0;border-bottom:1px solid var(--line2);list-style:none;}
.contact-layout{display:grid;grid-template-columns:1fr 1fr;gap:24px;}
.contact-form{display:flex;flex-direction:column;gap:12px;}
.contact-form label{display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--sub);}
.contact-form .area{resize:vertical;min-height:88px;padding:10px 12px;}
.info-block{padding:14px;border:1px solid var(--line);border-radius:10px;background:#FAFBFD;}
.info-block h4{font-size:13px;font-weight:700;margin-bottom:6px;}
.info-block p{font-size:12px;color:var(--sub);line-height:1.6;}
.map-ph{
  flex:1;min-height:120px;border-radius:10px;border:1px dashed var(--line);
  display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--muted);
  background:linear-gradient(180deg,#F4F6FA,#fff);
}
.site-foot{
  display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;
  padding:16px 28px;border-top:1px solid var(--line);font-size:11px;color:var(--muted);background:#FAFBFD;
}

.site-frame.compact .site-head{gap:10px;padding:0 14px;height:48px;}
.site-frame.compact .site-nav{display:none;}
.site-frame.compact .head-cta{font-size:11px;padding:4px 8px;}
.site-frame.compact .hero{padding:32px 18px 40px;}
.site-frame.compact .hero-inner h1{font-size:24px;}
.site-frame.compact .section{padding:18px;}
.site-frame.compact .feat-grid,
.site-frame.compact .value-grid,
.site-frame.compact .product-grid,
.site-frame.compact .stats-band{grid-template-columns:1fr;}
.site-frame.compact .stats-band .stat{padding:4px 0;}
.site-frame.compact .split,
.site-frame.compact .news-layout,
.site-frame.compact .contact-layout{grid-template-columns:1fr;}
.site-frame.compact .news-side{display:none;}
.site-frame.compact .cta-band{flex-direction:column;align-items:flex-start;margin:0 18px 18px;padding:16px;}
</style>
