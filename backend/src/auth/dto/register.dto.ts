import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  StudentGender,
  StudentLevel,
} from '../../students/schemas/student.schema.js';

export class RegisterDto {
  @ApiProperty({ example: 'Ana Clara Silva' })
  @IsString()
  @IsNotEmpty({ message: 'O nome completo é obrigatório.' })
  @MinLength(2, { message: 'O nome deve ter ao menos 2 caracteres.' })
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: 'ana.clara@email.com' })
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @IsNotEmpty({ message: 'O e-mail é obrigatório.' })
  @MaxLength(120)
  email: string;

  @ApiProperty({ example: 'minhasenha123' })
  @IsString()
  @MinLength(8, { message: 'A senha deve ter ao menos 8 caracteres.' })
  @MaxLength(72)
  password: string;

  @ApiProperty({ example: '(21) 99999-9999' })
  @IsString()
  @IsNotEmpty({ message: 'O telefone/WhatsApp é obrigatório.' })
  @MaxLength(30)
  phone: string;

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
}
