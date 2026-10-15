<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import BrandMark from '@/components/brand/BrandMark.vue'
import { useSessionStore } from '@/stores/session'

const router = useRouter()
const session = useSessionStore()
const phone = ref('')
const password = ref('')
const showPassword = ref(false)
const error = ref('')

async function onLogin() {
  error.value = ''
  try {
    await session.login(phone.value, password.value)
    await router.push('/dashboard')
  } catch (err) {
    error.value = err instanceof Error ? err.message : '登录失败'
  }
}
</script>

<template>
  <div class="login-page">
    <section class="login-hero">
      <div class="hero-inner">
        <div class="hero-brand">
          <BrandMark :size="52" />
          <div class="hero-brand-text">
            <h1>建站智脑</h1>
            <p class="hero-slogan">AI 驱动的网站开发与上线助手</p>
          </div>
        </div>

        <p class="hero-desc">
          说出想法，AI 自动完成需求梳理、原型设计、代码生成与部署上线。
          打开软件就能用，装好即用。
        </p>

        <ul class="hero-features">
          <li><span class="feat-dot" />AI 建站 · 对话式生成</li>
          <li><span class="feat-dot" />本地开发 · 所见即所得</li>
          <li><span class="feat-dot" />宝塔一键上线</li>
        </ul>
      </div>
      <div class="hero-glow" aria-hidden="true" />
    </section>

    <section class="login-form-wrap">
      <div class="login-card">
        <header class="card-head">
          <h2>登录 / 注册</h2>
          <p class="card-sub">使用手机号与密码登录</p>
        </header>

        <p v-if="error" class="stub-note">{{ error }}</p>

        <form class="login-form" @submit.prevent="onLogin">
          <div class="fld">
            <label for="login-phone">手机号</label>
            <input id="login-phone" v-model="phone" class="input" autocomplete="tel" />
          </div>
          <div class="fld">
            <label for="login-password">密码</label>
            <div class="password-wrap">
              <input
                id="login-password"
                v-model="password"
                class="input password-input"
                :type="showPassword ? 'text' : 'password'"
                placeholder="请输入密码"
                autocomplete="current-password"
              />
              <button
                type="button"
                class="password-toggle"
                :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                @click="showPassword = !showPassword"
              >
                <svg v-if="showPassword" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
                  <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
                  <path d="M1 1l22 22" />
                  <path d="M14.12 14.12a3 3 0 01-4.24-4.24" />
                </svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </button>
            </div>
          </div>
          <button type="submit" class="btn btn-primary login-btn">登 录</button>
        </form>

        <p class="card-hint">忘记密码请联系管理员</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.login-page {
  flex: 1;
  display: flex;
  min-height: 0;
}

/* ── 左侧品牌区 ── */
.login-hero {
  position: relative;
  flex: 1.05;
  display: flex;
  align-items: center;
  padding: 64px 56px;
  color: #fff;
  background: linear-gradient(155deg, #14244f 0%, #1e3a8a 42%, #2e6be6 100%);
  overflow: hidden;
  -webkit-app-region: drag;
}

.hero-glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse 70% 55% at 18% 78%, rgba(255, 255, 255, 0.1), transparent 60%),
    radial-gradient(ellipse 50% 40% at 85% 15%, rgba(147, 197, 253, 0.18), transparent 55%);
}

.hero-inner {
  position: relative;
  z-index: 1;
  max-width: 420px;
}

.hero-brand {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 28px;
}

.hero-brand-text h1 {
  font-size: 32px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.15;
}

.hero-slogan {
  margin-top: 4px;
  font-size: 13px;
  opacity: 0.78;
  letter-spacing: 0.04em;
}

.hero-desc {
  font-size: 15px;
  line-height: 1.85;
  opacity: 0.9;
  margin-bottom: 32px;
}

.hero-features {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hero-features li {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  opacity: 0.88;
}

.feat-dot {
  flex: 0 0 6px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.75);
  box-shadow: 0 0 8px rgba(255, 255, 255, 0.35);
}

/* ── 右侧表单区 ── */
.login-form-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px 32px;
  background: linear-gradient(180deg, #f8fafd 0%, #f0f4fa 100%);
  -webkit-app-region: no-drag;
}

.login-card {
  width: 100%;
  max-width: 400px;
  padding: 40px 36px 36px;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 16px;
  box-shadow:
    0 1px 2px rgba(27, 36, 48, 0.04),
    0 12px 40px rgba(27, 36, 48, 0.07);
}

.card-head h2 {
  font-size: 20px;
  font-weight: 700;
  color: var(--text);
  line-height: 1.3;
}

.card-sub {
  margin-top: 6px;
  font-size: 13px;
  color: var(--sub);
}

.stub-note {
  margin-top: 14px;
  padding: 7px 10px;
  font-size: 11px;
  line-height: 1.5;
  color: #92400e;
  background: #fef3c7;
  border-radius: 8px;
}

.login-form {
  margin-top: 24px;
}

.login-form .fld {
  margin-bottom: 18px;
}

.login-form .fld label {
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
  margin-bottom: 7px;
}

.password-wrap {
  position: relative;
}

.password-input {
  padding-right: 40px;
}

.password-toggle {
  position: absolute;
  top: 50%;
  right: 4px;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.password-toggle svg {
  width: 18px;
  height: 18px;
}

.password-toggle:hover {
  color: var(--sub);
  background: #f3f5f9;
}

.login-btn {
  width: 100%;
  justify-content: center;
  padding: 12px;
  margin-top: 6px;
  font-size: 14px;
  font-weight: 600;
  border-radius: 10px;
}

.card-hint {
  margin-top: 16px;
  text-align: center;
  font-size: 12px;
  color: var(--muted);
}
</style>
