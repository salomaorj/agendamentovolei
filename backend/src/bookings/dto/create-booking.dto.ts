import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  BookingStatus,
  ClassLevel,
  MAX_STUDENTS_PER_CLASS,
} from '../schemas/booking.schema.js';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const HOURLY_TIME_REGEX = /^([01]\d|2[0-3]):00$/;

export class CreateBookingDto {
  @ApiProperty({ description: 'ID da quadra (Quadra 1 ou Quadra 2)' })
  @IsMongoId({ message: 'ID da quadra inválido.' })
  @IsNotEmpty()
  courtId: string;

  @ApiPropertyOptional({
    description: `IDs dos alunos matriculados na aula (até ${MAX_STUDENTS_PER_CLASS} alunos)`,
    type: [String],
  })
  @IsOptional()
  @IsArray({ message: 'A lista de alunos deve ser um array.' })
  @ArrayMaxSize(MAX_STUDENTS_PER_CLASS, {
    message: `Cada aula permite no máximo ${MAX_STUDENTS_PER_CLASS} alunos.`,
  })
  @IsMongoId({ each: true, message: 'ID de aluno inválido.' })
  studentIds?: string[];

  @ApiPropertyOptional({
    enum: ClassLevel,
    default: ClassLevel.INICIANTE,
    description: 'Nível da turma para este horário',
  })
  @IsOptional()
  @IsEnum(ClassLevel, {
    message:
      'Nível inválido. Use: Iniciante, Iniciante Plus, Intermediário, Intermediário Plus ou Avançado.',
  })
  classLevel?: ClassLevel;

  @ApiProperty({ example: '2026-12-02' })
  @Matches(DATE_REGEX, { message: 'A data deve estar no formato YYYY-MM-DD.' })
  date: string;

  @ApiProperty({
    example: '08:00',
    description: 'Horário de início da aula em hora cheia (HH:00)',
  })
  @Matches(HOURLY_TIME_REGEX, {
    message: 'As aulas são de hora em hora (informe o início no formato HH:00).',
  })
  startTime: string;

  @ApiPropertyOptional({
    example: '09:00',
    description:
      'Horário de término (opcional — calculado automaticamente como início + 1h)',
  })
  @IsOptional()
  @Matches(HOURLY_TIME_REGEX, {
    message: 'O horário de término deve ser em hora cheia (formato HH:00).',
  })
  endTime?: string;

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

  @ApiPropertyOptional({ example: 'Chuva / condições climáticas' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cancellationReason?: string;

  @ApiPropertyOptional({ example: 'Treino de saque viagem e defesa' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}
