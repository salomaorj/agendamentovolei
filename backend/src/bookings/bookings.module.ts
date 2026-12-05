import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Booking, BookingSchema } from './schemas/booking.schema.js';
import { BookingsService } from './bookings.service.js';
import { BookingsController } from './bookings.controller.js';
import { CheckinReleaseNotifierService } from './checkin-release-notifier.service.js';
import { CourtsModule } from '../courts/courts.module.js';
import { StudentsModule } from '../students/students.module.js';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Booking.name, schema: BookingSchema }]),
    CourtsModule,
    StudentsModule,
  ],
  controllers: [BookingsController],
  providers: [BookingsService, CheckinReleaseNotifierService],
  exports: [BookingsService, MongooseModule],
})
export class BookingsModule {}
