import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { StudentRegistrationSource } from '../schemas/student-registration-log.schema.js';

export class QueryRegistrationLogDto {
  @ApiPropertyOptional({
    description: 'Busca por nome, e-mail, telefone ou nível',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({
    enum: StudentRegistrationSource,
    description: 'Filtra pela origem do cadastro',
  })
  @IsOptional()
  @IsEnum(StudentRegistrationSource)
  source?: StudentRegistrationSource;
}
