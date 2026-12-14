import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class MatchSetDto {
  @ApiProperty({ example: 18, minimum: 0, maximum: 99 })
  @IsInt({ message: 'A pontuação deve ser um número inteiro.' })
  @Min(0)
  @Max(99)
  scoreA: number;

  @ApiProperty({ example: 16, minimum: 0, maximum: 99 })
  @IsInt({ message: 'A pontuação deve ser um número inteiro.' })
  @Min(0)
  @Max(99)
  scoreB: number;
}

export class UpdateMatchScoreDto {
  @ApiProperty({ enum: ['point', 'final', 'reset'] })
  @IsIn(['point', 'final', 'reset'], {
    message: 'Modo de lançamento inválido (use point, final ou reset).',
  })
  mode: 'point' | 'final' | 'reset';

  @ApiPropertyOptional({ enum: ['A', 'B'] })
  @IsOptional()
  @IsIn(['A', 'B'], { message: 'Lado inválido (use A ou B).' })
  side?: 'A' | 'B';

  @ApiPropertyOptional({ enum: [1, -1] })
  @IsOptional()
  @IsInt()
  @IsIn([1, -1], { message: 'O incremento de pontos deve ser 1 ou -1.' })
  delta?: 1 | -1;

  @ApiPropertyOptional({ type: [MatchSetDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MatchSetDto)
  sets?: MatchSetDto[];
}
