<template>
  <div class="shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark"><el-icon :size="20"><House /></el-icon></div>
        <div>
          <div class="brand-name">Pulse Fitness</div>
          <div class="brand-sub">{{ roleLabel }}工作台</div>
        </div>
      </div>

      <div class="nav-label">{{ roleLabel }}工作台</div>
      <nav class="nav">
        <router-link v-for="item in primaryNav" :key="item.path" :to="item.path" class="nav-item" :class="{ active: route.path === item.path }">
          <el-icon :size="18"><component :is="item.icon" /></el-icon><span>{{ item.label }}</span>
        </router-link>
      </nav>

      <template v-if="businessNav.length">
        <div class="nav-label">业务管理</div>
        <nav class="nav">
          <router-link v-for="item in businessNav" :key="item.path" :to="item.path" class="nav-item" :class="{ active: route.path === item.path }">
            <el-icon :size="18"><component :is="item.icon" /></el-icon><span>{{ item.label }}</span>
          </router-link>
        </nav>
      </template>

      <div class="nav-label">系统</div>
      <nav class="nav">
        <router-link to="/notifications" class="nav-item" :class="{ active: route.path === '/notifications' }">
          <el-icon :size="18"><Bell /></el-icon><span>站内信</span>
          <span v-if="unread" class="nav-dot">{{ unread }}</span>
        </router-link>
        <router-link v-if="isManager" to="/staff" class="nav-item" :class="{ active: route.path === '/staff' }">
          <el-icon :size="18"><UserFilled /></el-icon><span>员工账号</span>
        </router-link>
        <router-link v-if="isManager" to="/finances" class="nav-item" :class="{ active: route.path === '/finances' }">
          <el-icon :size="18"><Wallet /></el-icon><span>财务记录</span>
        </router-link>
        <router-link v-if="isManager" to="/leave-review" class="nav-item" :class="{ active: route.path === '/leave-review' }">
          <el-icon :size="18"><Calendar /></el-icon><span>请假审批</span>
          <span v-if="leavePending" class="nav-dot">{{ leavePending }}</span>
        </router-link>
      </nav>

      <div class="sidebar-foot">
        <div class="foot-avatar">{{ user.name.slice(0, 1) }}</div>
        <div class="foot-info">
          <div class="foot-name">{{ displayName }}</div>
          <div class="foot-role">{{ roleLabel }}</div>
        </div>
        <el-tooltip content="退出登录" placement="top">
          <button class="foot-logout" @click="logout"><el-icon :size="16"><SwitchButton /></el-icon></button>
        </el-tooltip>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <div class="crumb"><span class="crumb-dim">{{ roleLabel }}工作台</span><el-icon :size="12"><ArrowRight /></el-icon><span>{{ currentTitle }}</span></div>
        <div class="top-right">
          <span class="today">{{ today }}</span>
          <el-tooltip content="站内信" placement="bottom">
            <router-link to="/notifications" class="icon-btn">
              <el-icon :size="18"><Bell /></el-icon>
              <i v-if="unread" class="red-dot"></i>
            </router-link>
          </el-tooltip>
          <div class="top-user">
            <div class="top-avatar">{{ user.name.slice(0, 1) }}</div>
            <span>{{ displayName }}</span>
            <span class="role-pill">{{ roleLabel }}</span>
          </div>
        </div>
      </header>

      <main class="content"><router-view /></main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useNotificationsStore } from '../stores/notifications'
import { api } from '../api'

const route = useRoute()
const router = useRouter()
const user = JSON.parse(localStorage.getItem('gym_user') || '{"name":"用户","role":"RECEPTIONIST"}')
const roleMap: Record<string, string> = { MANAGER: '店长', RECEPTIONIST: '前台', COACH: '教练' }
const roleLabel = computed(() => roleMap[user.role] || user.role)
const isManager = computed(() => user.role === 'MANAGER')
const displayName = computed(() => (user.name === roleLabel.value ? roleLabel.value : user.name))

// 每个角色看到的是自己的工作台，不是同一套菜单
const primaryNav = computed(() => {
  if (user.role === 'COACH') {
    return [
      { path: '/my-schedule', label: '我的课表', icon: 'Calendar' },
      { path: '/attendance', label: '出勤点名', icon: 'UserCheck' },
    ]
  }
  return [{ path: '/', label: '数据概览', icon: 'DataBoard' }]
})

const businessNav = computed(() => {
  if (user.role === 'COACH') return []
  return [
    { path: '/members', label: '会员管理', icon: 'User' },
    { path: '/schedule', label: '课程与排期', icon: 'Calendar' },
    { path: '/bookings', label: '预约与签到', icon: 'Ticket' },
    { path: '/ai', label: '智能助手', icon: 'MagicStick' },
  ]
})

