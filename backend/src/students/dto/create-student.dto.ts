import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { StudentGender, StudentLevel } from '../schemas/student.schema.js';

export class CreateStudentDto {
  @ApiProperty({ example: 'Lucas Andrade' })
  @IsString()
  @IsNotEmpty({ message: 'O nome do aluno é obrigatório.' })
  @MinLength(2, { message: 'O nome do aluno deve ter ao menos 2 caracteres.' })
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: '(21) 99123-4567' })
  @IsString()
  @IsNotEmpty({ message: 'O telefone/WhatsApp do aluno é obrigatório.' })
  @MaxLength(30)
  phone: string;

  @ApiPropertyOptional({ example: 'lucas@email.com.br' })
  @IsOptional()
  @ValidateIf((o: CreateStudentDto) => Boolean(o.email && o.email.trim()))
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(120)
  email?: string;

  @ApiPropertyOptional({
    enum: StudentLevel,
    default: StudentLevel.INICIANTE,
  })
  @IsOptional()
  @IsEnum(StudentLevel)
  level?: StudentLevel;

  @ApiProperty({ enum: StudentGender, example: StudentGender.FEMININO })
  @IsEnum(StudentGender, {
    message: 'Selecione um sexo válido: Masculino ou Feminino.',
  })
  gender: StudentGender;

  @ApiPropertyOptional({ example: 'Prefere aulas no período da manhã' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
