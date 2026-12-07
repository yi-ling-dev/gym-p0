<template>
  <div class="app-page">
    <div class="page-head">
      <div>
        <h1>员工账号</h1>
        <p>管理店长、前台与教练的账号和权限</p>
      </div>
      <div class="page-actions">
        <el-button type="primary" :icon="Plus" @click="openCreate">新建员工</el-button>
      </div>
    </div>

    <section class="panel">
      <div class="filter-head">
        <div class="filter-tabs">
          <button
            v-for="t in tabs"
            :key="t.key"
            class="filter-tab"
            :class="[t.tone, { active: activeTab === t.key }]"
            @click="activeTab = t.key"
          >
            <span>{{ t.label }}</span>
            <span class="tab-count">{{ counts[t.key] }}</span>
          </button>
        </div>
        <el-input v-model="q" placeholder="搜索姓名 / 账号 / 手机号" clearable style="width: 250px" :prefix-icon="Search" />
      </div>

      <el-table :data="filtered" v-loading="loading" style="width: 100%" :row-style="{ height: '58px' }">
        <el-table-column label="员工" min-width="190">
          <template #default="{ row }">
            <div class="member-cell">
              <div class="avatar" :class="row.role.toLowerCase()">{{ row.name.slice(0, 1) }}</div>
              <div>
                <div class="name">{{ row.name }} <span v-if="row.id === currentUserId" class="me-tag">我</span></div>
                <div class="phone">@{{ row.username }}</div>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="角色" width="120">
          <template #default="{ row }"><span class="badge" :class="roleBadge(row.role)">{{ roleLabel(row.role) }}</span></template>
        </el-table-column>
        <el-table-column label="手机号" min-width="130">
          <template #default="{ row }"><span class="muted">{{ row.phone || '-' }}</span></template>
        </el-table-column>
        <el-table-column label="状态" width="110">
          <template #default="{ row }">
            <span class="status-dot" :class="row.active ? 'on' : 'off'"></span>
            <span class="status-text">{{ row.active ? '启用中' : '已停用' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="创建时间" width="130">
          <template #default="{ row }"><span class="muted">{{ row.createdAt?.slice(0, 10) }}</span></template>
        </el-table-column>
        <el-table-column label="操作" width="230" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
            <el-button link type="primary" @click="openPassword(row)">重置密码</el-button>
            <el-button v-if="row.active && row.id !== currentUserId" link type="warning" @click="toggleActive(row, false)">停用</el-button>
            <el-button v-if="!row.active" link type="success" @click="toggleActive(row, true)">启用</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <div class="empty">
            <el-icon :size="30"><User /></el-icon>
            <span>{{ q || activeTab !== 'all' ? '没有符合条件的员工' : '暂无员工账号' }}</span>
            <el-button v-if="q || activeTab !== 'all'" link type="primary" @click="q = ''; activeTab = 'all'">清除筛选</el-button>
          </div>
        </template>
      </el-table>
      <div class="list-foot">显示 {{ filtered.length }} / {{ list.length }} 位员工</div>
    </section>

    <el-dialog v-model="formVisible" :title="editing ? '编辑员工' : '新建员工'" width="480px">
      <el-form :model="form" label-width="90px">
        <el-form-item label="账号" v-if="!editing"><el-input v-model="form.username" placeholder="登录用户名" /></el-form-item>
        <el-form-item label="密码" v-if="!editing"><el-input v-model="form.password" type="password" show-password placeholder="至少 6 位" /></el-form-item>
        <el-form-item label="姓名"><el-input v-model="form.name" placeholder="请输入姓名" /></el-form-item>
        <el-form-item label="角色">
          <el-select v-model="form.role" style="width: 100%" :disabled="editingSelf">
            <el-option label="店长" value="MANAGER" />
            <el-option label="前台" value="RECEPTIONIST" />
            <el-option label="教练" value="COACH" />
          </el-select>
          <div v-if="editingSelf" class="field-hint">不能修改自己的角色</div>
        </el-form-item>
        <el-form-item label="手机号"><el-input v-model="form.phone" placeholder="选填" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="formVisible = false">取消</el-button><el-button type="primary" @click="save">保存</el-button></template>
    </el-dialog>

    <el-dialog v-model="pwdVisible" title="重置密码" width="420px">
      <div class="pwd-target">为 <b>{{ pwdTarget?.name }}</b> 设置新密码</div>
      <el-form :model="pwdForm" label-width="90px">
        <el-form-item label="新密码"><el-input v-model="pwdForm.password" type="password" show-password placeholder="至少 6 位" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="pwdVisible = false">取消</el-button><el-button type="primary" @click="savePassword">确认重置</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search, User } from '@element-plus/icons-vue'
import { api } from '../api'

const user = JSON.parse(localStorage.getItem('gym_user') || '{}')
const currentUserId = computed(() => user.id)

type TabKey = 'all' | 'active' | 'inactive' | 'coach'
const tabs: { key: TabKey; label: string; tone: string }[] = [
  { key: 'all', label: '全部员工', tone: 'tone-indigo' },
  { key: 'active', label: '启用中', tone: 'tone-green' },
  { key: 'inactive', label: '已停用', tone: 'tone-gray' },
  { key: 'coach', label: '教练', tone: 'tone-blue' },
]
const activeTab = ref<TabKey>('all')
const q = ref('')

const list = ref<any[]>([])
const loading = ref(false)
const formVisible = ref(false)
const editing = ref<any>(null)
const form = reactive<any>({})
const pwdVisible = ref(false)
const pwdTarget = ref<any>(null)
const pwdForm = reactive<any>({ password: '' })

const editingSelf = computed(() => !!editing.value && editing.value.id === currentUserId.value)

const counts = computed<Record<TabKey, number>>(() => ({
  all: list.value.length,
  active: list.value.filter(s => s.active).length,
  inactive: list.value.filter(s => !s.active).length,
  coach: list.value.filter(s => s.role === 'COACH').length,
}))

const filtered = computed(() => {
  let arr = list.value
  if (activeTab.value === 'active') arr = arr.filter(s => s.active)
  else if (activeTab.value === 'inactive') arr = arr.filter(s => !s.active)
  else if (activeTab.value === 'coach') arr = arr.filter(s => s.role === 'COACH')
  if (q.value.trim()) {
    const k = q.value.trim().toLowerCase()
    arr = arr.filter(s => [s.name, s.username, s.phone].some(v => v && String(v).toLowerCase().includes(k)))
  }
  return arr
})

const roleLabel = (r: string) => ({ MANAGER: '店长', RECEPTIONIST: '前台', COACH: '教练' }[r] || r)
const roleBadge = (r: string) => ({ MANAGER: 'badge-purple', RECEPTIONIST: 'badge-blue', COACH: 'badge-green' }[r] || 'badge-gray')

async function load() {
  loading.value = true
  try {
    list.value = await api.staff({ includeInactive: '1' }) as any[]
  } finally { loading.value = false }
}
function openCreate() {
  editing.value = null
  Object.assign(form, { username: '', password: '', name: '', role: 'RECEPTIONIST', phone: '' })
  formVisible.value = true
}
function openEdit(row: any) {
  editing.value = row
  Object.assign(form, { name: row.name, role: row.role, phone: row.phone || '' })
  formVisible.value = true
}
async function save() {
  if (editing.value) await api.updateStaff(editing.value.id, form)
  else await api.createStaff(form)
  ElMessage.success('已保存'); formVisible.value = false; load()
}
function openPassword(row: any) {
  pwdTarget.value = row
  pwdForm.password = ''
  pwdVisible.value = true
}
async function savePassword() {
  await api.resetStaffPassword(pwdTarget.value.id, pwdForm.password)
  ElMessage.success('密码已重置'); pwdVisible.value = false
}
async function toggleActive(row: any, active: boolean) {
  const action = active ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(`确认${action}账号「${row.name}」？${active ? '' : '停用后该账号将无法登录。'}`, `${action}员工`, { type: 'warning' })
  } catch { return }
  await api.updateStaff(row.id, { active })
  ElMessage.success(`已${action}`); load()
}
onMounted(load)
</script>

