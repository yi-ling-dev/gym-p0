# 健身房管理系统 · P0

一个面向单店 / 小型连锁健身房的全栈管理系统 MVP，覆盖会员、卡务、课程排期、预约签到、教练出勤、轻量财务与站内通知的完整业务闭环。

前端按**店长 / 前台 / 教练**三种角色提供差异化工作台，后端做 RBAC 权限与数据范围隔离（教练只能看到自己的课与学员）。

---

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Vue 3 + Vite + TypeScript + Element Plus + Pinia + Vue Router |
| 后端 | NestJS 10 + Prisma 6 + JWT + bcryptjs + node-cron |
| 数据库 | 本地开发用 SQLite（生产可切换 PostgreSQL） |
| 工程 | npm workspaces monorepo |

> 本地使用 SQLite 是为了零环境依赖即可运行；Prisma schema 与业务代码已按可迁移方式设计，切换 PostgreSQL 只需改 datasource 与环境变量。

---

## 功能模块

- **会员管理**：建档、编辑、搜索、状态管理
- **卡务管理**：卡产品（次卡/月卡/年卡/私教课包）、售卡、扣次、冻结、续费、到期提醒
- **课程排期**：课程模板、场次排期、容量管理，并发预约原子控制（事务内条件更新，杜绝超卖）
- **预约签到**：预约、取消（自动退还扣次）、核销签到、爽约自动扫描
- **教练工作台**：只显示分配给自己的课、学员点名（出勤/缺席）、请假申请与审批
- **站内通知**：预约/取消/到期/爽约/请假审批等消息落库，Pinia 统一未读状态
- **轻量财务**：销售流水、消耗流水（扣次/退还/爽约）记录与统计
- **员工账号**：店长管理员工账号、角色、启停、重置密码（bcrypt 加密）

---

## 三角色职责

| 角色 | 账号 | 可见与可做 |
|---|---|---|
| 店长 | `admin` | 全局数据概览、会员/卡/排期/预约、财务、员工账号管理、请假审批 |
| 前台 | `front` | 会员建档与办卡、课程排期、预约与签到、站内信 |
| 教练 | `coach` | 我的课表、学员出勤点名、请假申请、站内信（看不到会员/财务/其他教练的课） |

课程由店长统一安排，教练只能查看自己被分配的场次、记录出勤与提交请假。

---

## 快速开始

### 环境要求

- Node.js 18+
- npm 9+

### 安装与运行

```bash
# 1. 安装依赖（monorepo 根目录）
npm install

# 2. 配置环境变量
cp .env.example apps/api/.env
# 按需修改 apps/api/.env 中的 JWT_SECRET 等配置

# 3. 初始化数据库（建表 + 演示数据）
npm run db:push
npm run db:seed

# 4. 启动前后端
npm run dev
```

启动后：

- 前端：<http://localhost:5173>
- 后端 API：<http://localhost:3000>

### 演示账号

三个账号密码均为 `123456`：

- `admin` — 陈思远（店长）
- `front` — 林晓（前台）
- `coach` — 王磊（教练）

---

## 环境变量

见 `.env.example`：

```env
DATABASE_URL="file:./dev.db"          # SQLite 连接串
JWT_SECRET="change-me-in-production"  # 生产环境务必修改
CANCEL_HOURS_BEFORE=2                 # 开课前 N 小时禁止取消
NOSHOW_HOURS_AFTER=1                  # 开课后 N 小时未签到记为爽约
```

---

## 项目结构

```
gym-p0/
├── apps/
│   ├── api/                  # NestJS 后端
│   │   ├── prisma/
│   │   │   ├── schema.prisma # 数据模型
│   │   │   └── seed.ts       # 演示数据
│   │   └── src/
│   │       ├── auth/         # 登录鉴权
│   │       ├── members/ cards/ classes/ bookings/
│   │       ├── coach/        # 教练专属接口（课表/点名/请假）
│   │       ├── staff/        # 员工账号管理
│   │       ├── notifications/ finance/ tasks/
│   │       └── common.ts     # RBAC 装饰器与守卫
│   └── web/                  # Vue3 前端
│       └── src/
│           ├── views/        # 各角色页面
│           ├── stores/       # Pinia 通知状态
│           ├── composables/  # useRefresh 刷新反馈
│           └── api/          # 接口封装
└── package.json
```

---

## 安全说明

- 密码使用 bcrypt 加密存储，接口不返回密码哈希。
- JWT 鉴权；MVP 版本未实现 token 黑名单，账号停用后旧 token 在有效期内仍可用（生产环境建议补充）。
- 生产部署前请务必修改 `JWT_SECRET`，并启用 HTTPS。

---

## 已知限制

- 当前为 P0 MVP，未接入短信/微信通知、会员自助端、财务对账导出等扩展功能。
- 数据库为本地 SQLite，多实例部署需切换 PostgreSQL。
