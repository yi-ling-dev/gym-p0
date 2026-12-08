<template>
  <div class="app-page">
    <div class="page-head">
      <div><h1>预约与签到</h1><p>核销预约码、管理预约记录</p></div>
      <div class="page-actions">
        <el-button :icon="Refresh" :loading="refreshing" @click="refresh">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="bookingVisible = true">新建预约</el-button>
      </div>
    </div>

    <section class="panel checkin-panel">
      <div class="checkin-left">
        <div class="checkin-icon"><el-icon :size="24"><Ticket /></el-icon></div>
        <div><div class="checkin-title">到店签到核销</div><div class="checkin-sub">输入会员的预约码完成签到</div></div>
      </div>
      <div class="checkin-right">
        <el-input v-model="checkCode" placeholder="请输入预约码" size="large" style="width: 240px" :prefix-icon="EditPen" @keyup.enter="checkIn" />
        <el-button type="primary" size="large" :icon="CircleCheck" @click="checkIn">确认签到</el-button>
      </div>
    </section>

    <section class="panel" style="margin-bottom: 18px">
      <div class="panel-head">
        <div><h2>候补队列</h2><div class="sub">满员自动排队，取消预约时按时间顺序补位并通知</div></div>
        <el-tag type="warning" size="small">{{ waitlist.length }} 人排队中</el-tag>
      </div>
      <div class="panel-body slim">
        <div v-if="!waitlist.length" class="empty"><el-icon :size="30"><Clock /></el-icon><span>暂无候补会员</span></div>
        <div v-for="item in waitlist.slice(0, 8)" :key="item.id" class="wait-row">
          <div><b>{{ item.member?.name }}</b><span>{{ item.member?.phone }}</span></div>
          <div class="wait-class">{{ item.schedule?.title }} · {{ item.schedule?.startAt?.replace('T', ' ').slice(5, 16) }}</div>
          <div class="wait-time">{{ item.createdAt.replace('T', ' ').slice(5, 16) }}</div>
          <el-button link type="danger" @click="cancelWait(item)">移出</el-button>
        </div>
      </div>
    </section>

    <div class="stat-grid four">
      <div class="stat-card clickable" :class="{ active: statusFilter === 'ALL' }" style="--tone:#4f46e5" @click="statusFilter = 'ALL'"><div class="icon icon-blue"><el-icon :size="19"><Ticket /></el-icon></div><div class="label">全部预约</div><div class="value">{{ list.length }}</div><div class="foot">点击查看全部</div></div>
      <div class="stat-card clickable" :class="{ active: statusFilter === 'BOOKED' }" style="--tone:#f59e0b" @click="statusFilter = 'BOOKED'"><div class="icon icon-amber"><el-icon :size="19"><Clock /></el-icon></div><div class="label">待签到</div><div class="value">{{ count('BOOKED') }}</div><div class="foot">已预约未到店</div></div>
      <div class="stat-card clickable" :class="{ active: statusFilter === 'CHECKED_IN' }" style="--tone:#10b981" @click="statusFilter = 'CHECKED_IN'"><div class="icon icon-green"><el-icon :size="19"><CircleCheck /></el-icon></div><div class="label">已签到</div><div class="value">{{ count('CHECKED_IN') }}</div><div class="foot">核销完成</div></div>
      <div class="stat-card clickable" :class="{ active: statusFilter === 'NO_SHOW' }" style="--tone:#ef4444" @click="statusFilter = 'NO_SHOW'"><div class="icon icon-red"><el-icon :size="19"><CircleClose /></el-icon></div><div class="label">爽约</div><div class="value">{{ count('NO_SHOW') }}</div><div class="foot">未到店记录</div></div>
    </div>

    <section class="panel" style="margin-top: 18px">
      <div class="panel-head">
        <div><h2>预约记录</h2><div class="sub">{{ filterLabel }} · 共 {{ filtered.length }} 条</div></div>
        <el-button v-if="statusFilter !== 'ALL'" link type="primary" size="small" @click="statusFilter = 'ALL'">清除筛选</el-button>
      </div>
      <el-table :data="paged" v-loading="loading" style="width: 100%" :row-style="{ height: '62px' }">
        <el-table-column label="状态" width="110">
          <template #default="{ row }"><span class="badge" :class="statusBadge(row.status)">{{ statusLabel[row.status] }}</span></template>
        </el-table-column>
        <el-table-column label="课程" min-width="200">
          <template #default="{ row }"><div class="c-title">{{ row.schedule?.title || '-' }}</div><div class="c-sub">{{ row.schedule?.startAt?.replace('T', ' ').slice(0, 16) || '' }}</div></template>
        </el-table-column>
        <el-table-column label="会员" min-width="160">
          <template #default="{ row }"><div class="c-title">{{ row.member?.name || '-' }}</div><div class="c-sub">{{ row.member?.phone || '' }}</div></template>
        </el-table-column>
        <el-table-column label="预约码" width="130"><template #default="{ row }"><code class="code">{{ row.code }}</code></template></el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }"><el-button v-if="row.status === 'BOOKED'" link type="danger" @click="cancel(row)">取消</el-button><span v-else class="muted">-</span></template>
        </el-table-column>
        <template #empty><div class="empty"><el-icon :size="30"><Ticket /></el-icon><span>{{ statusFilter === 'ALL' ? '暂无预约记录' : '该状态下暂无预约' }}</span><el-button v-if="statusFilter !== 'ALL'" link type="primary" @click="statusFilter = 'ALL'">查看全部</el-button></div></template>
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

    <el-dialog v-model="bookingVisible" title="新建预约" width="540px">
      <el-form :model="form" label-width="100px">
        <el-form-item label="课程场次">
          <el-select v-model="form.scheduleId" placeholder="请选择场次" style="width: 100%">
            <el-option v-for="s in schedules" :key="s.id" :label="`${s.title} · ${s.startAt.replace('T', ' ').slice(0, 16)} (${s.bookedCount}/${s.capacity})`" :value="s.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="会员卡">
          <el-select v-model="form.memberCardId" placeholder="请选择会员卡" filterable style="width: 100%">
            <el-option v-for="c in cards" :key="c.id" :label="`${c.member.name} · ${cardType(c.type)}${c.remainingTimes != null ? ' 余' + c.remainingTimes + '次' : ''}`" :value="c.id" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="bookingVisible = false">取消</el-button>
        <el-button @click="joinWaitlist">满员时加入候补</el-button>
        <el-button type="primary" @click="create">确认预约</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Refresh, Ticket, EditPen, CircleCheck, CircleClose, Clock } from '@element-plus/icons-vue'
