import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SelfEnrollDto {
  @ApiPropertyOptional({
    description:
      'ID do aluno parceiro para categorias de duplas (omitir no Rei da Praia)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  partnerStudentId?: string;
}
