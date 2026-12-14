import { ApiProperty } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  StudentGender,
  StudentLevel,
} from '../../students/schemas/student.schema.js';

export class CreateGuestDto {
  @ApiProperty({ example: 'Rafael Monteiro' })
  @IsString()
  @IsNotEmpty({ message: 'O nome do participante é obrigatório.' })
  @MinLength(2, {
    message: 'O nome do participante deve ter ao menos 2 caracteres.',
  })
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: '(21) 99123-4567' })
  @IsString()
  @IsNotEmpty({ message: 'O celular/WhatsApp do participante é obrigatório.' })
  @MaxLength(30)
  phone: string;

  @ApiProperty({ enum: StudentLevel, example: StudentLevel.INTERMEDIARIO })
  @IsEnum(StudentLevel, { message: 'Selecione um nível válido.' })
  level: StudentLevel;

  @ApiProperty({ enum: StudentGender, example: StudentGender.MASCULINO })
  @IsEnum(StudentGender, {
    message: 'Selecione um sexo válido: Masculino ou Feminino.',
  })
  gender: StudentGender;
}
