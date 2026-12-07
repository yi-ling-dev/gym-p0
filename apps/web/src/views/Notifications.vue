<template>
  <div class="app-page">
    <div class="page-head">
      <div><h1>站内信</h1><p>预约、到期与爽约提醒</p></div>
      <div class="page-actions"><el-button :icon="Refresh" :loading="refreshing" @click="refresh">刷新</el-button><el-button type="primary" :icon="CircleCheck" @click="markAll">全部标为已读</el-button></div>
    </div>

    <section class="panel">
      <div class="panel-head">
        <div><h2>消息列表</h2><div class="sub">{{ unread }} 条未读</div></div>
        <el-radio-group v-model="filter" size="small">
          <el-radio-button value="all">全部</el-radio-button>
          <el-radio-button value="unread">未读</el-radio-button>
        </el-radio-group>
      </div>
      <div class="panel-body notes">
        <div v-if="!filtered.length" class="empty"><el-icon :size="34"><Bell /></el-icon><span>暂无消息</span></div>
        <div v-for="n in filtered" :key="n.id" class="note" :class="{ unread: !n.read }">
          <span class="note-icon" :class="iconClass(n.type)"><el-icon :size="17"><component :is="iconFor(n.type)" /></el-icon></span>
          <div class="note-main">
            <div class="note-top"><b>{{ n.title }}</b><span class="time">{{ n.createdAt.replace('T', ' ').slice(0, 16) }}</span></div>
            <div class="note-text">{{ n.content }}</div>
          </div>
          <el-button v-if="!n.read" link type="primary" size="small" @click="read(n)">标记已读</el-button>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Refresh, CircleCheck, Bell, Calendar, CreditCard, Warning } from '@element-plus/icons-vue'
import { useNotificationsStore } from '../stores/notifications'
import { useRefresh } from '../composables/useRefresh'

const store = useNotificationsStore()
const { refreshing, refresh } = useRefresh(load)
const list = computed(() => store.list)
const filter = ref('all')
const filtered = computed(() => filter.value === 'unread' ? list.value.filter(n => !n.read) : list.value)
const unread = computed(() => store.unread)

const typeLabel: Record<string, string> = {
  BOOKING_OK: '预约成功', BOOKING_CANCELLED: '预约取消', CLASS_CANCELLED: '课程取消',
  CARD_EXPIRING: '到期提醒', NO_SHOW: '爽约记录',
}
function iconFor(t: string) {
  return ({ BOOKING_OK: 'CircleCheck', BOOKING_CANCELLED: 'CircleClose', CLASS_CANCELLED: 'Calendar', CARD_EXPIRING: 'CreditCard', NO_SHOW: 'Warning' } as any)[t] || 'Bell'
}
function iconClass(t: string) {
  return ({ BOOKING_OK: 'icon-green', BOOKING_CANCELLED: 'icon-blue', CLASS_CANCELLED: 'icon-red', CARD_EXPIRING: 'icon-amber', NO_SHOW: 'icon-red' } as any)[t] || 'icon-indigo'
}

async function load() { await store.load() }
async function read(n: any) { await store.read(n.id) }
async function markAll() { await store.readAll(); ElMessage.success('已全部标为已读') }
onMounted(load)
</script>

<style scoped>
.notes { padding: 8px 22px 18px; }
.note { display: flex; align-items: flex-start; gap: 14px; padding: 16px 0; border-bottom: 1px solid var(--app-line); }
.note:last-child { border-bottom: none; }
.note-icon { width: 38px; height: 38px; border-radius: 11px; display: grid; place-items: center; flex-shrink: 0; }
.note-main { flex: 1; min-width: 0; }
.note-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.note-top b { font-size: 13px; font-weight: 600; }
.note.unread .note-top b { color: #1f2430; }
.note:not(.unread) .note-top b { color: #8b93a7; }
.time { font-size: 11px; color: #b0b6c6; white-space: nowrap; }
.note-text { font-size: 12px; color: var(--app-muted); margin-top: 6px; line-height: 1.6; }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 50px 0; color: #b8bece; font-size: 13px; }
</style>
