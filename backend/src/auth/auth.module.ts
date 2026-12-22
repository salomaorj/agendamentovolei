import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from './schemas/user.schema.js';
import { Student, StudentSchema } from '../students/schemas/student.schema.js';
import {
  StudentRegistrationLog,
  StudentRegistrationLogSchema,
} from '../students/schemas/student-registration-log.schema.js';
import { Booking, BookingSchema } from '../bookings/schemas/booking.schema.js';
import {
  CourtRental,
  CourtRentalSchema,
} from '../rentals/schemas/rental.schema.js';
import {
  TournamentCategory,
  TournamentCategorySchema,
} from '../tournaments/schemas/tournament-category.schema.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { OptionalJwtAuthGuard } from './guards/optional-jwt-auth.guard.js';
import { RolesGuard } from './guards/roles.guard.js';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Student.name, schema: StudentSchema },
      {
        name: StudentRegistrationLog.name,
        schema: StudentRegistrationLogSchema,
      },
      { name: Booking.name, schema: BookingSchema },
      { name: CourtRental.name, schema: CourtRentalSchema },
      { name: TournamentCategory.name, schema: TournamentCategorySchema },
    ]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const isProd = configService.get<string>('NODE_ENV') === 'production';
        const configuredSecret = (
          configService.get<string>('JWT_SECRET') ?? ''
        ).trim();

        if (isProd && configuredSecret.length < 32) {
          throw new Error(
            'JWT_SECRET obrigatória em produção com pelo menos 32 caracteres.',
          );
        }

        return {
          secret:
            configuredSecret ||
            'escolinha-bernard-volei-dev-jwt-secret-local-only',
          signOptions: { expiresIn: '7d', algorithm: 'HS256' },
          verifyOptions: { algorithms: ['HS256'] },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, OptionalJwtAuthGuard, RolesGuard],
  exports: [
    AuthService,
    JwtModule,
    JwtAuthGuard,
    OptionalJwtAuthGuard,
    RolesGuard,
    MongooseModule,
  ],
})
export class AuthModule {}
