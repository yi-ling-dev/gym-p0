import { createRouter, createWebHashHistory } from 'vue-router'
import Login from '../views/Login.vue'
import Layout from '../views/Layout.vue'
import Members from '../views/Members.vue'
import Schedule from '../views/Schedule.vue'
import Bookings from '../views/Bookings.vue'
import Notifications from '../views/Notifications.vue'
import Finances from '../views/Finances.vue'
import Dashboard from '../views/Dashboard.vue'
import Staff from '../views/Staff.vue'
import MySchedule from '../views/MySchedule.vue'
import Attendance from '../views/Attendance.vue'
import AiAssistant from '../views/AiAssistant.vue'

const MANAGER = ['MANAGER']
const FRONT = ['MANAGER', 'RECEPTIONIST']
const COACH = ['COACH']
const ALL = ['MANAGER', 'RECEPTIONIST', 'COACH']

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/login', component: Login },
    {
      path: '/',
      component: Layout,
      children: [
        { path: '', component: Dashboard, meta: { roles: FRONT } },
        { path: 'members', component: Members, meta: { roles: FRONT } },
        { path: 'schedule', component: Schedule, meta: { roles: FRONT } },
        { path: 'bookings', component: Bookings, meta: { roles: FRONT } },
        { path: 'ai', component: AiAssistant, meta: { roles: FRONT } },
        { path: 'finances', component: Finances, meta: { roles: MANAGER } },
        { path: 'leave-review', component: () => import('../views/LeaveReview.vue'), meta: { roles: MANAGER } },
        { path: 'staff', component: Staff, meta: { roles: MANAGER } },
        { path: 'my-schedule', component: MySchedule, meta: { roles: COACH } },
        { path: 'attendance', component: Attendance, meta: { roles: COACH } },
        { path: 'notifications', component: Notifications, meta: { roles: ALL } },
      ],
    },
  ],
})

router.beforeEach((to) => {
  const token = localStorage.getItem('gym_token')
  if (to.path !== '/login' && !token) return '/login'
  if (to.path === '/login' && token) return '/'

  const user = JSON.parse(localStorage.getItem('gym_user') || '{}')
  // 教练的首页是自己的课表，不是经营概览
  if (to.path === '/' && user.role === 'COACH') return '/my-schedule'

  const roles = to.meta.roles as string[] | undefined
  if (roles?.length && !roles.includes(user.role)) {
    return user.role === 'COACH' ? '/my-schedule' : '/'
  }
})
