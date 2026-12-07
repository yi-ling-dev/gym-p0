<template>
  <div class="app-page">
    <div class="page-head">
      <div>
        <h1>数据概览</h1>
        <p>下午好，{{ displayName }}。今天门店一切正常，以下是实时经营数据。</p>
      </div>
      <div class="page-actions">
        <el-button @click="refresh" :loading="refreshing" :icon="Refresh">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="$router.push('/members')">新建会员</el-button>
      </div>
    </div>

    <div class="stat-grid">
      <div class="stat-card clickable" style="--tone:#4f46e5" @click="$router.push('/members')">
        <div class="icon icon-indigo"><el-icon :size="19"><User /></el-icon></div>
        <div class="label">会员总数</div>
        <div class="value">{{ stats.members }}</div>
        <div class="foot">累计建档会员</div>
        <el-icon class="go"><ArrowRight /></el-icon>
      </div>
      <div class="stat-card clickable" style="--tone:#10b981" @click="$router.push('/members')">
        <div class="icon icon-green"><el-icon :size="19"><CreditCard /></el-icon></div>
        <div class="label">有效会员卡</div>
        <div class="value">{{ stats.activeCards }}</div>
        <div class="foot">当前生效中</div>
        <el-icon class="go"><ArrowRight /></el-icon>
      </div>
      <div class="stat-card clickable" style="--tone:#3b82f6" @click="$router.push('/schedule')">
        <div class="icon icon-blue"><el-icon :size="19"><Calendar /></el-icon></div>
        <div class="label">近期课程</div>
        <div class="value">{{ stats.schedules }}</div>
        <div class="foot">待开课场次</div>
        <el-icon class="go"><ArrowRight /></el-icon>
      </div>
      <div class="stat-card clickable" style="--tone:#f59e0b" @click="$router.push('/notifications')">
        <div class="icon icon-amber"><el-icon :size="19"><Bell /></el-icon></div>
        <div class="label">即将到期</div>
        <div class="value">{{ stats.expiring }}</div>
        <div class="foot">30 天内到期卡</div>
        <el-icon class="go"><ArrowRight /></el-icon>
      </div>
    </div>

    <div class="dash-grid">
      <section class="panel">
        <div class="panel-head">
          <div><h2>近期课程安排</h2><div class="sub">即将开始的团课场次</div></div>
          <el-button link type="primary" @click="$router.push('/schedule')">查看全部 <el-icon><ArrowRight /></el-icon></el-button>
        </div>
        <div class="panel-body slim">
          <div v-if="!schedules.length" class="empty"><el-icon :size="30"><Calendar /></el-icon><span>暂无课程安排</span></div>
          <div v-for="s in schedules" :key="s.id" class="class-row">
            <div class="class-date">
              <div class="day">{{ new Date(s.startAt).getDate() }}</div>
              <div class="mon">{{ new Date(s.startAt).getMonth() + 1 }}月</div>
            </div>
            <div class="class-info">
              <div class="class-title">{{ s.title }}</div>
              <div class="class-meta"><el-icon :size="12"><Clock /></el-icon> {{ time(s.startAt) }} · {{ s.coachName }} 教练</div>
            </div>
            <div class="class-cap">
              <el-progress :percentage="Math.round(s.bookedCount / s.capacity * 100)" :stroke-width="6" :show-text="false" style="width: 90px" />
              <span>{{ s.bookedCount }}/{{ s.capacity }} 人</span>
            </div>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div><h2>最近消息</h2><div class="sub">预约与到期提醒</div></div>
          <el-button link type="primary" @click="$router.push('/notifications')">查看全部 <el-icon><ArrowRight /></el-icon></el-button>
        </div>
        <div class="panel-body slim">
          <div v-if="!notes.length" class="empty"><el-icon :size="30"><Bell /></el-icon><span>暂无消息</span></div>
          <div v-for="n in notes" :key="n.id" class="note-row">
            <span class="note-icon" :class="n.read ? 'is-read' : ''"><el-icon :size="14"><Message /></el-icon></span>
            <div class="note-info">
              <div class="note-title">{{ n.title }}</div>
              <div class="note-content">{{ n.content }}</div>
            </div>
            <span class="note-time">{{ n.createdAt.replace('T', ' ').slice(5, 16) }}</span>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { Refresh, Plus, ArrowRight } from '@element-plus/icons-vue'
import { api } from '../api'
import { useRefresh } from '../composables/useRefresh'

const { refreshing, refresh } = useRefresh(load)

const user = JSON.parse(localStorage.getItem('gym_user') || '{"name":"用户","role":"RECEPTIONIST"}')
const roleMap: Record<string, string> = { MANAGER: '店长', RECEPTIONIST: '前台', COACH: '教练' }
const roleLabel = roleMap[user.role] || user.role
const displayName = computed(() => (user.name === roleLabel ? roleLabel : user.name))

const stats = reactive({ members: 0, activeCards: 0, schedules: 0, expiring: 0 })
const schedules = ref<any[]>([])
const notes = ref<any[]>([])

function time(s: string) { return s.replace('T', ' ').slice(11, 16) }

async function load() {
  const [members, cards, schedulesRes, expiring, notesRes] = await Promise.all([
    api.members(), api.expiring(3650), api.schedules(), api.expiring(30), api.notifications(),
  ]) as any[]
  stats.members = members.length
  stats.activeCards = cards.filter((c: any) => c.status === 'ACTIVE').length
  stats.schedules = schedulesRes.length
  stats.expiring = expiring.length
  schedules.value = schedulesRes.slice(0, 5)
  notes.value = notesRes.slice(0, 5)
}

onMounted(load)
</script>

<style scoped>
.dash-grid { display: grid; grid-template-columns: 1.15fr 1fr; gap: 18px; margin-top: 18px; }
.panel-body.slim { padding: 6px 22px 14px; }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 46px 0; color: #b8bece; font-size: 13px; }
.class-row { display: flex; align-items: center; gap: 14px; padding: 14px 0; border-bottom: 1px solid var(--app-line); }
.class-row:last-child { border-bottom: none; }
.class-date { width: 46px; height: 48px; border-radius: 10px; background: #eef0ff; color: #4f46e5; display: flex; flex-direction: column; align-items: center; justify-content: center; flex-shrink: 0; }
.class-date .day { font-size: 17px; font-weight: 650; line-height: 1; }
.class-date .mon { font-size: 10px; margin-top: 3px; }
.class-info { flex: 1; min-width: 0; }
.class-title { font-size: 13px; font-weight: 600; }
.class-meta { display: flex; align-items: center; gap: 4px; font-size: 11px; color: var(--app-muted); margin-top: 5px; }
.class-cap { display: flex; flex-direction: column; align-items: flex-end; gap: 5px; font-size: 11px; color: var(--app-muted); flex-shrink: 0; }
.note-row { display: flex; align-items: flex-start; gap: 11px; padding: 13px 0; border-bottom: 1px solid var(--app-line); }
.note-row:last-child { border-bottom: none; }
.note-icon { width: 30px; height: 30px; border-radius: 9px; background: #eef0ff; color: #4f46e5; display: grid; place-items: center; flex-shrink: 0; }
.note-icon.is-read { background: #f2f4f8; color: #a8b0c2; }
.note-info { flex: 1; min-width: 0; }
.note-title { font-size: 13px; font-weight: 600; }
.note-content { font-size: 11px; color: var(--app-muted); margin-top: 4px; line-height: 1.5; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.note-time { font-size: 10px; color: #b0b6c6; white-space: nowrap; }
@media (max-width: 1100px) { .dash-grid { grid-template-columns: 1fr; } }
</style>