const titleMap: Record<string, string> = {
  '/': '数据概览', '/members': '会员管理', '/schedule': '课程与排期',
  '/bookings': '预约与签到', '/ai': '智能助手', '/finances': '财务记录', '/notifications': '站内信',
  '/staff': '员工账号', '/my-schedule': '我的课表', '/attendance': '出勤点名', '/leave-review': '请假审批',
}
const leavePending = ref(0)
async function loadLeavePending() {
  if (!isManager.value) return
  try {
    const leaves = await api.allLeaves() as any[]
    leavePending.value = leaves.filter((l: any) => l.status === 'PENDING').length
  } catch { /* ignore */ }
}
const currentTitle = computed(() => titleMap[route.path] || '工作台')

const notificationStore = useNotificationsStore()
const unread = computed(() => notificationStore.unread)
const today = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date())

function logout() {
  localStorage.removeItem('gym_token')
  localStorage.removeItem('gym_user')
  router.push('/login')
}

onMounted(() => { notificationStore.load(); loadLeavePending() })
</script>

<style scoped>
.shell { display: flex; min-height: 100vh; }
.sidebar { width: 236px; flex-shrink: 0; background: var(--app-nav); color: #c9cee0; display: flex; flex-direction: column; position: sticky; top: 0; height: 100vh; }
.brand { display: flex; align-items: center; gap: 11px; padding: 22px 20px 24px; }
.brand-mark { width: 38px; height: 38px; border-radius: 11px; background: linear-gradient(135deg, #6366f1, #8b5cf6); display: grid; place-items: center; color: #fff; flex-shrink: 0; }
.brand-name { color: #fff; font-size: 15px; font-weight: 650; letter-spacing: .2px; }
.brand-sub { font-size: 11px; color: #7f88a6; margin-top: 3px; }
.nav-label { font-size: 11px; color: #69728f; letter-spacing: 1px; padding: 10px 22px 8px; }
.nav { display: flex; flex-direction: column; gap: 2px; padding: 0 10px; }
.nav-item { display: flex; align-items: center; gap: 11px; height: 40px; padding: 0 12px; border-radius: 9px; color: #aab2cc; text-decoration: none; font-size: 13px; transition: .15s; position: relative; }
.nav-item:hover { background: var(--app-nav-soft); color: #fff; }
.nav-item.active { background: #4f46e5; color: #fff; box-shadow: 0 4px 12px rgba(79, 70, 229, .3); }
.nav-dot { margin-left: auto; background: #ef4444; color: #fff; font-size: 10px; min-width: 18px; height: 18px; border-radius: 9px; display: grid; place-items: center; padding: 0 5px; }
.sidebar-foot { margin-top: auto; padding: 16px 14px; border-top: 1px solid rgba(255,255,255,.07); display: flex; align-items: center; gap: 10px; }
.foot-avatar, .top-avatar { width: 34px; height: 34px; border-radius: 10px; background: linear-gradient(135deg, #f59e0b, #f97316); color: #fff; display: grid; place-items: center; font-size: 14px; font-weight: 600; flex-shrink: 0; }
.foot-info { min-width: 0; flex: 1; }
.foot-name { color: #fff; font-size: 13px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.foot-role { color: #7f88a6; font-size: 11px; margin-top: 2px; }
.foot-logout { background: none; border: none; color: #7f88a6; cursor: pointer; padding: 6px; border-radius: 7px; display: grid; place-items: center; }
.foot-logout:hover { background: rgba(255,255,255,.08); color: #fff; }

.main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.topbar { height: 64px; background: #fff; border-bottom: 1px solid var(--app-line); display: flex; align-items: center; justify-content: space-between; padding: 0 30px; position: sticky; top: 0; z-index: 10; }
.crumb { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #39405a; font-weight: 500; }
.crumb-dim { color: var(--app-muted); font-weight: 400; }
.top-right { display: flex; align-items: center; gap: 18px; }
.today { font-size: 12px; color: var(--app-muted); }
.icon-btn { width: 34px; height: 34px; border-radius: 9px; display: grid; place-items: center; color: #66708a; position: relative; text-decoration: none; }
.icon-btn:hover { background: var(--el-fill-color-light); }
.red-dot { position: absolute; right: 6px; top: 6px; width: 7px; height: 7px; border-radius: 50%; background: #ef4444; border: 1.5px solid #fff; }
.top-user { display: flex; align-items: center; gap: 9px; padding-left: 18px; border-left: 1px solid var(--app-line); font-size: 13px; font-weight: 500; }
.top-avatar { width: 30px; height: 30px; border-radius: 9px; font-size: 13px; }
.role-pill { background: #eef0ff; color: #4f46e5; font-size: 11px; padding: 2px 8px; border-radius: 12px; font-weight: 500; }
.content { flex: 1; }
</style>
