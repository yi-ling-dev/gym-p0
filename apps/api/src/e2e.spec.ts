import { INestApplication } from '@nestjs/common'
import { PrismaService } from './prisma.service'
import { TasksService } from './tasks/tasks.service'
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

  // ============ 4. 通知数据隔离（后端强制，前端零信任） ============
  describe('通知数据隔离', () => {
    it('员工专属通知仅本人可见，传 targetId 也无法越权', async () => {
      // 给店长单独造一条员工专属通知
      const privateNote = await prisma.notification.create({
        data: {
          targetType: 'STAFF', targetId: data.admin.id, type: 'COACH_LEAVE',
          title: '店长专属', content: '这条只有店长能看',
        },
      })
      // 教练直接查询，且恶意传 targetId=店长ID
      const res = await request(app)
        .get(`/notifications?targetId=${data.admin.id}`)
        .set(auth(coachToken))
      const list = res.body as any[]
      check('查询返回 200', res.status === 200)
      check('教练看不到店长专属通知', !list.some(n => n.id === privateNote.id))
      // 教练尝试直接标记店长通知已读 → 403
      const patch = await request(app)
        .patch(`/notifications/${privateNote.id}/read`)
        .set(auth(coachToken))
      check('越权标记他人通知被拒绝(403)', patch.status === 403)
      // 店长本人可见
      const mgrRes = await request(app).get('/notifications').set(auth(adminToken))
      check('店长本人能看到该通知', (mgrRes.body as any[]).some(n => n.id === privateNote.id))
    })
  })

  // ============ 5. 定时任务幂等性 ============
  describe('定时任务幂等', () => {
    it('同一张卡重复扫描到期提醒只产生一条通知', async () => {
      const tasks = app.get(TasksService)
      const member = await prisma.member.create({ data: { name: '到期用户', phone: '13700000001' } })
      const card = await prisma.memberCard.create({
        data: {
          memberId: member.id, productId: data.product.id, type: 'TIMES', status: 'ACTIVE',
          remainingTimes: 3, validTo: new Date(Date.now() + 3 * 86400000),
        },
      })
      await tasks.expireCards()
      await tasks.expireCards() // 同一小时内再扫一次
      const notes = await prisma.notification.count({
        where: { type: 'CARD_EXPIRING', targetId: member.id },
      })
      check('重复扫描仅 1 条到期通知（幂等）', notes === 1)
      check('通知带幂等 bizId', !!(await prisma.notification.findFirst({ where: { type: 'CARD_EXPIRING', targetId: member.id } }))?.bizId)
    })

    it('爽约扫描重复执行不重复扣减 bookedCount', async () => {
      const tasks = app.get(TasksService)
      const schedule = await prisma.schedule.create({
        data: {
          templateId: data.tpl.id, coachId: data.coach.id, coachName: data.coach.name,
          title: '爽约测试课', type: 'GROUP',
          startAt: new Date(Date.now() - 3 * 3600000), endAt: new Date(Date.now() - 2 * 3600000),
          capacity: 10, bookedCount: 1,
        },
      })
      const cardId = data.cards[0]
      const booking = await prisma.booking.create({
        data: {
          scheduleId: schedule.id, memberId: (await prisma.memberCard.findUniqueOrThrow({ where: { id: cardId } })).memberId,
          memberCardId: cardId, status: 'BOOKED', code: 'NOSHOW1',
        },
      })
      await tasks.markNoShows()
      await tasks.markNoShows() // 第二次扫描应跳过
      const updated = await prisma.schedule.findUniqueOrThrow({ where: { id: schedule.id } })
      const b = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })
      check('bookedCount 只减 1 次', updated.bookedCount === 0)
      check('预约状态为 NO_SHOW', b.status === 'NO_SHOW')
      const n = await prisma.notification.count({ where: { type: 'NO_SHOW', targetId: b.memberId } })
      check('爽约通知仅 1 条', n === 1)
    })
  })

  // ============ 6. 请假批准联动场次 ============
  describe('请假联动场次', () => {
    it('批准请假后场次取消、学员退次并收到通知', async () => {
      const schedule = await prisma.schedule.create({
        data: {
          templateId: data.tpl.id, coachId: data.coach.id, coachName: data.coach.name,
          title: '联动测试课', type: 'GROUP',
          startAt: new Date(Date.now() + 5 * 86400000), endAt: new Date(Date.now() + 5 * 86400000 + 3600000),
          capacity: 10, bookedCount: 1,
        },
      })
      const cardId = data.cards[1]
      const cardBefore = await prisma.memberCard.findUniqueOrThrow({ where: { id: cardId } })
      const booking = await prisma.booking.create({
        data: {
          scheduleId: schedule.id, memberId: cardBefore.memberId, memberCardId: cardId,
          status: 'BOOKED', code: 'LEAVE001',
        },
      })
      const leaveRes = await request(app).post('/coach/leaves').set(auth(coachToken))
        .send({ scheduleId: schedule.id, reason: '联动测试请假' })
      check('提交请假成功', leaveRes.status === 201)

      const review = await request(app).patch(`/coach/leaves/${leaveRes.body.id}/review`)
        .set(auth(adminToken)).send({ approve: true })
      check('审批成功', review.status === 200)
      check('返回受影响预约数=1', review.body.affectedBookings === 1)

      const s = await prisma.schedule.findUniqueOrThrow({ where: { id: schedule.id } })
      const b = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })
      const cardAfter = await prisma.memberCard.findUniqueOrThrow({ where: { id: cardId } })
      check('场次状态变为 CANCELLED', s.status === 'CANCELLED')
      check('bookedCount 归零', s.bookedCount === 0)
      check('学员预约被取消', b.status === 'CANCELLED')
      check('学员扣次已退还', cardAfter.remainingTimes === (cardBefore.remainingTimes ?? 0) + 1)
      const notice = await prisma.notification.findFirst({
        where: { type: 'CLASS_CANCELLED', targetId: cardBefore.memberId },
      })
      check('学员收到课程取消通知', !!notice)
    })
  })

  // ============ 7. 金额 Decimal 精度 ============
  describe('金额精度', () => {
    it('金额以 Decimal 精确存储，不受浮点误差影响', async () => {
      const product = await prisma.cardProduct.create({
        data: { name: '精度测试卡', type: 'TIMES', price: 0.1, totalTimes: 5 },
      })
      // 0.1 + 0.2 在 Float 下会得到 0.30000000000000004
      const sum = (await prisma.cardProduct.findMany({ where: { id: { in: [product.id, data.product.id] } } }))
        .reduce((acc, p) => acc + Number(p.price), 0)
      const stored = await prisma.cardProduct.findUniqueOrThrow({ where: { id: product.id } })
      check('Decimal 存 0.1 精确无误', Number(stored.price) === 0.1)
      check('金额累加无浮点误差', Math.abs(sum - 1000.1) < 1e-9)
    })
  })

  // ============ 8. DTO 参数校验 ============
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

  // ============ 9. 候补队列自动补位 ============
  describe('候补队列', () => {
    it('满员加入候补，取消预约后自动补位且通知新学员', async () => {
      const schedule = await prisma.schedule.create({
        data: {
          templateId: data.tpl.id, coachId: data.coach.id, coachName: data.coach.name,
          title: '候补测试课', type: 'GROUP',
          startAt: new Date(Date.now() + 6 * 86400000), endAt: new Date(Date.now() + 6 * 86400000 + 3600000),
          capacity: 1,
        },
      })
      const first = await request(app).post('/bookings').set(auth(frontToken))
        .send({ scheduleId: schedule.id, memberCardId: data.cards[0] })
      check('首位预约成功', first.status === 201)

      const joined = await request(app).post('/waitlist').set(auth(frontToken))
        .send({ scheduleId: schedule.id, memberCardId: data.cards[1] })
      check('满员后加入候补成功', joined.status === 201)
      const duplicate = await request(app).post('/waitlist').set(auth(frontToken))
        .send({ scheduleId: schedule.id, memberCardId: data.cards[1] })
      check('重复候补被拒绝', duplicate.status === 409)

      const bookingsRes = await request(app).get(`/bookings?scheduleId=${schedule.id}`).set(auth(frontToken))
      const firstBooking = (bookingsRes.body as any[]).find(b => b.memberCardId === data.cards[0])
      const cancelled = await request(app).delete(`/bookings/${firstBooking.id}`).set(auth(frontToken))
      check('取消预约成功', cancelled.status === 200)
      check('返回自动补位结果', cancelled.body.promotion?.promoted === true)

      const list = await request(app).get(`/waitlist?scheduleId=${schedule.id}`).set(auth(frontToken))
      check('候补记录已处理', (list.body as any[]).length === 0)
      const updated = await prisma.schedule.findUniqueOrThrow({ where: { id: schedule.id } })
      check('补位后 bookedCount 仍为 1', updated.bookedCount === 1)
      const promotedBooking = await prisma.booking.findFirst({
        where: { scheduleId: schedule.id, memberCardId: data.cards[1], status: 'BOOKED' },
      })
      check('候补会员自动生成预约', !!promotedBooking)
      const notice = await prisma.notification.findFirst({
        where: { type: 'WAITLIST_PROMOTED', targetId: (await prisma.memberCard.findUniqueOrThrow({ where: { id: data.cards[1] } })).memberId },
      })
      check('候补会员收到通知', !!notice)
    })
  })

  // ============ 10. 经营分析与 AI 助手 ============
  describe('经营分析与 AI 助手', () => {
    it('指标物化幂等且驾驶舱接口返回完整结构', async () => {
      const first = await request(app).post('/analytics/rebuild').set(auth(adminToken))
      const second = await request(app).post('/analytics/rebuild').set(auth(adminToken))
      check('首次物化成功', first.status === 201)
      check('重复物化成功', second.status === 201)
      const overview = await request(app).get('/analytics/overview?days=30').set(auth(frontToken))
      check('驾驶舱接口返回 200', overview.status === 200)
      check('包含每日趋势', Array.isArray(overview.body.daily))
      check('包含时段热力图', Array.isArray(overview.body.heatmap))
      check('包含教练负荷', Array.isArray(overview.body.coaches))
      check('包含汇总指标', typeof overview.body.totals?.attendanceRate === 'number')
      const count = await prisma.analyticsDaily.count()
      check('重复物化不产生重复日期', count === new Set((await prisma.analyticsDaily.findMany()).map(r => r.date)).size)
    })

    it('知识问答带出处，受限问数只返回预定义指标', async () => {
      const rebuilt = await request(app).post('/ai/rebuild-knowledge').set(auth(adminToken))
      check('知识索引重建成功', rebuilt.status === 201)
      const ask = await request(app).post('/ai/ask').set(auth(frontToken)).send({ question: '年卡退卡规则是什么' })
      check('问答接口返回 201', ask.status === 201)
      check('回答带出处', (ask.body.citations as string[]).some(c => c.includes('年卡退卡')))
      const query = await request(app).post('/ai/query').set(auth(frontToken)).send({ question: '最近营收多少' })
      check('问数接口返回 201', query.status === 201)
      check('识别为营收指标', query.body.metric?.key === 'revenue')
      const report = await request(app).post('/ai/weekly-report').set(auth(adminToken))
      check('周报生成成功', report.status === 201)
      check('周报包含经营结论', String(report.body.report).includes('经营'))
    })
  })
})
