<template>
  <div class="app-page">
    <div class="page-head">
      <div><h1>财务记录</h1><p>会员卡销售与课次消耗流水</p></div>
      <div class="page-actions"><el-button :icon="Refresh" :loading="refreshing" @click="refresh">刷新</el-button></div>
    </div>

    <div class="stat-grid two">
      <div class="stat-card clickable" :class="{ active: ledger === 'sales' }" style="--tone:#10b981" @click="ledger = 'sales'"><div class="icon icon-green"><el-icon :size="19"><Money /></el-icon></div><div class="label">销售总额</div><div class="value">¥{{ totalSales.toLocaleString() }}</div><div class="foot">{{ sales.length }} 笔成交 · 客单价 ¥{{ avgAmount.toLocaleString() }}</div></div>
      <div class="stat-card clickable" :class="{ active: ledger === 'consumptions' }" style="--tone:#8b5cf6" @click="ledger = 'consumptions'"><div class="icon icon-purple"><el-icon :size="19"><List /></el-icon></div><div class="label">消耗记录</div><div class="value">{{ consumptions.length }}</div><div class="foot">预约扣次、退还与爽约 · 点击查看</div></div>
    </div>

    <section class="panel" style="margin-top: 18px">
      <div class="panel-head">
        <div><h2>{{ ledger === 'sales' ? '卡销售记录' : '消耗与扣次记录' }}</h2><div class="sub">{{ ledger === 'sales' ? '按时间倒序 · 共 ' + sales.length + ' 笔' : '预约扣次、退还与爽约 · 共 ' + consumptions.length + ' 条' }}</div></div>
        <el-radio-group v-model="ledger" size="small">
          <el-radio-button value="sales">销售流水</el-radio-button>
          <el-radio-button value="consumptions">消耗流水</el-radio-button>
        </el-radio-group>
      </div>
      <el-table v-if="ledger === 'sales'" :data="pagedSales" size="small" style="width: 100%">
        <el-table-column label="时间" width="150"><template #default="{ row }"><span class="muted">{{ row.createdAt.replace('T', ' ').slice(0, 16) }}</span></template></el-table-column>
        <el-table-column label="会员" min-width="160"><template #default="{ row }"><div class="c-title">{{ row.member?.name || '-' }}</div><div class="c-sub">{{ row.member?.phone || '' }}</div></template></el-table-column>
        <el-table-column label="卡产品" min-width="140"><template #default="{ row }">{{ row.product?.name || '-' }}</template></el-table-column>
        <el-table-column label="金额" width="110"><template #default="{ row }"><span class="amount">¥{{ Number(row.amount).toLocaleString() }}</span></template></el-table-column>
        <el-table-column label="操作员" width="100"><template #default="{ row }"><span class="muted">{{ row.operator?.name || '-' }}</span></template></el-table-column>
        <template #empty><div class="empty"><el-icon :size="30"><Money /></el-icon><span>暂无销售记录</span></div></template>
      </el-table>
      <el-table v-else :data="pagedConsumptions" size="small" style="width: 100%">
        <el-table-column label="时间" width="150"><template #default="{ row }"><span class="muted">{{ row.createdAt.replace('T', ' ').slice(0, 16) }}</span></template></el-table-column>
        <el-table-column label="类型" width="120"><template #default="{ row }"><span class="badge" :class="typeBadge(row.type)">{{ consumptionType(row.type) }}</span></template></el-table-column>
        <el-table-column label="卡类型" width="110"><template #default="{ row }">{{ cardType(row.card?.type) }}</template></el-table-column>
        <el-table-column label="关联预约" min-width="140"><template #default="{ row }"><code class="code">{{ row.booking?.code || '-' }}</code></template></el-table-column>
        <template #empty><div class="empty"><el-icon :size="30"><List /></el-icon><span>暂无消耗记录</span></div></template>
      </el-table>
      <div v-if="total > 0" class="pager">
        <el-pagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :page-sizes="[20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next"
          background
        />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { Refresh, Money, List } from '@element-plus/icons-vue'
import { api } from '../api'
import { useRefresh } from '../composables/useRefresh'

/**
 * 映射表放在模块级：放在渲染函数里每次调用都会新建对象字面量，
 * 500 行 × 3 个函数 = 每轮渲染多创建上千个临时对象。
 */
const CONSUMPTION_TYPE: Record<string, string> = { BOOK: '预约扣次', REFUND: '取消退还', NO_SHOW: '爽约扣次' }
const TYPE_BADGE: Record<string, string> = { BOOK: 'badge-blue', REFUND: 'badge-green', NO_SHOW: 'badge-red' }
const CARD_TYPE: Record<string, string> = { TIMES: '次卡', MONTH: '月卡', YEAR: '年卡', PT: '私教课包' }

const { refreshing, refresh } = useRefresh(load)

const sales = ref<any[]>([])
const consumptions = ref<any[]>([])
const ledger = ref<'sales' | 'consumptions'>('sales')
const totalSales = computed(() => sales.value.reduce((s, r) => s + Number(r.amount || 0), 0))
// 客单价：总额 / 笔数，笔数为 0 时避免除零
const avgAmount = computed(() => (sales.value.length ? Math.round(totalSales.value / sales.value.length) : 0))

// 分页：500 条流水全量渲染会让切换卡到 500ms+，分页后只渲染当前页
const pageSize = ref(20)
const salesPage = ref(1)
const consPage = ref(1)
const total = computed(() => (ledger.value === 'sales' ? sales.value.length : consumptions.value.length))
const currentPage = computed({
  get: () => (ledger.value === 'sales' ? salesPage.value : consPage.value),
  set: (v: number) => {
    if (ledger.value === 'sales') salesPage.value = v
    else consPage.value = v
  },
})
const pagedSales = computed(() => sales.value.slice((salesPage.value - 1) * pageSize.value, salesPage.value * pageSize.value))
const pagedConsumptions = computed(() =>
  consumptions.value.slice((consPage.value - 1) * pageSize.value, consPage.value * pageSize.value),
)
// 改每页条数后回到第一页，避免停在超出范围的空页
watch(pageSize, () => {
  salesPage.value = 1
  consPage.value = 1
})

const consumptionType = (t: string) => CONSUMPTION_TYPE[t] || t
const typeBadge = (t: string) => TYPE_BADGE[t] || 'badge-gray'
const cardType = (t: string) => CARD_TYPE[t] || '-'

async function load() {
  sales.value = await api.saleOrders() as any[]
  consumptions.value = await api.consumptions() as any[]
  // 刷新后数据量可能变化，重置分页避免停在空页
  salesPage.value = 1
  consPage.value = 1
}
onMounted(load)
</script>

<style scoped>
.stat-grid.two { grid-template-columns: repeat(2, 1fr); }
@media (max-width: 1100px) { .stat-grid.two { grid-template-columns: 1fr; } }
.c-title { font-size: 13px; font-weight: 500; }
.c-sub { font-size: 11px; color: var(--app-muted); margin-top: 3px; }
.muted { color: var(--app-muted); font-size: 12px; }
.amount { color: #0f9d6e; font-weight: 650; font-size: 13px; }
.code { background: #f2f4f8; color: #4f46e5; padding: 3px 8px; border-radius: 6px; font-size: 11px; font-family: var(--el-font-mono); }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 50px 0; color: #b8bece; font-size: 13px; }
.pager { display: flex; justify-content: flex-end; margin-top: 14px; }
</style>
