import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Student, StudentSchema } from './schemas/student.schema.js';
import {
  StudentRegistrationLog,
  StudentRegistrationLogSchema,
} from './schemas/student-registration-log.schema.js';
import { Booking, BookingSchema } from '../bookings/schemas/booking.schema.js';
import { User, UserSchema } from '../auth/schemas/user.schema.js';
import {
  CourtRental,
  CourtRentalSchema,
} from '../rentals/schemas/rental.schema.js';
import {
  TournamentCategory,
  TournamentCategorySchema,
} from '../tournaments/schemas/tournament-category.schema.js';
import { StudentsService } from './students.service.js';
import { StudentsController } from './students.controller.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Student.name, schema: StudentSchema },
      {
        name: StudentRegistrationLog.name,
        schema: StudentRegistrationLogSchema,
      },
      { name: Booking.name, schema: BookingSchema },
      { name: User.name, schema: UserSchema },
      { name: CourtRental.name, schema: CourtRentalSchema },
      { name: TournamentCategory.name, schema: TournamentCategorySchema },
    ]),
  ],
  controllers: [StudentsController],
  providers: [StudentsService],
  exports: [StudentsService, MongooseModule],
})
export class StudentsModule {}
