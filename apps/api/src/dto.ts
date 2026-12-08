import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import {
  IsString, IsNotEmpty, IsOptional, IsEnum, IsBoolean, IsNumber,
  IsInt, Min, Max, Length, MinLength, IsDateString,
} from 'class-validator'
import { Type } from 'class-transformer'

// ============ 认证 ============
export class LoginDto {
  @ApiProperty({ description: '登录账号', example: 'admin' })
  @IsString() @IsNotEmpty()
  username: string

  @ApiProperty({ description: '密码', example: '123456' })
  @IsString() @IsNotEmpty()
  password: string
}

// ============ 会员 ============
export class CreateMemberDto {
  @ApiProperty({ example: '张三' })
  @IsString() @IsNotEmpty()
  name: string

  @ApiProperty({ example: '13800000001' })
  @IsString() @IsNotEmpty()
  phone: string

  @ApiPropertyOptional({ enum: ['MALE', 'FEMALE'] })
  @IsOptional() @IsEnum(['MALE', 'FEMALE'])
  gender?: string

  @ApiPropertyOptional({ example: '1995-05-20' })
  @IsOptional() @IsDateString()
  birthDate?: string

  @ApiPropertyOptional() @IsOptional() @IsString()
  emergencyName?: string

  @ApiPropertyOptional() @IsOptional() @IsString()
  emergencyPhone?: string

  @ApiPropertyOptional() @IsOptional() @IsString()
  healthNotes?: string
}

export class UpdateMemberDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @IsNotEmpty()
  name?: string

  @ApiPropertyOptional({ enum: ['MALE', 'FEMALE'] })
  @IsOptional() @IsEnum(['MALE', 'FEMALE'])
  gender?: string

  @ApiPropertyOptional() @IsOptional() @IsDateString()
  birthDate?: string

  @ApiPropertyOptional() @IsOptional() @IsString()
  emergencyName?: string

  @ApiPropertyOptional() @IsOptional() @IsString()
  emergencyPhone?: string

  @ApiPropertyOptional() @IsOptional() @IsString()
  healthNotes?: string

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsOptional() @IsEnum(['ACTIVE', 'INACTIVE'])
  status?: string
}

// ============ 卡产品与卡务 ============
export class CreateCardProductDto {
  @ApiProperty({ example: '次卡 20 次' })
  @IsString() @IsNotEmpty()
  name: string

  @ApiProperty({ enum: ['TIMES', 'MONTH', 'YEAR', 'PT'] })
  @IsEnum(['TIMES', 'MONTH', 'YEAR', 'PT'])
  type: string

  @ApiProperty({ example: 1999 })
  @Type(() => Number) @IsNumber() @Min(0)
  price: number

  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  totalTimes?: number

  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  totalSessions?: number

  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  validityDays?: number
}

export class IssueCardDto {
  @ApiProperty({ description: '卡产品 ID' })
  @IsString() @IsNotEmpty()
  productId: string
}

export class RenewCardDto {
  @ApiPropertyOptional({ description: '延期天数' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  days?: number

  @ApiPropertyOptional({ description: '增加次数' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  times?: number

  @ApiPropertyOptional({ description: '增加课时' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  sessions?: number
}

// ============ 课程与排期 ============
export class CreateTemplateDto {
  @ApiProperty({ example: '瑜伽基础' })
  @IsString() @IsNotEmpty()
  name: string

  @ApiPropertyOptional({ enum: ['GROUP', 'PT'] })
  @IsOptional() @IsEnum(['GROUP', 'PT'])
  type?: string

  @ApiProperty({ description: '教练 Staff ID' })
  @IsString() @IsNotEmpty()
  coachId: string

  @ApiProperty({ description: '教练姓名' })
  @IsString() @IsNotEmpty()
  coachName: string

  @ApiPropertyOptional({ example: 60 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  durationMin?: number

  @ApiPropertyOptional({ example: 20 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  capacity?: number
}

export class CreateScheduleDto {
  @ApiProperty({ description: '课程模板 ID' })
  @IsString() @IsNotEmpty()
  templateId: string

  @ApiProperty({ description: '开课时间 ISO 字符串', example: '2026-12-10T10:00:00.000Z' })
  @IsDateString()
  startAt: string

  @ApiPropertyOptional({ description: '覆盖模板容量' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  capacity?: number
}

// ============ 预约与签到 ============
export class CreateBookingDto {
  @ApiProperty({ description: '场次 ID' })
  @IsString() @IsNotEmpty()
  scheduleId: string

  @ApiProperty({ description: '会员卡 ID' })
  @IsString() @IsNotEmpty()
  memberCardId: string
}

export class CheckInDto {
  @ApiProperty({ description: '预约码', example: 'YTKQ357L' })
  @IsString() @IsNotEmpty() @Length(4, 32)
  code: string
}

// ============ 教练 ============
export class RequestLeaveDto {
  @ApiProperty({ description: '场次 ID' })
  @IsString() @IsNotEmpty()
  scheduleId: string

  @ApiProperty({ description: '请假原因' })
  @IsString() @IsNotEmpty() @Length(1, 200)
  reason: string
}

export class ReviewLeaveDto {
  @ApiProperty({ description: '是否批准', example: true })
  @IsBoolean()
  approve: boolean
}

// ============ 员工 ============
export class CreateStaffDto {
  @ApiProperty({ example: 'zhangsan' })
  @IsString() @IsNotEmpty()
  username: string

  @ApiProperty({ example: '123456' })
  @IsString() @MinLength(6)
  password: string

  @ApiProperty({ example: '张三' })
  @IsString() @IsNotEmpty()
  name: string

  @ApiPropertyOptional({ enum: ['MANAGER', 'RECEPTIONIST', 'COACH'] })
  @IsOptional() @IsEnum(['MANAGER', 'RECEPTIONIST', 'COACH'])
  role?: string

  @ApiPropertyOptional() @IsOptional() @IsString()
  phone?: string
}

export class UpdateStaffDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @IsNotEmpty()
  name?: string

  @ApiPropertyOptional({ enum: ['MANAGER', 'RECEPTIONIST', 'COACH'] })
  @IsOptional() @IsEnum(['MANAGER', 'RECEPTIONIST', 'COACH'])
  role?: string

  @ApiPropertyOptional() @IsOptional() @IsString()
  phone?: string

  @ApiPropertyOptional({ description: '是否启用' })
  @IsOptional() @IsBoolean()
  active?: boolean
}

export class ResetPasswordDto {
  @ApiProperty({ example: '123456' })
  @IsString() @MinLength(6)
  password: string
}

// ============ 候补队列 ============
export class CreateWaitlistDto {
  @ApiProperty({ description: '场次 ID' })
  @IsString() @IsNotEmpty()
  scheduleId: string

  @ApiProperty({ description: '会员卡 ID' })
  @IsString() @IsNotEmpty()
  memberCardId: string
}

// ============ AI 助手 ============
export class AskAiDto {
  @ApiProperty({ example: '年卡可以退吗？' })
  @IsString() @IsNotEmpty() @Length(1, 300)
  question: string
}

export class QueryAiDto {
  @ApiProperty({ example: '最近 30 天哪个时段上座率最高？' })
  @IsString() @IsNotEmpty() @Length(1, 300)
  question: string
}
