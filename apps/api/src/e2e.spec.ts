import { INestApplication } from '@nestjs/common'
import { PrismaService } from './prisma.service'
import { createTestApp, resetDb, seedTestData, login, request } from './test-helper'

describe('健身房管理系统 E2E 测试', () => {
  let app: INestApplication
  let prisma: PrismaService
  let adminToken: string
  let frontToken: string
  let coachToken: string
  let data: Awaited<ReturnType<typeof seedTestData>>
  let passed = 0

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
  const check = (name: string, cond: boolean) => {
    if (!cond) throw new Error(`断言失败: ${name}`)
    passed++
  }

  beforeAll(async () => {
    app = await createTestApp()
    prisma = app.get(PrismaService)
    await resetDb(prisma)
    data = await seedTestData(prisma)
    adminToken = await login(app, 'admin')
    frontToken = await login(app, 'front')
    coachToken = await login(app, 'coach')
  })

  afterAll(async () => {
    await resetDb(prisma)
    await app.close()
  })

  beforeEach(() => { passed = 0 })

  // ============ 1. 并发预约防超卖 ============
  describe('并发预约', () => {
    it('3 个会员抢 1 个名额，只有 1 人成功且 bookedCount 恰好为 1', async () => {
      const schedule = await prisma.schedule.create({
        data: {
          templateId: data.tpl.id, coachId: data.coach.id, coachName: data.coach.name,
          title: '测试瑜伽', type: 'GROUP',
          startAt: new Date(Date.now() + 86400000), endAt: new Date(Date.now() + 86400000 + 3600000),
          capacity: 1, // 只有 1 个名额
        },
      })

      // 并发发起 3 个预约请求
      const results = await Promise.all(
        data.cards.map(cardId =>
          request(app).post('/bookings').set(auth(frontToken)).send({ scheduleId: schedule.id, memberCardId: cardId }),
        ),
      )
      const success = results.filter(r => r.status === 201).length
      const conflict = results.filter(r => r.status === 409).length

      const updated = await prisma.schedule.findUniqueOrThrow({ where: { id: schedule.id } })
      const bookings = await prisma.booking.count({ where: { scheduleId: schedule.id, status: 'BOOKED' } })

      check('仅 1 个预约成功', success === 1)
      check('另 2 个返回名额已满(409)', conflict === 2)
      check('bookedCount 恰好为 1（无超卖）', updated.bookedCount === 1)
      check('有效预约记录恰好 1 条', bookings === 1)
      console.log(`    并发结果: ${success} 成功 / ${conflict} 冲突 / bookedCount=${updated.bookedCount}`)
    })

    it('重复预约同一场次被拒绝', async () => {
      const schedule = await prisma.schedule.create({
        data: {
          templateId: data.tpl.id, coachId: data.coach.id, coachName: data.coach.name,
          title: '测试瑜伽', type: 'GROUP',
          startAt: new Date(Date.now() + 2 * 86400000), endAt: new Date(Date.now() + 2 * 86400000 + 3600000),
          capacity: 5,
        },
      })
      const body = { scheduleId: schedule.id, memberCardId: data.cards[0] }
      const r1 = await request(app).post('/bookings').set(auth(frontToken)).send(body)
      const r2 = await request(app).post('/bookings').set(auth(frontToken)).send(body)
      check('首次预约成功', r1.status === 201)
      check('重复预约返回 409', r2.status === 409)
    })
  })

  // ============ 2. 角色权限隔离 ============
  describe('权限与数据范围', () => {
    it('教练访问会员列表被拒绝(403)', async () => {
      const res = await request(app).get('/members').set(auth(coachToken))
      check('教练访问会员返回 403', res.status === 403)
    })

    it('前台访问财务接口被拒绝(403)', async () => {
      const res = await request(app).get('/finance/sales').set(auth(frontToken))
      check('前台访问财务返回 403', res.status === 403)
    })

    it('教练只能看到自己名下的场次', async () => {
      // 再建一个别的教练的场次
      const otherCoach = await prisma.staff.create({
        data: { username: 'other_coach', passwordHash: 'x', name: '李教练', role: 'COACH' },
      })
      await prisma.schedule.create({
        data: {
          templateId: data.tpl.id, coachId: otherCoach.id, coachName: '李教练',
          title: '别人的课', type: 'GROUP',
          startAt: new Date(Date.now() + 3 * 86400000), endAt: new Date(Date.now() + 3 * 86400000 + 3600000),
          capacity: 10,
        },
      })
      const res = await request(app).get('/coach/schedules').set(auth(coachToken))
      check('教练课表接口返回 200', res.status === 200)
      check('返回的场次全部属于当前教练', (res.body as any[]).every(s => s.coachId === data.coach.id))
      check('看不到其他教练的课', !(res.body as any[]).some(s => s.coachId === otherCoach.id))
    })

    it('无 token 访问受保护接口返回 401', async () => {
      const res = await request(app).get('/members')
      check('未登录返回 401', res.status === 401)
    })
  })

  // ============ 3. 请假审批 + 通知已读闭环 ============
  describe('请假审批通知闭环', () => {
    it('教练提交请假 → 店长收到未读 → 审批后申请通知变已读 + 教练收到结果通知', async () => {
      const schedule = await prisma.schedule.create({
        data: {
          templateId: data.tpl.id, coachId: data.coach.id, coachName: data.coach.name,
          title: '请假测试课', type: 'GROUP',
          startAt: new Date(Date.now() + 4 * 86400000), endAt: new Date(Date.now() + 4 * 86400000 + 3600000),
          capacity: 10,
        },
      })
      const reason = `E2E测试请假-${Date.now()}`

      // 教练提交请假
      const leaveRes = await request(app).post('/coach/leaves').set(auth(coachToken)).send({ scheduleId: schedule.id, reason })
      check('提交请假成功', leaveRes.status === 201)
      const leaveId = leaveRes.body.id

      // 店长看到未读申请通知
      const unreadBefore = await request(app).get('/notifications?unreadOnly=1').set(auth(adminToken))
      const applyNote = (unreadBefore.body as any[]).find(n => n.type === 'COACH_LEAVE' && n.bizId === leaveId)
      check('店长收到未读请假申请通知', !!applyNote)

      // 店长批准
      const reviewRes = await request(app).patch(`/coach/leaves/${leaveId}/review`).set(auth(adminToken)).send({ approve: true })
      check('审批通过', reviewRes.status === 200)

      // 申请通知不再是未读
      const unreadAfter = await request(app).get('/notifications?unreadOnly=1').set(auth(adminToken))
      check('审批后申请通知已读', !(unreadAfter.body as any[]).some(n => n.id === applyNote.id))

      // 教练收到结果通知
      const coachNotes = await request(app).get('/notifications').set(auth(coachToken))
      check('教练收到审批结果通知', (coachNotes.body as any[]).some(n => n.type === 'LEAVE_REVIEW' && n.bizId === leaveId))
    })
  })

  // ============ 4. DTO 参数校验 ============
  describe('参数校验', () => {
    it('非法登录参数被拒绝(400)', async () => {
      const res = await request(app).post('/auth/login').send({ username: '', password: '' })
      check('空账号密码返回 400', res.status === 400)
    })

    it('创建会员缺少必填字段被拒绝(400)', async () => {
      const res = await request(app).post('/members').set(auth(adminToken)).send({ phone: '13800000009' })
      check('缺少 name 返回 400', res.status === 400)
    })

    it('创建员工密码少于 6 位被拒绝(400)', async () => {
      const res = await request(app).post('/staff').set(auth(adminToken))
        .send({ username: 'teststaff', password: '123', name: '测试' })
      check('短密码返回 400', res.status === 400)
    })
  })
})
