<template>
  <div class="app-page">
    <div class="page-head">
      <div>
        <h1>会员管理</h1>
        <p>管理会员档案、会员卡与到期续费</p>
      </div>
      <div class="page-actions">
        <el-button :icon="Refresh" :loading="refreshing" @click="refresh">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreate">新建会员</el-button>
      </div>
    </div>

    <section class="panel">
      <div class="panel-head">
        <div><h2>会员列表</h2><div class="sub">共 {{ list.length }} 位会员</div></div>
        <el-input v-model="q" placeholder="搜索姓名或手机号" clearable style="width: 240px" :prefix-icon="Search" @keyup.enter="load" @clear="load" />
      </div>
      <el-table :data="list" v-loading="loading" style="width: 100%" :row-style="{ height: '58px' }">
        <el-table-column label="会员" min-width="180">
          <template #default="{ row }">
            <div class="member-cell">
              <div class="avatar">{{ row.name.slice(0, 1) }}</div>
              <div><div class="name">{{ row.name }}</div><div class="phone">{{ row.phone }}</div></div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="性别" width="80">
          <template #default="{ row }"><span class="muted">{{ row.gender === 'MALE' ? '男' : row.gender === 'FEMALE' ? '女' : '-' }}</span></template>
        </el-table-column>
        <el-table-column label="会员卡" min-width="250">
          <template #default="{ row }">
            <div class="card-tags">
              <span v-for="c in row.cards" :key="c.id" class="mini-card" :class="c.status === 'ACTIVE' ? 'on' : 'off'">
                <b>{{ cardTypeLabel(c.type) }}</b>
                <em>{{ c.status === 'ACTIVE' ? (c.remainingTimes != null ? `余${c.remainingTimes}次` : c.remainingSessions != null ? `余${c.remainingSessions}节` : '有效') : statusLabel(c.status) }}</em>
              </span>
              <span v-if="!row.cards.length" class="muted">未开卡</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="健康备注" min-width="150">
          <template #default="{ row }"><span class="muted note">{{ row.healthNotes || '-' }}</span></template>
        </el-table-column>
        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row)">详情</el-button>
            <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
          </template>
        </el-table-column>
        <template #empty><div class="empty"><el-icon :size="30"><User /></el-icon><span>暂无会员数据</span></div></template>
      </el-table>
    </section>

    <el-dialog v-model="formVisible" :title="editing ? '编辑会员' : '新建会员'" width="540px">
      <el-form :model="form" label-width="100px">
        <el-form-item label="姓名"><el-input v-model="form.name" placeholder="请输入姓名" /></el-form-item>
        <el-form-item label="手机号"><el-input v-model="form.phone" :disabled="!!editing" placeholder="请输入手机号" /></el-form-item>
        <el-form-item label="性别">
          <el-radio-group v-model="form.gender"><el-radio value="FEMALE">女</el-radio><el-radio value="MALE">男</el-radio></el-radio-group>
        </el-form-item>
        <el-form-item label="紧急联系人"><el-input v-model="form.emergencyName" /></el-form-item>
        <el-form-item label="紧急电话"><el-input v-model="form.emergencyPhone" /></el-form-item>
        <el-form-item label="健康备注"><el-input v-model="form.healthNotes" type="textarea" :rows="3" placeholder="过敏、疾病等注意事项" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="formVisible = false">取消</el-button><el-button type="primary" @click="save">保存</el-button></template>
    </el-dialog>

    <el-dialog v-model="detailVisible" title="会员详情" width="820px">
      <template v-if="detail">
        <div class="detail-head">
          <div class="avatar lg">{{ detail.name.slice(0, 1) }}</div>
          <div><div class="detail-name">{{ detail.name }}</div><div class="muted">{{ detail.phone }} · {{ detail.gender === 'MALE' ? '男' : '女' }}</div></div>
        </div>
        <el-descriptions :column="2" border class="desc">
          <el-descriptions-item label="紧急联系人">{{ detail.emergencyName || '-' }} {{ detail.emergencyPhone || '' }}</el-descriptions-item>
          <el-descriptions-item label="健康备注">{{ detail.healthNotes || '-' }}</el-descriptions-item>
        </el-descriptions>

        <div class="section-title">会员卡 <span class="muted">({{ detail.cards.length }})</span></div>
        <el-table :data="detail.cards" size="small" style="width: 100%">
          <el-table-column label="卡类型"><template #default="{ row }"><b>{{ row.product?.name || cardTypeLabel(row.type) }}</b></template></el-table-column>
          <el-table-column label="状态"><template #default="{ row }"><span class="badge" :class="statusBadge(row.status)">{{ statusLabel(row.status) }}</span></template></el-table-column>
          <el-table-column label="余额"><template #default="{ row }">{{ row.remainingTimes != null ? row.remainingTimes + ' 次' : row.remainingSessions != null ? row.remainingSessions + ' 节' : '-' }}</template></el-table-column>
          <el-table-column label="有效期"><template #default="{ row }">{{ row.validTo ? row.validTo.slice(0, 10) : '-' }}</template></el-table-column>
          <el-table-column label="操作" width="160">
            <template #default="{ row }">
              <el-button v-if="row.status === 'ACTIVE'" link type="warning" @click="freeze(row)">冻结</el-button>
              <el-button v-if="row.status === 'FROZEN'" link type="success" @click="unfreeze(row)">解冻</el-button>
              <el-button link type="primary" @click="openRenew(row)">续费</el-button>
            </template>
          </el-table-column>
          <template #empty><div class="empty sm">还没有会员卡</div></template>
        </el-table>

        <div class="issue-bar">
          <el-select v-model="issueProductId" placeholder="选择卡产品" style="width: 220px">
            <el-option v-for="p in products" :key="p.id" :label="`${p.name} · ¥${p.price}`" :value="p.id" />
          </el-select>
          <el-button type="primary" :icon="Plus" @click="issue">开卡</el-button>
        </div>
      </template>
    </el-dialog>

    <el-dialog v-model="renewVisible" title="会员卡续费" width="420px">
      <el-form :model="renewForm" label-width="100px">
        <el-form-item label="延长天数"><el-input-number v-model="renewForm.days" :min="0" /></el-form-item>
        <el-form-item label="增加次数"><el-input-number v-model="renewForm.times" :min="0" /></el-form-item>
        <el-form-item label="增加课时"><el-input-number v-model="renewForm.sessions" :min="0" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="renewVisible = false">取消</el-button><el-button type="primary" @click="renew">确认续费</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Search, Refresh, User } from '@element-plus/icons-vue'
