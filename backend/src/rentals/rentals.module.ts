import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RentalsController } from './rentals.controller.js';
import { RentalsService } from './rentals.service.js';
import { CourtRental, CourtRentalSchema } from './schemas/rental.schema.js';
import { Court, CourtSchema } from '../courts/schemas/court.schema.js';
import { Student, StudentSchema } from '../students/schemas/student.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CourtRental.name, schema: CourtRentalSchema },
      { name: Court.name, schema: CourtSchema },
      { name: Student.name, schema: StudentSchema },
    ]),
  ],
  controllers: [RentalsController],
  providers: [RentalsService],
  exports: [RentalsService],
})
export class RentalsModule {}
