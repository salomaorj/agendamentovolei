import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  BookingStatus,
  ClassLevel,
  ClassType,
  MAX_STUDENTS_PER_CLASS,
} from '../schemas/booking.schema.js';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateBookingDto {
  @ApiProperty({ description: 'ID da quadra (Quadra 1 ou Quadra 2)' })
  @IsMongoId({ message: 'ID da quadra inválido.' })
  @IsNotEmpty()
  courtId: string;

  @ApiPropertyOptional({
    description: `IDs dos alunos pré-cadastrados/matriculados na aula (até ${MAX_STUDENTS_PER_CLASS} alunos)`,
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

  @ApiPropertyOptional({
    enum: ClassType,
    default: ClassType.AULA,
    description: 'Classificação da aula: Aula ou Bate-bola',
  })
  @IsOptional()
  @IsEnum(ClassType, {
    message: 'Classificação inválida. Use: Aula ou Bate-bola.',
  })
  classType?: ClassType;

  @ApiProperty({ example: '2026-12-02' })
  @Matches(DATE_REGEX, { message: 'A data deve estar no formato YYYY-MM-DD.' })
  date: string;

  @ApiProperty({
    example: '18:00',
    description: 'Horário inicial da aula (HH:MM)',
  })
  @Matches(TIME_HHMM_REGEX, {
    message: 'Informe o horário inicial no formato HH:MM.',
  })
  startTime: string;

  @ApiPropertyOptional({
    example: '19:00',
    description:
      'Horário final da aula (HH:MM — se omitido, calculado automaticamente como início + 1h)',
  })
  @IsOptional()
  @Matches(TIME_HHMM_REGEX, {
    message: 'Informe o horário final no formato HH:MM.',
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

  @ApiPropertyOptional({
    example: [2, 4, 5],
    description:
      'Dias da semana em que a aula se repete (0=Dom, 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sáb)',
    type: [Number],
  })
  @IsOptional()
  @IsArray({ message: 'Os dias de repetição devem ser uma lista.' })
  @ArrayMaxSize(7)
  @IsInt({ each: true, message: 'Cada dia da semana deve ser um número de 0 a 6.' })
  @Min(0, { each: true })
  @Max(6, { each: true })
  repeatDaysOfWeek?: number[];

  @ApiPropertyOptional({
    example: '2027-12-01',
    description:
      'Data de término opcional da recorrência (YYYY-MM-DD). Se omitida, repete pelos próximos 12 meses.',
  })
  @IsOptional()
  @Matches(DATE_REGEX, {
    message: 'A data de término deve estar no formato YYYY-MM-DD.',
  })
  repeatEndDate?: string;

  @ApiPropertyOptional({
    example: 1,
    nullable: true,
    description:
      'Quantos dias antes da aula o check-in libera para alunos (null = imediato, 0 = mesmo dia, 1 = dia anterior)',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'Dias de antecedência deve ser um número inteiro.' })
  @Min(0, { message: 'Dias de antecedência deve ser no mínimo 0 (mesmo dia).' })
  @Max(30, { message: 'Dias de antecedência deve ser no máximo 30 dias.' })
  checkinOpenDaysBefore?: number | null;

  @ApiPropertyOptional({
    example: '18:00',
    description:
      'Horário (HH:MM, Brasília) em que o check-in é liberado no dia configurado',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== '' && value !== null)
  @Matches(TIME_HHMM_REGEX, {
    message: 'O horário de liberação do check-in deve estar no formato HH:MM.',
  })
  checkinOpenTime?: string;
}
