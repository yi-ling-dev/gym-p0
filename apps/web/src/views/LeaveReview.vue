<template>
  <div class="app-page">
    <div class="page-head">
      <div><h1>请假审批</h1><p>处理教练提交的课程请假申请</p></div>
      <div class="page-actions"><el-button :icon="Refresh" :loading="refreshing" @click="refresh">刷新</el-button></div>
    </div>

    <div class="stat-grid four">
      <div class="stat-card clickable" :class="{ active: statusFilter === 'ALL' }" style="--tone:#4f46e5" @click="statusFilter = 'ALL'"><div class="icon icon-indigo"><el-icon :size="19"><Clock /></el-icon></div><div class="label">全部申请</div><div class="value">{{ list.length }}</div><div class="foot">点击查看全部</div></div>
      <div class="stat-card clickable" :class="{ active: statusFilter === 'PENDING' }" style="--tone:#f59e0b" @click="statusFilter = 'PENDING'"><div class="icon icon-amber"><el-icon :size="19"><Clock /></el-icon></div><div class="label">待审批</div><div class="value">{{ count('PENDING') }}</div><div class="foot">需要处理</div></div>
      <div class="stat-card clickable" :class="{ active: statusFilter === 'APPROVED' }" style="--tone:#10b981" @click="statusFilter = 'APPROVED'"><div class="icon icon-green"><el-icon :size="19"><CircleCheck /></el-icon></div><div class="label">已批准</div><div class="value">{{ count('APPROVED') }}</div><div class="foot">教练已请假</div></div>
      <div class="stat-card clickable" :class="{ active: statusFilter === 'REJECTED' }" style="--tone:#ef4444" @click="statusFilter = 'REJECTED'"><div class="icon icon-red"><el-icon :size="19"><CircleClose /></el-icon></div><div class="label">已驳回</div><div class="value">{{ count('REJECTED') }}</div><div class="foot">未通过</div></div>
    </div>

    <section class="panel" style="margin-top: 18px">
      <div class="panel-head">
        <div><h2>请假记录</h2><div class="sub">{{ filterLabel }} · 共 {{ filtered.length }} 条</div></div>
        <el-button v-if="statusFilter !== 'ALL'" link type="primary" size="small" @click="statusFilter = 'ALL'">清除筛选</el-button>
      </div>
      <div class="leave-list">
        <div v-for="l in filtered" :key="l.id" class="leave-row">
          <div class="leave-icon" :class="statusClass(l.status)"><el-icon :size="18"><component :is="l.status === 'PENDING' ? 'Clock' : l.status === 'APPROVED' ? 'CircleCheck' : 'CircleClose'" /></el-icon></div>
          <div class="leave-info">
            <div class="leave-title">{{ l.coachName }} 教练 · {{ l.schedule?.title || '课程' }} <span class="badge" :class="statusBadge(l.status)">{{ statusLabel[l.status] }}</span></div>
            <div class="leave-meta">上课时间 {{ l.schedule?.startAt?.replace('T', ' ').slice(0, 16) || '-' }} · 提交于 {{ l.createdAt.replace('T', ' ').slice(0, 16) }}</div>
            <div class="leave-reason">原因：{{ l.reason }}</div>
          </div>
          <div v-if="l.status === 'PENDING'" class="leave-actions">
            <el-button size="small" type="primary" @click="review(l, true)">批准</el-button>
            <el-button size="small" @click="review(l, false)">驳回</el-button>
          </div>
        </div>
        <div v-if="!filtered.length" class="empty"><el-icon :size="30"><CircleCheck /></el-icon><span>{{ statusFilter === 'ALL' ? '暂无请假申请' : '该状态下暂无申请' }}</span><el-button v-if="statusFilter !== 'ALL'" link type="primary" @click="statusFilter = 'ALL'">查看全部</el-button></div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Refresh, Clock, CircleCheck, CircleClose } from '@element-plus/icons-vue'
import { api } from '../api'
import { useNotificationsStore } from '../stores/notifications'
import { useRefresh } from '../composables/useRefresh'

const notificationStore = useNotificationsStore()
const { refreshing, refresh } = useRefresh(load)

const list = ref<any[]>([])
const statusLabel: Record<string, string> = { PENDING: '待审批', APPROVED: '已批准', REJECTED: '已驳回', WITHDRAWN: '已撤回' }
const statusBadge = (s: string) => ({ PENDING: 'badge-amber', APPROVED: 'badge-green', REJECTED: 'badge-red', WITHDRAWN: 'badge-gray' }[s] || 'badge-gray')
const statusClass = (s: string) => ({ PENDING: ' amber', APPROVED: ' green', REJECTED: ' red' }[s] || '')
const count = (s: string) => list.value.filter(l => l.status === s).length
const statusFilter = ref<'ALL' | string>('ALL')
const filterLabel = computed(() => ({ ALL: '全部状态', PENDING: '待审批', APPROVED: '已批准', REJECTED: '已驳回' }[statusFilter.value] || statusFilter.value))
const filtered = computed(() => statusFilter.value === 'ALL' ? list.value : list.value.filter(l => l.status === statusFilter.value))

async function load() { list.value = await api.allLeaves() as any[] }
async function review(l: any, approve: boolean) {
  await api.reviewLeave(l.id, approve)
  ElMessage.success(approve ? '已批准，教练会收到通知' : '已驳回')
  await Promise.all([load(), notificationStore.load()])
}
onMounted(load)
</script>

<style scoped>
.stat-grid.four { grid-template-columns: repeat(4, 1fr); }
@media (max-width: 1100px) { .stat-grid.four { grid-template-columns: 1fr 1fr; } }
.leave-list { padding: 6px 22px 18px; }
.leave-row { display: flex; align-items: center; gap: 14px; padding: 15px 0; border-bottom: 1px solid var(--app-line); }
.leave-row:last-child { border-bottom: none; }
.leave-icon { width: 40px; height: 40px; border-radius: 11px; background: #f2f4f8; color: #94a0b8; display: grid; place-items: center; flex-shrink: 0; }
.leave-icon.amber { background: #fef3c7; color: #d97706; }
.leave-icon.green { background: #d1fae5; color: #059669; }
.leave-icon.red { background: #fee2e2; color: #dc2626; }
.leave-info { flex: 1; min-width: 0; }
.leave-title { font-size: 13px; font-weight: 600; display: flex; align-items: center; gap: 8px; }
.leave-meta { font-size: 11px; color: var(--app-muted); margin-top: 5px; }
.leave-reason { font-size: 12px; color: #5b6480; margin-top: 6px; }
.leave-actions { display: flex; gap: 8px; flex-shrink: 0; }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 50px 0; color: #b8bece; font-size: 13px; }
</style>
