<template>
  <div class="app-page">
    <div class="page-head">
      <div><h1>课程与排期</h1><p>安排团课场次、查看教练与容量情况</p></div>
      <div class="page-actions">
        <el-button :icon="Refresh" :loading="refreshing" @click="refresh">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="createVisible = true">新建场次</el-button>
      </div>
    </div>

    <div class="stat-grid four">
      <div class="stat-card clickable" :class="{ active: view === 'all' }" style="--tone:#4f46e5" @click="view = 'all'"><div class="icon icon-blue"><el-icon :size="19"><Calendar /></el-icon></div><div class="label">全部场次</div><div class="value">{{ list.length }}</div><div class="foot">已排课程 · 点击查看</div></div>
      <div class="stat-card clickable" :class="{ active: view === 'available' }" style="--tone:#10b981" @click="view = 'available'"><div class="icon icon-green"><el-icon :size="19"><User /></el-icon></div><div class="label">可预约</div><div class="value">{{ availableCount }}</div><div class="foot">还有空位</div></div>
      <div class="stat-card clickable" :class="{ active: view === 'full' }" style="--tone:#f59e0b" @click="view = 'full'"><div class="icon icon-amber"><el-icon :size="19"><DataLine /></el-icon></div><div class="label">已满员</div><div class="value">{{ fullCount }}</div><div class="foot">名额已满</div></div>
      <div class="stat-card clickable" :class="{ active: view === 'cancelled' }" style="--tone:#ef4444" @click="view = 'cancelled'"><div class="icon icon-red"><el-icon :size="19"><CircleClose /></el-icon></div><div class="label">已取消</div><div class="value">{{ cancelledCount }}</div><div class="foot">停课场次</div></div>
    </div>

    <section class="panel" style="margin-top: 18px">
      <div class="panel-head">
        <div><h2>排期列表</h2><div class="sub">{{ viewLabel }} · 共 {{ filtered.length }} 场 · 平均上座率 {{ avgRate }}%</div></div>
        <el-date-picker v-model="range" type="daterange" value-format="YYYY-MM-DD" range-separator="至" start-placeholder="开始日期" end-placeholder="结束日期" style="width: 260px" @change="load" />
      </div>
      <el-table :data="paged" v-loading="loading" style="width: 100%" :row-style="{ height: '64px' }">
        <el-table-column label="课程" min-width="200">
          <template #default="{ row }">
            <div class="class-cell">
              <span class="class-icon" :class="row.type === 'PT' ? 'pt' : ''"><el-icon :size="16"><component :is="row.type === 'PT' ? 'User' : 'Basketball'" /></el-icon></span>
              <div><div class="c-title">{{ row.title }}</div><div class="c-type">{{ row.type === 'PT' ? '私教课' : '团课' }}</div></div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="教练" width="110"><template #default="{ row }"><span class="coach"><span class="coach-dot"></span>{{ row.coachName }}</span></template></el-table-column>
        <el-table-column label="开课时间" min-width="180">
          <template #default="{ row }"><div class="time-main">{{ row.startAt.replace('T', ' ').slice(0, 16) }}</div><div class="time-sub">至 {{ row.endAt.slice(11, 16) }}</div></template>
        </el-table-column>
        <el-table-column label="容量" min-width="180">
          <template #default="{ row }">
            <div class="cap-cell">
              <el-progress :percentage="Math.min(100, Math.round(row.bookedCount / row.capacity * 100))" :stroke-width="7" :show-text="false" :color="row.bookedCount >= row.capacity ? '#ef4444' : '#4f46e5'" />
              <span>{{ row.bookedCount }}/{{ row.capacity }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }"><span class="badge" :class="row.status === 'SCHEDULED' ? 'badge-green' : 'badge-gray'">{{ row.status === 'SCHEDULED' ? '正常' : '已取消' }}</span></template>
        </el-table-column>
        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="viewBookings(row)">预约</el-button>
            <el-button v-if="row.status === 'SCHEDULED'" link type="danger" @click="cancel(row)">取消</el-button>
          </template>
        </el-table-column>
        <template #empty><div class="empty"><el-icon :size="30"><Calendar /></el-icon><span>{{ view === 'all' ? '暂无课程场次' : '该视图下暂无场次' }}</span></div></template>
      </el-table>
      <div v-if="filtered.length > 0" class="pager">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :page-sizes="[20, 50, 100]"
          :total="filtered.length"
          layout="total, sizes, prev, pager, next"
          background
        />
      </div>
    </section>

    <el-dialog v-model="createVisible" title="新建课程场次" width="480px">
      <el-form :model="form" label-width="100px">
        <el-form-item label="课程模板">
          <el-select v-model="form.templateId" placeholder="请选择课程" style="width: 100%">
            <el-option v-for="t in templates" :key="t.id" :label="t.name" :value="t.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="开始时间">
          <el-date-picker v-model="form.startAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" placeholder="选择日期时间" style="width: 100%" />
        </el-form-item>
        <el-form-item label="容量"><el-input-number v-model="form.capacity" :min="1" :max="100" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="createVisible = false">取消</el-button><el-button type="primary" @click="create">创建场次</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Refresh, Calendar, User, DataLine, CircleClose } from '@element-plus/icons-vue'
