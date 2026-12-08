import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { Roles } from '../common'
import { CreateWaitlistDto } from '../dto'
import { WaitlistService } from './waitlist.service'

@ApiTags('候补队列')
@Controller('waitlist')
export class WaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Get()
  @Roles('MANAGER', 'RECEPTIONIST')
  list(@Query('scheduleId') scheduleId?: string) {
    return this.waitlist.list(scheduleId)
  }

  @Post()
  @Roles('MANAGER', 'RECEPTIONIST')
  @ApiOperation({ summary: '满员时加入候补队列' })
  join(@Body() body: CreateWaitlistDto) {
    return this.waitlist.join(body)
  }

  @Delete(':id')
  @Roles('MANAGER', 'RECEPTIONIST')
  cancel(@Param('id') id: string) {
    return this.waitlist.cancel(id)
  }
}
