import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api } from '../api'

export const useNotificationsStore = defineStore('notifications', () => {
  const list = ref<any[]>([])
  const unread = computed(() => list.value.filter((n: any) => !n.read).length)
  const me = JSON.parse(localStorage.getItem('gym_user') || '{}')

  // 会员事件通知全店可见；员工专属通知（请假申请/审批结果）只发给本人
  function visible(n: any) {
    return n.targetType !== 'STAFF' || n.targetId === me?.id
  }

  async function load() {
    const all = (await api.notifications()) as any[]
    list.value = all.filter(visible)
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
