import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { BookingStatus, BookingType } from '../schemas/booking.schema.js';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateBookingDto {
  @ApiProperty({ description: 'ID da quadra (Quadra 1 ou Quadra 2)' })
  @IsMongoId({ message: 'ID da quadra inválido.' })
  @IsNotEmpty()
  courtId: string;

  @ApiProperty({ description: 'ID do time' })
  @IsMongoId({ message: 'ID do time inválido.' })
  @IsNotEmpty()
  teamId: string;

  @ApiProperty({ example: '2026-12-02' })
  @Matches(DATE_REGEX, { message: 'A data deve estar no formato YYYY-MM-DD.' })
  date: string;

  @ApiProperty({ example: '08:00' })
  @Matches(TIME_REGEX, {
    message: 'O horário de início deve estar no formato HH:mm.',
  })
  startTime: string;

  @ApiProperty({ example: '09:00' })
  @Matches(TIME_REGEX, {
    message: 'O horário de término deve estar no formato HH:mm.',
  })
  endTime: string;

  @ApiPropertyOptional({
    enum: BookingType,
    default: BookingType.TREINO_LIVRE,
  })
  @IsOptional()
  @IsEnum(BookingType)
  bookingType?: BookingType;

  @ApiPropertyOptional({ example: 'Prof. Ricardo Souza' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  coachName?: string;

  @ApiPropertyOptional({
    enum: BookingStatus,
    default: BookingStatus.CONFIRMED,
  })
  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;

  @ApiPropertyOptional({ example: 'Treino de saque viagem e defesa' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}