import { api } from '../api'
import { useRefresh } from '../composables/useRefresh'

const { refreshing, refresh } = useRefresh(load)

const router = useRouter()
const list = ref<any[]>([])
const templates = ref<any[]>([])
const loading = ref(false)
const range = ref<string[]>([])
const createVisible = ref(false)
const form = reactive<any>({ templateId: '', startAt: '', capacity: 20 })

const totalBooked = computed(() => list.value.reduce((s, r) => s + r.bookedCount, 0))
const avgRate = computed(() => {
  if (!list.value.length) return 0
  const cap = list.value.reduce((s, r) => s + r.capacity, 0)
  return cap ? Math.round(totalBooked.value / cap * 100) : 0
})
const view = ref<'all' | 'available' | 'full' | 'cancelled'>('all')
const VIEW_LABEL: Record<string, string> = { all: '全部场次', available: '可预约', full: '已满员', cancelled: '已取消' }
const viewLabel = computed(() => VIEW_LABEL[view.value])
const cancelledCount = computed(() => list.value.filter(r => r.status === 'CANCELLED').length)
const availableCount = computed(() => list.value.filter(r => r.status === 'SCHEDULED' && r.bookedCount < r.capacity).length)
const fullCount = computed(() => list.value.filter(r => r.status === 'SCHEDULED' && r.bookedCount >= r.capacity).length)
const filtered = computed(() => {
  if (view.value === 'available') return list.value.filter(r => r.status === 'SCHEDULED' && r.bookedCount < r.capacity)
  if (view.value === 'full') return list.value.filter(r => r.status === 'SCHEDULED' && r.bookedCount >= r.capacity)
  if (view.value === 'cancelled') return list.value.filter(r => r.status === 'CANCELLED')
  return list.value
})

// 分页：300 场全量渲染时 DOM 超 11000 节点（每行含进度条组件），切换视图要 350ms+
const pageSize = ref(20)
const page = ref(1)
const paged = computed(() => filtered.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
// 换视图或每页条数后回到第一页，避免停在超出范围的空页
watch([view, pageSize], () => { page.value = 1 })

async function load() {
  loading.value = true
  try {
    list.value = await api.schedules({
      from: range.value?.[0] ? `${range.value[0]}T00:00:00` : undefined,
      to: range.value?.[1] ? `${range.value[1]}T23:59:59` : undefined,
    }) as any[]
    page.value = 1
  } finally { loading.value = false }
}
async function create() {
  await api.createSchedule(form)
  ElMessage.success('场次已创建'); createVisible.value = false; load()
}
async function cancel(row: any) {
  await ElMessageBox.confirm('取消后所有预约将自动退还扣次，确认取消？', '取消场次', { type: 'warning' })
  await api.cancelSchedule(row.id); ElMessage.success('已取消'); load()
}
function viewBookings(row: any) { router.push({ path: '/bookings', query: { scheduleId: row.id } }) }
onMounted(async () => {
  templates.value = await api.templates() as any[]
  if (templates.value.length) form.templateId = templates.value[0].id
  load()
})
</script>

<style scoped>
.stat-grid.four { grid-template-columns: repeat(4, 1fr); }
@media (max-width: 1100px) { .stat-grid.four { grid-template-columns: 1fr 1fr; } }
.class-cell { display: flex; align-items: center; gap: 11px; }
.class-icon { width: 36px; height: 36px; border-radius: 10px; background: #eef0ff; color: #4f46e5; display: grid; place-items: center; flex-shrink: 0; }
.class-icon.pt { background: #f3edff; color: #8b5cf6; }
.c-title { font-size: 13px; font-weight: 600; }
.c-type { font-size: 11px; color: var(--app-muted); margin-top: 3px; }
.coach { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; }
.coach-dot { width: 6px; height: 6px; border-radius: 50%; background: #10b981; }
.time-main { font-size: 12px; font-weight: 500; }
.time-sub { font-size: 11px; color: var(--app-muted); margin-top: 3px; }
.cap-cell { display: flex; align-items: center; gap: 9px; }
.cap-cell :deep(.el-progress) { flex: 1; }
.cap-cell span { font-size: 11px; color: var(--app-muted); white-space: nowrap; }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 50px 0; color: #b8bece; font-size: 13px; }
.pager { display: flex; justify-content: flex-end; margin-top: 14px; }
</style>
