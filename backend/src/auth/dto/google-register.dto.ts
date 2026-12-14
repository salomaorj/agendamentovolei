import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import {
  StudentGender,
  StudentLevel,
} from '../../students/schemas/student.schema.js';

export class GoogleRegisterDto {
  @ApiProperty({
    description:
      'Token temporário de cadastro retornado por POST /api/auth/google quando o aluno ainda não possui conta',
  })
  @IsString()
  @IsNotEmpty({ message: 'Sessão de cadastro com Google inválida ou expirada.' })
  @MaxLength(4096)
  registrationToken: string;

  @ApiProperty({ example: 'Ana Clara Silva' })
  @IsString()
  @IsNotEmpty({ message: 'Informe seu nome completo.' })
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: '(21) 99999-9999' })
  @IsString()
  @IsNotEmpty({ message: 'Informe seu telefone / WhatsApp.' })
  @MaxLength(30)
  phone: string;

  @ApiProperty({ enum: StudentLevel, example: StudentLevel.INICIANTE })
  @IsEnum(StudentLevel, {
    message:
      'Selecione um nível válido: Iniciante, Iniciante Plus, Intermediário, Intermediário Plus ou Avançado.',
  })
  level: StudentLevel;

  @ApiProperty({ enum: StudentGender, example: StudentGender.FEMININO })
  @IsEnum(StudentGender, {
    message: 'Selecione um sexo válido: Masculino ou Feminino.',
  })
  gender: StudentGender;
}
