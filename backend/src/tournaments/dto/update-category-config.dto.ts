import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class UpdateCategoryConfigDto {
  @ApiPropertyOptional({
    example: '2026-12-27',
    description: 'Data no formato YYYY-MM-DD ou string vazia para "A definir"',
  })
  @IsOptional()
  @IsString()
  @Matches(/^(\d{4}-\d{2}-\d{2})?$/, {
    message: 'Informe uma data válida no formato YYYY-MM-DD ou deixe em branco.',
  })
  date?: string;

  @ApiPropertyOptional({ enum: [15, 18, 21], example: 18 })
  @IsOptional()
  @IsInt()
  @IsIn([15, 18, 21], {
    message: 'A pontuação do set deve ser 15, 18 ou 21 pontos.',
  })
  pointsToWin?: 15 | 18 | 21;

  @ApiPropertyOptional({ example: 1, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt({ message: 'A quantidade de sets deve ser um número inteiro.' })
  @Min(1, { message: 'Mínimo de 1 set para vencer o jogo.' })
  @Max(5, { message: 'Máximo de 5 sets para vencer o jogo.' })
  setsToWin?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  registrationOpen?: boolean;
}
