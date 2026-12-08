import { Module } from '@nestjs/common'
import { BookingsController } from './bookings.controller'
import { WaitlistModule } from '../waitlist/waitlist.module'

@Module({ imports: [WaitlistModule], controllers: [BookingsController] })
export class BookingsModule {}
