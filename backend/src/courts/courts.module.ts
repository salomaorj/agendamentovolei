import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Court, CourtSchema } from './schemas/court.schema.js';
import { CourtsService } from './courts.service.js';
import { CourtsController } from './courts.controller.js';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Court.name, schema: CourtSchema }]),
  ],
  controllers: [CourtsController],
  providers: [CourtsService],
  exports: [CourtsService, MongooseModule],
})
export class CourtsModule {}