import { api } from '../api'
import { useRefresh } from '../composables/useRefresh'

const { refreshing, refresh } = useRefresh(load)

const route = useRoute()
const list = ref<any[]>([])
const loading = ref(false)
const checkCode = ref('')
const bookingVisible = ref(false)
const schedules = ref<any[]>([])
const cards = ref<any[]>([])
const waitlist = ref<any[]>([])
const form = reactive<any>({ scheduleId: '', memberCardId: '' })

/** 映射表放模块级：写在渲染函数里每次调用都会新建对象，300 行下是上千次临时分配 */
const statusLabel: Record<string, string> = { BOOKED: '已预约', CHECKED_IN: '已签到', CANCELLED: '已取消', NO_SHOW: '爽约' }
const STATUS_BADGE: Record<string, string> = { BOOKED: 'badge-blue', CHECKED_IN: 'badge-green', CANCELLED: 'badge-gray', NO_SHOW: 'badge-red' }
const CARD_TYPE: Record<string, string> = { TIMES: '次卡', MONTH: '月卡', YEAR: '年卡', PT: '私教课包' }
const FILTER_LABEL: Record<string, string> = { ALL: '全部状态', BOOKED: '待签到', CHECKED_IN: '已签到', NO_SHOW: '爽约' }

const statusBadge = (s: string) => STATUS_BADGE[s] || 'badge-gray'
const cardType = (t: string) => CARD_TYPE[t] || t
const count = (s: string) => list.value.filter(b => b.status === s).length
const statusFilter = ref<'ALL' | string>('ALL')
const filterLabel = computed(() => FILTER_LABEL[statusFilter.value] || statusFilter.value)
const filtered = computed(() => statusFilter.value === 'ALL' ? list.value : list.value.filter(b => b.status === statusFilter.value))

