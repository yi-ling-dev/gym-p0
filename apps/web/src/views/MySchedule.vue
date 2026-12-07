<template>
  <div class="app-page">
    <div class="page-head">
      <div>
        <h1>我的课表</h1>
        <p>店长安排的课程内容在这里查看，无法自行排课；临时有事可发起请假</p>
      </div>
      <div class="page-actions">
        <el-button :icon="Refresh" :loading="refreshing" @click="refresh">刷新</el-button>
      </div>
    </div>

    <div class="stat-grid four">
      <div class="stat-card clickable" :class="{ active: tab === 'upcoming' }" style="--tone:#3b82f6" @click="tab = 'upcoming'"><div class="icon icon-blue"><el-icon :size="19"><Calendar /></el-icon></div><div class="label">待上的课</div><div class="value">{{ upcoming.length }}</div><div class="foot">点击查看</div></div>
      <div class="stat-card clickable" :class="{ active: tab === 'mine' }" style="--tone:#10b981" @click="tab = 'mine'"><div class="icon icon-green"><el-icon :size="19"><User /></el-icon></div><div class="label">请假中</div><div class="value">{{ pendingLeaves }}</div><div class="foot">待店长审批</div></div>
      <div class="stat-card clickable" :class="{ active: tab === 'past' }" style="--tone:#f59e0b" @click="tab = 'past'"><div class="icon icon-amber"><el-icon :size="19"><Clock /></el-icon></div><div class="label">已结束</div><div class="value">{{ past.length }}</div><div class="foot">已上完课程</div></div>
      <div class="stat-card"><div class="icon icon-purple"><el-icon :size="19"><User /></el-icon></div><div class="label">预约人次</div><div class="value">{{ totalBooked }}</div><div class="foot">我的课程人次</div></div>
    </div>

    <section class="panel" style="margin-top: 18px">
      <div class="panel-head">
        <div><h2>课程安排</h2><div class="sub">{{ tabLabel }} · 共 {{ shown.length }} 场</div></div>
        <el-radio-group v-model="tab" size="small">
          <el-radio-button value="upcoming">即将开始</el-radio-button>
          <el-radio-button value="mine">请假中</el-radio-button>
          <el-radio-button value="past">已结束</el-radio-button>
        </el-radio-group>
      </div>
      <div class="class-list">
        <div v-for="s in shown" :key="s.id" class="class-card" :class="{ leave: hasPendingLeave(s) }">
          <div class="date-block">
            <div class="mon">{{ new Date(s.startAt).getMonth() + 1 }}月</div>
            <div class="day">{{ new Date(s.startAt).getDate() }}</div>
            <div class="week">{{ weekday(s.startAt) }}</div>
          </div>
          <div class="class-main">
            <div class="class-title">
              {{ s.title }}
              <span class="type-tag" :class="s.type === 'PT' ? 'pt' : ''">{{ s.type === 'PT' ? '私教' : '团课' }}</span>
              <span v-if="hasPendingLeave(s)" class="leave-tag">请假待审批</span>
              <span v-else-if="hasApprovedLeave(s)" class="leave-tag approved">请假已批准</span>
            </div>
            <div class="class-meta">
              <span><el-icon :size="13"><Clock /></el-icon> {{ time(s.startAt) }} - {{ time(s.endAt) }}</span>
              <span><el-icon :size="13"><User /></el-icon> {{ s.bookedCount }}/{{ s.capacity }} 人预约</span>
            </div>
          </div>
          <div class="class-actions">
            <el-button size="small" :icon="UserFilled" @click="$router.push({ path: '/attendance', query: { scheduleId: s.id } })">点名</el-button>
            <el-button v-if="s.status === 'SCHEDULED' && !hasPendingLeave(s)" size="small" type="warning" plain @click="openLeave(s)">请假</el-button>
          </div>
        </div>
        <div v-if="!shown.length" class="empty"><el-icon :size="30"><Calendar /></el-icon><span>{{ tab === 'mine' ? '暂无请假中的课程' : tab === 'past' ? '暂无已结束课程' : '暂无课程安排' }}</span></div>
      </div>
    </section>

    <el-dialog v-model="leaveVisible" title="发起请假" width="440px">
      <div v-if="leaveTarget" class="leave-summary">
        <div class="leave-course">{{ leaveTarget.title }}</div>
        <div class="leave-time">{{ leaveTarget.startAt.replace('T', ' ').slice(0, 16) }} · {{ leaveTarget.coachName }}</div>
      </div>
      <el-form label-position="top">
        <el-form-item label="请假原因">
          <el-input v-model="leaveReason" type="textarea" :rows="3" placeholder="请填写请假原因，提交后店长会收到通知" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="leaveVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitLeave">提交申请</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Refresh, Clock, User, UserFilled } from '@element-plus/icons-vue'
