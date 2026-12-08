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
        <section class="panel chat-panel">
          <div class="panel-head">
            <div><h2>门店政策问答</h2><div class="sub">从 {{ knowledge.length }} 条政策切片中检索，回答附带出处 · 支持多轮对话</div></div>
            <el-button link :icon="Delete" @click="clearChat">清空对话</el-button>
          </div>
          <div class="chat-body" ref="chatBody">
            <div v-if="!chat.length" class="chat-welcome">
              <el-icon :size="38"><ChatDotRound /></el-icon>
              <h3>你好，我是门店助手</h3>
              <p>关于办卡、退费、预约、签到、私教的问题都可以问我，我会先从知识库检索再作答</p>
              <div class="welcome-chips">
                <el-button v-for="q in examples" :key="q" round size="small" @click="send(q)">{{ q }}</el-button>
              </div>
            </div>
            <template v-else>
              <div v-for="msg in chat" :key="msg.id" class="chat-row" :class="msg.role">
                <div class="avatar">{{ msg.role === 'user' ? '我' : 'AI' }}</div>
                <div class="bubble">
                  <div class="bubble-text">{{ msg.text }}</div>
                  <template v-if="msg.role === 'assistant' && msg.citations?.length">
                    <div class="citation-row"><el-icon :size="12"><Document /></el-icon>出处：{{ msg.citations.join('、') }}</div>
                  </template>
                  <div class="bubble-time">{{ msg.time }}</div>
                </div>
              </div>
              <div v-if="thinking" class="chat-row assistant">
                <div class="avatar">AI</div>
                <div class="bubble thinking"><span class="dot" /><span class="dot" /><span class="dot" />正在检索知识库…</div>
              </div>
            </template>
          </div>
          <div class="chat-input-bar">
            <el-input v-model="question" placeholder="输入你的问题，回车发送，例如：年卡能退吗？" size="large"
              :disabled="thinking" @keyup.enter="send()" />
            <el-button type="primary" size="large" :loading="thinking" :disabled="!question.trim()" @click="send()">发送</el-button>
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
import { nextTick, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Refresh, ChatDotRound, DataAnalysis, MagicStick, Delete, Document } from '@element-plus/icons-vue'
import { api } from '../api'

interface ChatMessage {
  id: number
  role: 'user' | 'assistant'
  text: string
  citations?: string[]
  time: string
}

const tab = ref('ask')
const loading = ref(false)
const thinking = ref(false)
const question = ref('')
const metricQuestion = ref('')
const report = ref('')
const askResult = ref<any>(null)
const queryResult = ref<any>(null)
const reportDetails = ref<any>(null)
const knowledge = ref<any[]>([])
const chat = ref<ChatMessage[]>([])
const chatBody = ref<HTMLElement | null>(null)
let seq = 0

const examples = ['年卡可以退吗？', '预约取消怎么扣次？', '候补是怎么补位的？', '会员卡能冻结吗？', '私教课包多少钱？', '退款多久到账？']
const metricExamples = ['最近营收多少？', '到课率怎么样？', '新增了多少会员？', '有多少流失预警会员？']

function now() {
  return new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}
function scrollBottom() {
  nextTick(() => { if (chatBody.value) chatBody.value.scrollTop = chatBody.value.scrollHeight })
}
function clearChat() {
  chat.value = []
}

async function loadKnowledge() {
  try {
    knowledge.value = await api.aiKnowledge() as any[]
  } catch { /* 拦截器已提示 */ }
}

async function send(preset?: string) {
  const text = (preset ?? question.value).trim()
  if (!text || thinking.value) return
  question.value = ''
  chat.value.push({ id: ++seq, role: 'user', text, time: now() })
  thinking.value = true
  scrollBottom()
  try {
    const res: any = await api.aiAsk(text)
    askResult.value = res
    chat.value.push({ id: ++seq, role: 'assistant', text: res.answer, citations: res.citations, time: now() })
  } catch {
    chat.value.push({ id: ++seq, role: 'assistant', text: '请求失败，请稍后重试。', time: now() })
  } finally {
    thinking.value = false
    scrollBottom()
  }
}

async function query() {
  if (!metricQuestion.value.trim()) return
  loading.value = true
  try {
    queryResult.value = await api.aiQuery(metricQuestion.value)
  } catch { /* 拦截器已提示 */ } finally { loading.value = false }
}

async function generateReport() {
  loading.value = true
  try {
    const result: any = await api.aiWeeklyReport()
    report.value = result.report
    reportDetails.value = result.details
    ElMessage.success('周报草稿已生成，请人工核对')
  } catch { /* 拦截器已提示 */ } finally { loading.value = false }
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
.citation-row { display: flex; align-items: center; gap: 6px; margin-top: 14px; font-size: 12px; color: var(--app-muted); }
.source-row { margin-top: 10px; font-size: 11px; color: var(--app-muted); }
.metric-chip { display: inline-block; margin-top: 14px; padding: 8px 14px; border-radius: 8px; background: #eef0ff; color: #4f46e5; font-size: 13px; }
.metric-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin-top: 16px; }
.metric-cell { padding: 10px 12px; border-radius: 8px; background: var(--el-fill-color-lighter); font-size: 12px; color: var(--app-muted); }
.metric-cell b { display: block; margin-top: 4px; font-size: 15px; color: var(--foreground, #303133); }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 56px 0; color: #b8bece; font-size: 13px; }

/* 对话式问答 */
.chat-panel { overflow: hidden; }
.chat-body { height: 420px; overflow-y: auto; padding: 20px 22px; background: var(--el-fill-color-lighter); }
.chat-welcome { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; gap: 12px; color: #9aa2b4; text-align: center; }
.chat-welcome h3 { margin: 0; font-size: 16px; color: var(--foreground, #303133); }
.chat-welcome p { margin: 0; font-size: 12px; max-width: 420px; line-height: 1.7; }
.welcome-chips { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 12px; }
.chat-row { display: flex; gap: 10px; margin-bottom: 16px; align-items: flex-start; }
.chat-row.user { flex-direction: row-reverse; }
.avatar { flex: 0 0 32px; height: 32px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; color: #fff; background: #4f46e5; }
.chat-row.user .avatar { background: #94a3b8; }
.bubble { max-width: 74%; padding: 12px 15px; border-radius: 12px; background: #fff; border: 1px solid var(--app-line); box-shadow: 0 1px 3px rgba(0,0,0,.03); }
.chat-row.user .bubble { background: #4f46e5; border-color: #4f46e5; color: #fff; }
.bubble-text { white-space: pre-wrap; line-height: 1.75; font-size: 13px; }
.bubble-time { margin-top: 8px; font-size: 10px; color: #b8bece; text-align: right; }
.chat-row.user .bubble-time { color: rgba(255,255,255,.7); }
.bubble.thinking { display: flex; align-items: center; gap: 6px; color: #9aa2b4; font-size: 12px; }
.bubble.thinking .dot { width: 5px; height: 5px; border-radius: 50%; background: #9aa2b4; animation: blink 1.2s infinite; }
.bubble.thinking .dot:nth-child(2) { animation-delay: .2s; }
.bubble.thinking .dot:nth-child(3) { animation-delay: .4s; }
@keyframes blink { 0%,60%,100% { opacity: .25; } 30% { opacity: 1; } }
.chat-input-bar { display: flex; gap: 10px; padding: 14px 18px; border-top: 1px solid var(--app-line); background: #fff; }
</style>
