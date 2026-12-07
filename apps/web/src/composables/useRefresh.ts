import { ref } from 'vue'
import { ElMessage } from 'element-plus'

/**
 * 统一的刷新反馈：点击刷新后展示 loading，完成后弹出「已刷新 · 时间」提示。
 * 只在手动点击时提示，页面首次 onMounted 加载不提示。
 */
export function useRefresh(loader: () => Promise<void>) {
  const refreshing = ref(false)

  async function refresh() {
    if (refreshing.value) return
    refreshing.value = true
    try {
      await loader()
      const time = new Date().toLocaleTimeString('zh-CN', { hour12: false })
      ElMessage({ message: `已刷新 · ${time}`, type: 'success', duration: 1800, showClose: false, grouping: true })
    } finally {
      refreshing.value = false
    }
  }

  return { refreshing, refresh }
}
