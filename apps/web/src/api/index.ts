import axios from 'axios'
import { ElMessage } from 'element-plus'

const http: any = axios.create({ baseURL: '/api', timeout: 10000 })

http.interceptors.request.use((config: any) => {
  const token = localStorage.getItem('gym_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

http.interceptors.response.use(
  (res: any) => res.data,
  (err: any) => {
    const msg = err.response?.data?.message || '请求失败'
    if (err.response?.status === 401) {
      localStorage.removeItem('gym_token')
      location.hash = '#/login'
    }
    ElMessage.error(Array.isArray(msg) ? msg[0] : msg)
    return Promise.reject(err)
  },
)

export const api = {
  login: (username: string, password: string) => http.post('/auth/login', { username, password }),
  me: () => http.get('/auth/me'),
  members: (q?: string) => http.get('/members', { params: { q } }),
  member: (id: string) => http.get(`/members/${id}`),
  createMember: (data: any) => http.post('/members', data),
  updateMember: (id: string, data: any) => http.patch(`/members/${id}`, data),
  products: () => http.get('/card-products'),
  createProduct: (data: any) => http.post('/card-products', data),
  memberCards: (id: string) => http.get(`/members/${id}/cards`),
  issueCard: (id: string, productId: string) => http.post(`/members/${id}/cards`, { productId }),
  freezeCard: (id: string) => http.patch(`/cards/${id}/freeze`),
  unfreezeCard: (id: string) => http.patch(`/cards/${id}/unfreeze`),
  renewCard: (id: string, data: any) => http.patch(`/cards/${id}/renew`, data),
  expiring: (days = 7) => http.get('/cards/expiring', { params: { days } }),
  templates: () => http.get('/class-templates'),
  createTemplate: (data: any) => http.post('/class-templates', data),
  schedules: (params?: any) => http.get('/schedules', { params }),
  createSchedule: (data: any) => http.post('/schedules', data),
  cancelSchedule: (id: string) => http.patch(`/schedules/${id}/cancel`),
  bookings: (params?: any) => http.get('/bookings', { params }),
  createBooking: (data: any) => http.post('/bookings', data),
  cancelBooking: (id: string) => http.delete(`/bookings/${id}`),
  checkIn: (code: string) => http.post('/bookings/check-in', { code }),
  notifications: (params?: any) => http.get('/notifications', { params }),
  readNotification: (id: string) => http.patch(`/notifications/${id}/read`),
  readAllNotifications: () => http.patch('/notifications/read-all'),
  staff: (params?: any) => http.get('/staff', { params }),
  createStaff: (data: any) => http.post('/staff', data),
  updateStaff: (id: string, data: any) => http.patch(`/staff/${id}`, data),
  resetStaffPassword: (id: string, password: string) => http.patch(`/staff/${id}/password`, { password }),
  saleOrders: () => http.get('/finance/sales'),
  consumptions: () => http.get('/finance/consumptions'),
  // 智能化
  analytics: (days = 30) => http.get('/analytics/overview', { params: { days } }),
  rebuildAnalytics: () => http.post('/analytics/rebuild'),
  waitlist: (scheduleId?: string) => http.get('/waitlist', { params: { scheduleId } }),
  joinWaitlist: (data: any) => http.post('/waitlist', data),
  cancelWaitlist: (id: string) => http.delete(`/waitlist/${id}`),
  aiAsk: (question: string) => http.post('/ai/ask', { question }),
  aiQuery: (question: string) => http.post('/ai/query', { question }),
  aiWeeklyReport: () => http.post('/ai/weekly-report'),
  aiKnowledge: () => http.get('/ai/knowledge'),
  // 教练专属
  coachSchedules: (params?: any) => http.get('/coach/schedules', { params }),
  coachStudents: (params?: any) => http.get('/coach/students', { params }),
  coachCheckIn: (bookingId: string) => http.post(`/coach/attendance/${bookingId}/check-in`),
  coachNoShow: (bookingId: string) => http.post(`/coach/attendance/${bookingId}/no-show`),
  requestLeave: (data: any) => http.post('/coach/leaves', data),
  myLeaves: () => http.get('/coach/leaves'),
  allLeaves: () => http.get('/coach/leaves/all'),
  reviewLeave: (id: string, approve: boolean) => http.patch(`/coach/leaves/${id}/review`, { approve }),
  withdrawLeave: (id: string) => http.patch(`/coach/leaves/${id}/withdraw`),
}
