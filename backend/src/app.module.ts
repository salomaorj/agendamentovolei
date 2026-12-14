import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { MailModule } from './mail/mail.module.js';
import { WhatsAppModule } from './whatsapp/whatsapp.module.js';
import { CourtsModule } from './courts/courts.module.js';
import { StudentsModule } from './students/students.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { RentalsModule } from './rentals/rentals.module.js';
import { SeedModule } from './seed/seed.module.js';
import { TournamentsModule } from './tournaments/tournaments.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        uri:
          configService.get<string>('MONGODB_URI') ??
          'mongodb://localhost:27017/agendamentovolei',
        dbName:
          configService.get<string>('MONGODB_DB_NAME') || 'agendamentovolei',
      }),
    }),
    MailModule,
    WhatsAppModule,
    AuthModule,
    CourtsModule,
    StudentsModule,
    BookingsModule,
    RentalsModule,
    TournamentsModule,
    SeedModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