import { api } from '../api'
import { useRefresh } from '../composables/useRefresh'

const { refreshing, refresh } = useRefresh(load)

const user = JSON.parse(localStorage.getItem('gym_user') || '{"name":"教练"}')
const list = ref<any[]>([])
const leaves = ref<any[]>([])
const tab = ref('upcoming')
const leaveVisible = ref(false)
const leaveTarget = ref<any>(null)
const leaveReason = ref('')
const submitting = ref(false)

const now = () => Date.now()
const upcoming = computed(() => list.value.filter(s => new Date(s.startAt).getTime() >= now()))
const past = computed(() => list.value.filter(s => new Date(s.startAt).getTime() < now()))
const totalBooked = computed(() => list.value.reduce((s, x) => s + x.bookedCount, 0))
const pendingLeaves = computed(() => leaves.value.filter(l => l.status === 'PENDING').length)
const tabLabel = computed(() => ({ upcoming: '即将开始', mine: '请假中', past: '已结束' }[tab.value] || '全部'))
const shown = computed(() => {
  if (tab.value === 'mine') return list.value.filter(hasPendingLeave)
  if (tab.value === 'past') return past.value
  return upcoming.value
})
const weekday = (s: string) => ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(s).getDay()]
const time = (s: string) => s.slice(11, 16)
const hasPendingLeave = (s: any) => leaves.value.some(l => l.scheduleId === s.id && l.status === 'PENDING')
const hasApprovedLeave = (s: any) => leaves.value.some(l => l.scheduleId === s.id && l.status === 'APPROVED')

async function load() {
  const [schedules, myLeaves] = await Promise.all([api.coachSchedules(), api.myLeaves()]) as any[]
  list.value = schedules
  leaves.value = myLeaves
}
function openLeave(s: any) {
  leaveTarget.value = s
  leaveReason.value = ''
  leaveVisible.value = true
}
async function submitLeave() {
  if (!leaveReason.value.trim()) return ElMessage.warning('请填写请假原因')
  submitting.value = true
  try {
    await api.requestLeave({ scheduleId: leaveTarget.value.id, reason: leaveReason.value })
    ElMessage.success('请假申请已提交，店长会收到通知')
    leaveVisible.value = false
    await load()
  } finally { submitting.value = false }
}
onMounted(load)
</script>

<style scoped>
.stat-grid.four { grid-template-columns: repeat(4, 1fr); }
@media (max-width: 1100px) { .stat-grid.four { grid-template-columns: 1fr 1fr; } }
.class-list { padding: 8px 22px 18px; }
.class-card { display: flex; align-items: center; gap: 16px; padding: 16px 0; border-bottom: 1px solid var(--app-line); }
.class-card:last-child { border-bottom: none; }
.class-card.leave { background: linear-gradient(90deg, rgba(245,158,11,.05), transparent); }
.date-block { width: 58px; height: 62px; border-radius: 12px; background: #eef0ff; color: #4f46e5; display: flex; flex-direction: column; align-items: center; justify-content: center; flex-shrink: 0; }
.date-block .mon { font-size: 10px; }
.date-block .day { font-size: 20px; font-weight: 700; line-height: 1.2; }
.date-block .week { font-size: 10px; opacity: .7; }
.class-main { flex: 1; min-width: 0; }
.class-title { font-size: 14px; font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.type-tag { font-size: 10px; padding: 2px 7px; border-radius: 10px; background: #eef0ff; color: #4f46e5; font-weight: 500; }
.type-tag.pt { background: #f3edff; color: #8b5cf6; }
.leave-tag { font-size: 10px; padding: 2px 7px; border-radius: 10px; background: #fef3c7; color: #b45309; font-weight: 500; }
.leave-tag.approved { background: #d1fae5; color: #059669; }
.class-meta { display: flex; gap: 18px; margin-top: 8px; font-size: 11px; color: var(--app-muted); }
.class-meta span { display: inline-flex; align-items: center; gap: 4px; }
.class-actions { display: flex; gap: 8px; flex-shrink: 0; }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 50px 0; color: #b8bece; font-size: 13px; }
.leave-summary { background: #f7f8fc; border-radius: 10px; padding: 14px 16px; margin-bottom: 18px; }
.leave-course { font-size: 14px; font-weight: 600; }
.leave-time { font-size: 12px; color: var(--app-muted); margin-top: 5px; }
</style>
