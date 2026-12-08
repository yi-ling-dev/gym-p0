<template>
  <div class="app-page">
    <div class="page-head">
      <div>
        <h1>智能助手</h1>
        <p>基于门店知识库与经营指标生成答案，所有内容仅供辅助决策，需人工确认</p>
      </div>
      <div class="page-actions">
        <el-tag size="small" type="info">当前模式：{{ askResult?.provider === 'http' ? '大模型 API' : '离线演示' }}</el-tag>
        <el-button :icon="Refresh" :loading="loading" @click="loadKnowledge">刷新知识库</el-button>
      </div>
    </div>

    <el-tabs v-model="tab" class="ai-tabs">
      <el-tab-pane label="知识问答" name="ask">
        <section class="panel">
          <div class="panel-head">
            <div><h2>门店政策问答</h2><div class="sub">从 {{ knowledge.length }} 条政策切片中检索，回答附带出处</div></div>
          </div>
          <div class="panel-body">
            <div class="ask-row">
              <el-input v-model="question" placeholder="例如：年卡可以退吗？候补是怎么补位的？" size="large" @keyup.enter="ask" />
              <el-button type="primary" size="large" :loading="loading" @click="ask">提问</el-button>
            </div>
            <div class="examples">
              <el-button v-for="q in examples" :key="q" link size="small" @click="question = q; ask()">{{ q }}</el-button>
            </div>
            <div v-if="askResult" class="result-card">
              <div class="result-head"><el-icon :size="16"><ChatDotRound /></el-icon><span>回答</span><el-tag size="small" type="success">已检索知识库</el-tag></div>
              <div class="answer-text">{{ askResult.answer }}</div>
              <div v-if="askResult.citations?.length" class="citation-row">
                <span>出处：</span>
                <el-tag v-for="c in askResult.citations" :key="c" size="small" type="warning">{{ c }}</el-tag>
              </div>
              <div class="source-row">参考切片：{{ askResult.sources?.map((s: any) => s.title).join('、') }}</div>
            </div>
            <div v-else class="empty"><el-icon :size="30"><ChatDotRound /></el-icon><span>输入问题，助手会先检索门店政策再作答</span></div>
          </div>
        </section>
      </el-tab-pane>

      <el-tab-pane label="经营问数" name="query">
        <section class="panel">
          <div class="panel-head">
            <div><h2>自然语言问数</h2><div class="sub">只允许查询预定义指标，模型不能生成任意 SQL</div></div>
          </div>
          <div class="panel-body">
            <div class="ask-row">
              <el-input v-model="metricQuestion" placeholder="例如：最近营收多少？到课率怎么样？" size="large" @keyup.enter="query" />
              <el-button type="primary" size="large" :loading="loading" @click="query">查询</el-button>
            </div>
            <div class="examples">
              <el-button v-for="q in metricExamples" :key="q" link size="small" @click="metricQuestion = q; query()">{{ q }}</el-button>
            </div>
            <div v-if="queryResult" class="result-card">
              <div class="result-head"><el-icon :size="16"><DataAnalysis /></el-icon><span>查询结果</span><el-tag size="small" :type="queryResult.supported ? 'success' : 'warning'">{{ queryResult.supported ? '指标已识别' : '超出范围' }}</el-tag></div>
              <div class="answer-text">{{ queryResult.answer }}</div>
              <div v-if="queryResult.metric" class="metric-chip">{{ queryResult.metric.label }}：<b>{{ queryResult.metric.value }}{{ queryResult.metric.unit }}</b></div>
            </div>
            <div v-else class="empty"><el-icon :size="30"><DataAnalysis /></el-icon><span>用中文提问，系统只返回固定口径的经营指标</span></div>
          </div>
        </section>
      </el-tab-pane>

      <el-tab-pane label="经营周报" name="report">
        <section class="panel">
          <div class="panel-head">
            <div><h2>周报草稿生成</h2><div class="sub">汇总最近 7 天指标，生成后需店长确认再使用</div></div>
            <el-button type="primary" :icon="MagicStick" :loading="loading" @click="generateReport">生成周报</el-button>
          </div>
          <div class="panel-body">
            <el-alert type="warning" :closable="false" show-icon title="AI 生成内容可能存在偏差，请核对经营数据后再对外使用。" style="margin-bottom: 14px" />
            <el-input v-model="report" type="textarea" :rows="12" readonly placeholder="点击右上角按钮生成周报草稿" />
            <div v-if="reportDetails" class="metric-grid">
              <div v-for="(value, key) in reportDetails" :key="key" class="metric-cell"><span>{{ key }}</span><b>{{ value }}</b></div>
            </div>
          </div>
        </section>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Refresh, ChatDotRound, DataAnalysis, MagicStick } from '@element-plus/icons-vue'
import { api } from '../api'

const tab = ref('ask')
const loading = ref(false)
const question = ref('')
const metricQuestion = ref('')
const report = ref('')
const askResult = ref<any>(null)
const queryResult = ref<any>(null)
const reportDetails = ref<any>(null)
const knowledge = ref<any[]>([])

const examples = ['年卡可以退吗？', '预约取消怎么扣次？', '候补是怎么补位的？', '会员卡能冻结吗？']
const metricExamples = ['最近营收多少？', '到课率怎么样？', '新增了多少会员？', '有多少流失预警会员？']

async function loadKnowledge() {
  knowledge.value = await api.aiKnowledge() as any[]
}

async function ask() {
  if (!question.value.trim()) return
  loading.value = true
  try {
    askResult.value = await api.aiAsk(question.value)
  } finally { loading.value = false }
}

async function query() {
  if (!metricQuestion.value.trim()) return
  loading.value = true
  try {
    queryResult.value = await api.aiQuery(metricQuestion.value)
  } finally { loading.value = false }
}

async function generateReport() {
  loading.value = true
  try {
    const result: any = await api.aiWeeklyReport()
    report.value = result.report
    reportDetails.value = result.details
    ElMessage.success('周报草稿已生成，请人工核对')
  } finally { loading.value = false }
}

onMounted(loadKnowledge)
</script>

<style scoped>
.ai-tabs { margin-top: 4px; }
.panel-body { padding: 18px 22px 22px; }
.ask-row { display: flex; gap: 10px; }
.examples { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.result-card { margin-top: 18px; padding: 18px; border: 1px solid var(--app-line); border-radius: 12px; background: var(--el-fill-color-lighter); }
.result-head { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; margin-bottom: 12px; }
.result-head .el-tag { margin-left: auto; }
.answer-text { white-space: pre-wrap; line-height: 1.8; font-size: 13px; }
.citation-row { display: flex; align-items: center; gap: 8px; margin-top: 14px; font-size: 12px; color: var(--app-muted); }
.source-row { margin-top: 10px; font-size: 11px; color: var(--app-muted); }
.metric-chip { display: inline-block; margin-top: 14px; padding: 8px 14px; border-radius: 8px; background: #eef0ff; color: #4f46e5; font-size: 13px; }
.metric-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin-top: 16px; }
.metric-cell { padding: 10px 12px; border-radius: 8px; background: var(--el-fill-color-lighter); font-size: 12px; color: var(--app-muted); }
.metric-cell b { display: block; margin-top: 4px; font-size: 15px; color: var(--foreground, #303133); }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 56px 0; color: #b8bece; font-size: 13px; }
</style>
