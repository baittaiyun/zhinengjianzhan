<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import guide1 from '@/assets/preview/guide-1.png'
import guide2 from '@/assets/preview/guide-2.png'
import guide3 from '@/assets/preview/guide-3.png'
import guide4 from '@/assets/preview/guide-4.png'
import guide5 from '@/assets/preview/guide-5.png'

const steps = [
  {
    image: guide1,
    title: '1. 打开管理账户',
    text: '登录 Cloudflare 后，在左侧点「管理账户」。'
  },
  {
    image: guide2,
    title: '2. 进入账户 API 令牌',
    text: '点「账户 API 令牌」，再点右上角蓝色「创建令牌」。'
  },
  {
    image: guide3,
    title: '3. 选择写入权限',
    text: '权限模板选「Write all resources」。'
  },
  {
    image: guide4,
    title: '4. 创建令牌',
    text: '拉到页面最底下，点「创建令牌」。'
  },
  {
    image: guide5,
    title: '5. 复制两项填回软件',
    text: '「账户 ID」填到左侧 Account ID；「空白 API 令牌」填到 API Token。密钥只显示一次。'
  }
]

const index = ref(0)
const enlarged = ref(false)
let timer: ReturnType<typeof setInterval> | undefined

function show(next: number) {
  const total = steps.length
  index.value = (next + total) % total
}

function start() {
  if (enlarged.value) return
  stop()
  timer = setInterval(() => show(index.value + 1), 5000)
}

function stop() {
  if (timer) clearInterval(timer)
  timer = undefined
}

function openLarge() {
  enlarged.value = true
  stop()
}

function closeLarge() {
  enlarged.value = false
  start()
}

function onKeydown(event: KeyboardEvent) {
  if (!enlarged.value) return
  if (event.key === 'Escape') closeLarge()
  if (event.key === 'ArrowLeft') show(index.value - 1)
  if (event.key === 'ArrowRight') show(index.value + 1)
}

onMounted(() => {
  start()
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  stop()
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <section class="guide" aria-label="创建 API Token 教程" @mouseenter="stop" @mouseleave="start">
    <header class="guide-head">创建令牌教程</header>
    <div class="guide-photo">
      <button type="button" class="photo-hit" :title="`点击查看大图：${steps[index].title}`" @click="openLarge">
        <img :src="steps[index].image" :alt="steps[index].title" />
      </button>
      <button type="button" class="nav prev" aria-label="上一张" @click="show(index - 1)">‹</button>
      <button type="button" class="nav next" aria-label="下一张" @click="show(index + 1)">›</button>
    </div>
    <div class="guide-copy">
      <strong>{{ steps[index].title }}</strong>
      <p>{{ steps[index].text }}</p>
    </div>
    <div class="dots" role="tablist" aria-label="教程步骤">
      <button
        v-for="(step, i) in steps"
        :key="step.title"
        type="button"
        class="dot"
        :class="{ on: i === index }"
        :aria-label="step.title"
        :aria-selected="i === index"
        @click="show(i)"
      />
    </div>

    <Teleport to="body">
      <div v-if="enlarged" class="large-mask" @click.self="closeLarge">
        <button type="button" class="large-close" aria-label="关闭" @click="closeLarge">×</button>
        <button type="button" class="nav prev" aria-label="上一张" @click="show(index - 1)">‹</button>
        <figure class="large-frame">
          <img :src="steps[index].image" :alt="steps[index].title" />
          <figcaption>{{ steps[index].title }} · {{ steps[index].text }}</figcaption>
        </figure>
        <button type="button" class="nav next" aria-label="下一张" @click="show(index + 1)">›</button>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.guide{
  min-width:0;min-height:420px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px;
  display:flex;flex-direction:column;gap:12px;
}
.guide-head{font-size:13px;font-weight:700;}
.guide-photo{
  position:relative;overflow:hidden;border:1px solid var(--line2);border-radius:10px;background:#F7F8FA;
  aspect-ratio:16/10;
}
.photo-hit{display:block;width:100%;height:100%;padding:0;border:0;background:transparent;cursor:zoom-in;}
.guide-photo img{width:100%;height:100%;object-fit:contain;display:block;pointer-events:none;}
.nav{
  position:absolute;top:50%;transform:translateY(-50%);width:32px;height:32px;border:0;border-radius:50%;
  background:rgba(27,36,48,.62);color:#fff;font-size:22px;line-height:1;cursor:pointer;
}
.nav.prev{left:10px;}
.nav.next{right:10px;}
.guide-copy strong{display:block;font-size:14px;margin-bottom:4px;}
.guide-copy p{margin:0;font-size:12px;line-height:1.6;color:var(--sub);}
.dots{display:flex;justify-content:center;gap:7px;}
.dot{
  width:8px;height:8px;padding:0;border:0;border-radius:50%;background:#D5DCE8;cursor:pointer;
}
.dot.on{background:var(--brand);width:18px;border-radius:999px;}
.large-mask{
  position:fixed;inset:0;z-index:1300;display:flex;align-items:center;justify-content:center;gap:16px;
  padding:28px 64px;background:rgba(15,23,42,.72);
}
.large-frame{margin:0;max-width:min(1100px,calc(100vw - 160px));max-height:calc(100vh - 56px);display:flex;flex-direction:column;gap:10px;}
.large-frame img{
  display:block;max-width:100%;max-height:calc(100vh - 110px);object-fit:contain;
  border-radius:10px;background:#fff;box-shadow:0 16px 48px rgba(0,0,0,.28);
}
.large-frame figcaption{color:#fff;font-size:13px;line-height:1.55;text-align:center;}
.large-close{
  position:absolute;top:16px;right:18px;border:0;background:none;color:#fff;font-size:32px;line-height:1;cursor:pointer;
}
.large-mask .nav{position:static;transform:none;flex-shrink:0;}
</style>