<style scoped>
.filter-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px 18px; border-bottom: 1px solid var(--app-line); flex-wrap: wrap; }
.filter-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
.filter-tab { display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 12px 0 13px; border: 1px solid transparent; border-radius: 9px; background: #f6f7fa; color: #68718a; font-size: 13px; cursor: pointer; transition: .15s; font-family: inherit; }
.filter-tab:hover { background: #eef0f6; color: #39405a; }
.filter-tab .tab-count { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; background: #e6e9f0; color: #828ba1; font-size: 11px; display: grid; place-items: center; font-weight: 600; }
.filter-tab.active { font-weight: 600; }
.filter-tab.active .tab-count { color: #fff; }
.filter-tab.tone-indigo.active { background: #eef0ff; color: #4f46e5; border-color: #d8d6fb; }
.filter-tab.tone-indigo.active .tab-count { background: #4f46e5; }
.filter-tab.tone-green.active { background: #e9f9f3; color: #0f9d6e; border-color: #c6efe0; }
.filter-tab.tone-green.active .tab-count { background: #10b981; }
.filter-tab.tone-gray.active { background: #f1f3f7; color: #5d667a; border-color: #e2e6ee; }
.filter-tab.tone-gray.active .tab-count { background: #8b93a7; }
.filter-tab.tone-blue.active { background: #eaf2ff; color: #3468cd; border-color: #cfe0fb; }
.filter-tab.tone-blue.active .tab-count { background: #3b82f6; }

.member-cell { display: flex; align-items: center; gap: 11px; }
.avatar { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; font-weight: 600; font-size: 14px; flex-shrink: 0; color: #fff; background: linear-gradient(135deg, #818cf8, #6366f1); }
.avatar.manager { background: linear-gradient(135deg, #a78bfa, #7c3aed); }
.avatar.coach { background: linear-gradient(135deg, #34d399, #059669); }
.name { font-size: 13px; font-weight: 600; }
.phone { font-size: 11px; color: var(--app-muted); margin-top: 3px; }
.me-tag { font-size: 10px; font-weight: 500; color: #4f46e5; background: #eef0ff; padding: 1px 6px; border-radius: 8px; margin-left: 4px; }
.muted { color: var(--app-muted); font-size: 12px; }
.badge-purple { background: #f3edff; color: #8b5cf6; }
.status-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 7px; vertical-align: middle; }
.status-dot.on { background: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,.12); }
.status-dot.off { background: #b8bece; }
.status-text { font-size: 13px; color: #475066; }
.list-foot { padding: 12px 22px; font-size: 12px; color: var(--app-muted); border-top: 1px solid var(--app-line); }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 46px 0; color: #b8bece; font-size: 13px; }
.pwd-target { font-size: 13px; color: var(--app-muted); margin-bottom: 16px; }
.pwd-target b { color: var(--app-text); }
.field-hint { font-size: 11px; color: var(--app-muted); margin-top: 4px; }
</style>
