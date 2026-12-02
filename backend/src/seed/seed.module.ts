import { Module } from '@nestjs/common';
import { CourtsModule } from '../courts/courts.module.js';
import { TeamsModule } from '../teams/teams.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { SeedService } from './seed.service.js';

@Module({
  imports: [CourtsModule, TeamsModule, BookingsModule],
  providers: [SeedService],
})
export class SeedModule {}
