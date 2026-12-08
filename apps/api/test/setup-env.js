// 测试使用独立数据库，避免污染开发/演示数据
process.env.DATABASE_URL = 'file:./test.db'
process.env.JWT_SECRET = 'test-secret-only'
process.env.CANCEL_HOURS_BEFORE = '2'
process.env.NOSHOW_HOURS_AFTER = '1'
