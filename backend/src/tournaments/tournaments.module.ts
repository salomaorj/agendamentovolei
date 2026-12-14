import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  TournamentCategory,
  TournamentCategorySchema,
} from './schemas/tournament-category.schema.js';
import {
  TournamentGuest,
  TournamentGuestSchema,
} from './schemas/tournament-guest.schema.js';
import { Student, StudentSchema } from '../students/schemas/student.schema.js';
import { TournamentsController } from './tournaments.controller.js';
import { TournamentsService } from './tournaments.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: TournamentCategory.name, schema: TournamentCategorySchema },
      { name: TournamentGuest.name, schema: TournamentGuestSchema },
      { name: Student.name, schema: StudentSchema },
    ]),
  ],
  controllers: [TournamentsController],
  providers: [TournamentsService],
  exports: [TournamentsService],
})
export class TournamentsModule {}
