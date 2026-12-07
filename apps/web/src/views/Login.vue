<template>
  <div class="login-page">
    <div class="showcase">
      <div class="showcase-top">
        <div class="logo-mark"><el-icon :size="22"><House /></el-icon></div>
        <span>Pulse Fitness</span>
      </div>
      <div class="showcase-center">
        <h1>让门店运营<br />更轻松一点</h1>
        <p>会员、课程、预约、财务，一个工作台全部搞定</p>
        <div class="features">
          <div class="feature"><span class="f-ico icon-indigo"><el-icon :size="17"><User /></el-icon></span>会员与卡务一站式管理</div>
          <div class="feature"><span class="f-ico icon-blue"><el-icon :size="17"><Calendar /></el-icon></span>课程排期与容量管控</div>
          <div class="feature"><span class="f-ico icon-green"><el-icon :size="17"><Ticket /></el-icon></span>预约签到防超卖</div>
        </div>
      </div>
      <div class="showcase-foot">© 2026 Pulse Fitness · 门店管理系统</div>
    </div>

    <div class="login-side">
      <div class="login-box">
        <div class="login-eyebrow">欢迎回来</div>
        <h2>登录工作台</h2>
        <p class="login-desc">请输入您的员工账号</p>

        <el-form class="login-form" @submit.prevent="submit">
          <div class="field-label">用户名</div>
          <el-input v-model="username" size="large" placeholder="请输入用户名">
            <template #prefix><el-icon><User /></el-icon></template>
          </el-input>
          <div class="field-label">密码</div>
          <el-input v-model="password" type="password" size="large" placeholder="请输入密码" show-password @keyup.enter="submit">
            <template #prefix><el-icon><Lock /></el-icon></template>
          </el-input>
          <el-button type="primary" size="large" class="submit-btn" :loading="loading" @click="submit">登录</el-button>
        </el-form>

        <div class="demo-box">
          <div class="demo-title">演示账号</div>
          <div class="demo-row"><code>admin</code><span>店长</span></div>
          <div class="demo-row"><code>front</code><span>前台</span></div>
          <div class="demo-row"><code>coach</code><span>教练</span></div>
          <div class="demo-pwd">统一密码：<code>123456</code></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { api } from '../api'

const router = useRouter()
const username = ref('admin')
const password = ref('123456')
const loading = ref(false)

async function submit() {
  loading.value = true
  try {
    const res: any = await api.login(username.value, password.value)
    localStorage.setItem('gym_token', res.token)
    localStorage.setItem('gym_user', JSON.stringify(res.user))
    ElMessage.success('登录成功')
    router.push('/')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-page { display: flex; min-height: 100vh; background: #fff; }
.showcase { width: 46%; background: linear-gradient(160deg, #111a3a 0%, #1d2450 55%, #2b2167 100%); color: #fff; padding: 42px 54px; display: flex; flex-direction: column; position: relative; overflow: hidden; }
.showcase::after { content: ''; position: absolute; width: 480px; height: 480px; border-radius: 50%; background: radial-gradient(circle, rgba(99,102,241,.35), transparent 70%); right: -180px; bottom: -120px; }
.showcase-top { display: flex; align-items: center; gap: 12px; font-size: 17px; font-weight: 650; position: relative; z-index: 1; }
.logo-mark { width: 40px; height: 40px; border-radius: 12px; background: linear-gradient(135deg, #6366f1, #8b5cf6); display: grid; place-items: center; }
.showcase-center { margin: auto 0; position: relative; z-index: 1; }
.showcase-center h1 { font-size: 38px; line-height: 1.3; font-weight: 650; letter-spacing: -1px; margin: 0 0 16px; }
.showcase-center p { color: #9fa8cc; font-size: 14px; margin: 0 0 36px; }
.features { display: flex; flex-direction: column; gap: 14px; }
.feature { display: flex; align-items: center; gap: 12px; font-size: 13px; color: #d5daf0; }
.f-ico { width: 32px; height: 32px; border-radius: 9px; display: grid; place-items: center; }
.showcase-foot { font-size: 11px; color: #6f79a3; position: relative; z-index: 1; }

.login-side { flex: 1; display: grid; place-items: center; padding: 40px; }
.login-box { width: 100%; max-width: 380px; }
.login-eyebrow { display: inline-block; background: #eef0ff; color: #4f46e5; font-size: 11px; font-weight: 600; padding: 5px 10px; border-radius: 20px; letter-spacing: .5px; }
.login-box h2 { font-size: 28px; font-weight: 650; margin: 16px 0 8px; letter-spacing: -.6px; }
.login-desc { color: var(--app-muted); font-size: 13px; margin: 0 0 32px; }
.field-label { font-size: 12px; font-weight: 600; color: #39405a; margin: 18px 0 8px; }
.login-form :deep(.el-input__wrapper) { background: #f8f9fc; box-shadow: none; border: 1px solid #e9ecf3; border-radius: 10px; padding: 4px 12px; }
.login-form :deep(.el-input__wrapper.is-focus) { background: #fff; border-color: #4f46e5; box-shadow: 0 0 0 3px rgba(79,70,229,.08); }
.submit-btn { width: 100%; margin-top: 28px; height: 44px; border-radius: 10px; font-size: 14px; }
.demo-box { margin-top: 28px; background: #f8f9fc; border: 1px solid #eef0f4; border-radius: 12px; padding: 16px 18px; }
.demo-title { font-size: 11px; font-weight: 600; color: var(--app-muted); letter-spacing: .5px; margin-bottom: 10px; }
.demo-row { display: flex; align-items: center; gap: 10px; font-size: 12px; margin-bottom: 6px; color: #475066; }
.demo-row code, .demo-pwd code { background: #eae8fd; color: #4f46e5; padding: 2px 7px; border-radius: 5px; font-family: var(--el-font-mono); font-size: 11px; }
.demo-pwd { margin-top: 10px; padding-top: 10px; border-top: 1px dashed #e2e6ef; font-size: 11px; color: var(--app-muted); }

@media (max-width: 900px) { .showcase { display: none; } .login-side { padding: 24px; } }
</style>
