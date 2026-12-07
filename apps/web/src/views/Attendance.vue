<template>
  <div class="app-page">
    <div class="page-head">
      <div>
        <h1>出勤点名</h1>
        <p>只显示你负责课程的学员，点名签到或标记缺席</p>
      </div>
      <div class="page-actions">
        <el-button :icon="Refresh" :loading="refreshing" @click="refresh">刷新</el-button>
      </div>
    </div>

    <div class="stat-grid four">
      <div class="stat-card clickable" :class="{ active: statusFilter === 'ALL' }" style="--tone:#4f46e5" @click="statusFilter = 'ALL'"><div class="icon icon-blue"><el-icon :size="19"><User /></el-icon></div><div class="label">全部学员</div><div class="value">{{ list.length }}</div><div class="foot">点击查看全部</div></div>
      <div class="stat-card clickable" :class="{ active: statusFilter === 'BOOKED' }" style="--tone:#f59e0b" @click="statusFilter = 'BOOKED'"><div class="icon icon-amber"><el-icon :size="19"><Clock /></el-icon></div><div class="label">待签到</div><div class="value">{{ count('BOOKED') }}</div><div class="foot">尚未到店</div></div>
      <div class="stat-card clickable" :class="{ active: statusFilter === 'CHECKED_IN' }" style="--tone:#10b981" @click="statusFilter = 'CHECKED_IN'"><div class="icon icon-green"><el-icon :size="19"><CircleCheck /></el-icon></div><div class="label">已出勤</div><div class="value">{{ count('CHECKED_IN') }}</div><div class="foot">已完成签到</div></div>
      <div class="stat-card clickable" :class="{ active: statusFilter === 'NO_SHOW' }" style="--tone:#ef4444" @click="statusFilter = 'NO_SHOW'"><div class="icon icon-red"><el-icon :size="19"><CircleClose /></el-icon></div><div class="label">缺席</div><div class="value">{{ count('NO_SHOW') }}</div><div class="foot">未到店记录</div></div>
    </div>

    <section class="panel" style="margin-top: 18px">
      <div class="panel-head">
        <div><h2>学员名单</h2><div class="sub">{{ filterLabel }} · 共 {{ filtered.length }} 人次</div></div>
        <el-select v-model="scheduleFilter" placeholder="全部课程" clearable style="width: 260px">
          <el-option v-for="s in scheduleOptions" :key="s.id" :label="`${s.title} · ${s.startAt.replace('T', ' ').slice(0, 16)}`" :value="s.id" />
        </el-select>
      </div>
      <el-table :data="filtered" v-loading="loading" style="width: 100%" :row-style="{ height: '62px' }">
        <el-table-column label="状态" width="110">
          <template #default="{ row }"><span class="badge" :class="statusBadge(row.status)">{{ statusLabel[row.status] }}</span></template>
        </el-table-column>
        <el-table-column label="课程" min-width="200">
          <template #default="{ row }"><div class="c-title">{{ row.schedule?.title || '-' }}</div><div class="c-sub">{{ row.schedule?.startAt?.replace('T', ' ').slice(0, 16) || '' }}</div></template>
        </el-table-column>
        <el-table-column label="学员" min-width="160">
          <template #default="{ row }"><div class="c-title">{{ row.member?.name || '-' }}</div><div class="c-sub">{{ maskPhone(row.member?.phone) }}</div></template>
        </el-table-column>
        <el-table-column label="卡类型" width="100"><template #default="{ row }">{{ cardType(row.card?.type) }}</template></el-table-column>
        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <template v-if="row.status === 'BOOKED'">
              <el-button link type="primary" :icon="CircleCheck" @click="checkIn(row)">签到</el-button>
              <el-button link type="danger" @click="noShow(row)">缺席</el-button>
            </template>
            <span v-else class="muted">-</span>
          </template>
        </el-table-column>
        <template #empty><div class="empty"><el-icon :size="30"><UserFilled /></el-icon><span>暂无学员预约</span></div></template>
      </el-table>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh, User, Clock, CircleCheck, CircleClose, UserFilled } from '@element-plus/icons-vue'
import { api } from '../api'
import { useRefresh } from '../composables/useRefresh'

const { refreshing, refresh } = useRefresh(load)

const route = useRoute()
const list = ref<any[]>([])
const loading = ref(false)
const scheduleFilter = ref<string>((route.query.scheduleId as string) || '')

const statusLabel: Record<string, string> = { BOOKED: '待签到', CHECKED_IN: '已出勤', CANCELLED: '已取消', NO_SHOW: '缺席' }
const statusBadge = (s: string) => ({ BOOKED: 'badge-blue', CHECKED_IN: 'badge-green', CANCELLED: 'badge-gray', NO_SHOW: 'badge-red' }[s] || 'badge-gray')
const cardType = (t: string) => ({ TIMES: '次卡', MONTH: '月卡', YEAR: '年卡', PT: '私教课包' }[t] || t || '-')
const maskPhone = (p?: string) => p ? p.replace(/(\d{3})\d{4}(\d{4})/, '$1****$2') : ''
const count = (s: string) => list.value.filter(b => b.status === s).length

const scheduleOptions = computed(() => {
  const map = new Map<string, any>()
  list.value.forEach(b => { if (b.schedule?.id) map.set(b.schedule.id, b.schedule) })
  return [...map.values()]
})
const statusFilter = ref<'ALL' | string>('ALL')
const filterLabel = computed(() => ({ ALL: '全部状态', BOOKED: '待签到', CHECKED_IN: '已出勤', NO_SHOW: '缺席' }[statusFilter.value] || statusFilter.value))
const filtered = computed(() => list.value.filter(b =>
  (statusFilter.value === 'ALL' || b.status === statusFilter.value) &&
  (!scheduleFilter.value || b.scheduleId === scheduleFilter.value)
))

async function load() {
  loading.value = true
  try {
    list.value = await api.coachStudents() as any[]
  } finally { loading.value = false }
}
async function checkIn(row: any) {
  await api.coachCheckIn(row.id)
  ElMessage.success(`${row.member?.name} 已签到`)
  await load()
}
async function noShow(row: any) {
  await ElMessageBox.confirm(`确认将 ${row.member?.name} 标记为缺席？`, '记录缺席', { type: 'warning' })
  await api.coachNoShow(row.id)
  ElMessage.success('已记录缺席')
  await load()
}
watch(() => route.query.scheduleId, (v) => { if (v) scheduleFilter.value = v as string })
onMounted(load)
</script>

<style scoped>
.stat-grid.four { grid-template-columns: repeat(4, 1fr); }
@media (max-width: 1100px) { .stat-grid.four { grid-template-columns: 1fr 1fr; } }
.c-title { font-size: 13px; font-weight: 600; }
.c-sub { font-size: 11px; color: var(--app-muted); margin-top: 3px; }
.muted { color: var(--app-muted); }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 50px 0; color: #b8bece; font-size: 13px; }
</style>