// 分页：300 条全量渲染时 DOM 约 6000 节点，筛选切换要 260ms+
const pageSize = ref(20)
const page = ref(1)
const paged = computed(() => filtered.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
// 换筛选条件或每页条数后回到第一页，避免停在超出范围的空页
watch([statusFilter, pageSize], () => { page.value = 1 })

async function load() {
  loading.value = true
  try {
    const [bookings, waiting] = await Promise.all([
      api.bookings(route.query.scheduleId ? { scheduleId: route.query.scheduleId } : {}),
      api.waitlist(),
    ]) as any[]
    list.value = bookings
    waitlist.value = waiting
    page.value = 1
  } finally { loading.value = false }
}
async function checkIn() {
  await api.checkIn(checkCode.value)
  ElMessage.success('签到成功'); checkCode.value = ''; load()
}
async function cancel(row: any) {
  await ElMessageBox.confirm('确认取消该预约？开课前 2 小时以上可退还扣次。', '取消预约', { type: 'warning' })
  const result: any = await api.cancelBooking(row.id)
  if (result?.promotion?.promoted) {
    ElMessage.success(`已取消，候补会员已自动补位（预约码 ${result.promotion.code}）`)
  } else {
    ElMessage.success('已取消')
  }
  load()
}
async function joinWaitlist() {
  await api.joinWaitlist({ scheduleId: form.scheduleId, memberCardId: form.memberCardId })
  ElMessage.success('已加入候补队列，有空位会自动占位并通知')
  bookingVisible.value = false
  load()
}
async function cancelWait(item: any) {
  await api.cancelWaitlist(item.id)
  ElMessage.success('已移出候补队列')
  load()
}
async function openBooking() {
  schedules.value = await api.schedules() as any[]
  const members = await api.members() as any[]
  cards.value = []
  for (const m of members) {
    const ms = await api.memberCards(m.id) as any[]
    ms.forEach((c: any) => { c.member = m; cards.value.push(c) })
  }
  cards.value = cards.value.filter((c: any) => c.status === 'ACTIVE')
}
watch(bookingVisible, (v) => { if (v) openBooking() })
async function create() {
  await api.createBooking({ scheduleId: form.scheduleId, memberCardId: form.memberCardId })
  ElMessage.success('预约成功'); bookingVisible.value = false; load()
}
onMounted(load)
</script>

<style scoped>
.checkin-panel { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 20px 24px; margin-bottom: 18px; background: linear-gradient(100deg, #f7f7ff, #fff); }
.checkin-left { display: flex; align-items: center; gap: 14px; }
.checkin-icon { width: 46px; height: 46px; border-radius: 13px; background: #eef0ff; color: #4f46e5; display: grid; place-items: center; }
.checkin-title { font-size: 15px; font-weight: 600; }
.checkin-sub { font-size: 12px; color: var(--app-muted); margin-top: 4px; }
.checkin-right { display: flex; gap: 10px; }
.stat-grid.four { grid-template-columns: repeat(4, 1fr); }
@media (max-width: 1100px) { .stat-grid.four { grid-template-columns: 1fr 1fr; } .checkin-panel { flex-direction: column; align-items: stretch; } }
.c-title { font-size: 13px; font-weight: 600; }
.c-sub { font-size: 11px; color: var(--app-muted); margin-top: 3px; }
.code { background: #f2f4f8; color: #4f46e5; padding: 4px 9px; border-radius: 6px; font-size: 12px; letter-spacing: 1px; font-family: var(--el-font-mono); }
.wait-row { display: flex; align-items: center; gap: 18px; padding: 10px 0; border-bottom: 1px solid var(--app-line); font-size: 12px; }
.wait-row:last-child { border-bottom: none; }
.wait-row b { font-size: 13px; }
.wait-row span { color: var(--app-muted); margin-left: 8px; }
.wait-class { flex: 1; color: var(--app-muted); }
.wait-time { color: var(--app-muted); }
.muted { color: var(--app-muted); }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 50px 0; color: #b8bece; font-size: 13px; }
.pager { display: flex; justify-content: flex-end; margin-top: 14px; }
</style>
