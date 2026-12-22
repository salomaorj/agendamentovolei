import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  StudentGender,
  StudentLevel,
} from '../../students/schemas/student.schema.js';
import { UserRole } from '../schemas/user.schema.js';

export class AdminUpdateRoleDto {
  @ApiProperty({
    enum: UserRole,
    example: UserRole.COACH,
    description: 'Novo tipo de perfil do usuário',
  })
  @IsEnum(UserRole, {
    message: 'Perfil inválido. Use: admin, coach, coordinator ou student.',
  })
  role: UserRole;

  @ApiPropertyOptional({
    example: '(21) 99999-9999',
    description:
      'Celular/WhatsApp obrigatório ao converter para Aluno caso não exista cadastro de aluno vinculado',
  })
  @IsOptional()
  @IsString({ message: 'O celular/WhatsApp deve ser um texto.' })
  @MaxLength(30, { message: 'O celular/WhatsApp deve ter no máximo 30 caracteres.' })
  phone?: string;

  @ApiPropertyOptional({
    enum: StudentLevel,
    description: 'Nível inicial ao converter para Aluno',
  })
  @IsOptional()
  @IsEnum(StudentLevel, { message: 'Nível de aluno inválido.' })
  level?: StudentLevel;

  @ApiPropertyOptional({
    enum: StudentGender,
    description:
      'Sexo obrigatório ao converter para Aluno caso não exista cadastro de aluno vinculado',
  })
  @IsOptional()
  @IsEnum(StudentGender, { message: 'Sexo inválido. Use: Masculino ou Feminino.' })
  gender?: StudentGender;
}
