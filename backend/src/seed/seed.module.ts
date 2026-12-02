import { Module } from '@nestjs/common';
import { CourtsModule } from '../courts/courts.module.js';
import { StudentsModule } from '../students/students.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { SeedService } from './seed.service.js';

@Module({
  imports: [CourtsModule, StudentsModule, BookingsModule],
  providers: [SeedService],
})
export class SeedModule {}
