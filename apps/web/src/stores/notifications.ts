import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api } from '../api'

export const useNotificationsStore = defineStore('notifications', () => {
  const list = ref<any[]>([])
  const unread = computed(() => list.value.filter((n: any) => !n.read).length)

  // 可见范围由后端基于 JWT 身份强制过滤，前端零信任：
  // 不再从 localStorage 读取身份做二次筛选（那样手改 localStorage 即可越权）
  async function load() {
    list.value = (await api.notifications()) as any[]
  }

  async function read(id: string) {
    await api.readNotification(id)
    await load()
  }

  async function readAll() {
    // 逐条标记，避免把别人的员工专属通知一起标已读
    const unreadIds = list.value.filter((n: any) => !n.read).map((n: any) => n.id)
    await Promise.all(unreadIds.map((id: string) => api.readNotification(id)))
    await load()
  }

  return { list, unread, load, read, readAll }
})