import { api } from '../api'
import { useRefresh } from '../composables/useRefresh'

const { refreshing, refresh } = useRefresh(load)

const list = ref<any[]>([])
const loading = ref(false)
const q = ref('')
const formVisible = ref(false)
const editing = ref<any>(null)
const form = reactive<any>({})
const detailVisible = ref(false)
const detail = ref<any>(null)
const products = ref<any[]>([])
const issueProductId = ref('')
const renewVisible = ref(false)
const renewCardId = ref('')
const renewForm = reactive<any>({ days: 30, times: 0, sessions: 0 })

const cardTypeLabel = (t: string) => ({ TIMES: '次卡', MONTH: '月卡', YEAR: '年卡', PT: '私教课包' }[t] || t)
const statusLabel = (s: string) => ({ ACTIVE: '生效中', FROZEN: '已冻结', EXPIRED: '已过期' }[s] || s)
const statusBadge = (s: string) => ({ ACTIVE: 'badge-green', FROZEN: 'badge-blue', EXPIRED: 'badge-gray' }[s] || 'badge-gray')

async function load() {
  loading.value = true
  try { list.value = await api.members(q.value) as any[] } finally { loading.value = false }
}
function openCreate() {
  editing.value = null
  Object.assign(form, { name: '', phone: '', gender: '', emergencyName: '', emergencyPhone: '', healthNotes: '' })
  formVisible.value = true
}
function openEdit(row: any) { editing.value = row; Object.assign(form, row); formVisible.value = true }
async function save() {
  if (editing.value) await api.updateMember(editing.value.id, form)
  else await api.createMember(form)
  ElMessage.success('已保存'); formVisible.value = false; load()
}
async function openDetail(row: any) {
  detail.value = await api.member(row.id)
  detailVisible.value = true
  if (!products.value.length) products.value = await api.products() as any[]
}
async function issue() {
  await api.issueCard(detail.value.id, issueProductId.value)
  ElMessage.success('开卡成功')
  detail.value = await api.member(detail.value.id); load()
}
async function freeze(card: any) {
  await api.freezeCard(card.id); ElMessage.success('已冻结')
  detail.value = await api.member(detail.value.id); load()
}
async function unfreeze(card: any) {
  await api.unfreezeCard(card.id); ElMessage.success('已解冻，有效期已顺延')
  detail.value = await api.member(detail.value.id); load()
}
function openRenew(card: any) { renewCardId.value = card.id; Object.assign(renewForm, { days: 30, times: 0, sessions: 0 }); renewVisible.value = true }
async function renew() {
  await api.renewCard(renewCardId.value, renewForm)
  ElMessage.success('续费成功'); renewVisible.value = false
  detail.value = await api.member(detail.value.id); load()
}
onMounted(load)
</script>

<style scoped>
.member-cell { display: flex; align-items: center; gap: 11px; }
.avatar { width: 36px; height: 36px; border-radius: 10px; background: linear-gradient(135deg, #818cf8, #6366f1); color: #fff; display: grid; place-items: center; font-weight: 600; font-size: 14px; flex-shrink: 0; }
.avatar.lg { width: 52px; height: 52px; border-radius: 14px; font-size: 20px; }
.name { font-size: 13px; font-weight: 600; }
.phone { font-size: 11px; color: var(--app-muted); margin-top: 3px; }
.muted { color: var(--app-muted); font-size: 12px; }
.note { display: inline-block; max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.card-tags { display: flex; gap: 6px; flex-wrap: wrap; }
.mini-card { display: inline-flex; align-items: center; gap: 6px; padding: 4px 9px; border-radius: 7px; font-size: 11px; }
.mini-card b { font-weight: 600; }
.mini-card em { font-style: normal; opacity: .85; }
.mini-card.on { background: #e9f9f3; color: #0f9d6e; }
.mini-card.off { background: #f1f3f7; color: #8b93a7; }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 50px 0; color: #b8bece; font-size: 13px; }
.empty.sm { padding: 20px 0; }
.detail-head { display: flex; align-items: center; gap: 14px; margin-bottom: 20px; }
.detail-name { font-size: 17px; font-weight: 650; }
.desc { margin-bottom: 22px; }
.section-title { font-size: 14px; font-weight: 600; margin-bottom: 12px; }
.issue-bar { display: flex; gap: 10px; margin-top: 18px; padding-top: 18px; border-top: 1px dashed var(--app-line); }
</style>
