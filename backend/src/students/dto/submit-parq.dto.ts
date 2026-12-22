import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class SubmitParqDto {
  @ApiProperty({ description: 'Nome completo do(a) aluno/atleta' })
  @IsString()
  @IsNotEmpty({ message: 'Informe o nome completo.' })
  @MaxLength(160)
  fullName: string;

  @ApiProperty({ description: 'Telefone do(a) aluno/atleta' })
  @IsString()
  @IsNotEmpty({ message: 'Informe o telefone do aluno.' })
  @MaxLength(40)
  phone: string;

  @ApiProperty({ description: 'CPF do(a) aluno/atleta (11 dígitos)' })
  @IsString()
  @IsNotEmpty({ message: 'Informe o CPF.' })
  @Matches(/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/, {
    message: 'Informe um CPF válido (11 dígitos).',
  })
  cpf: string;

  @ApiProperty({
    description: 'Data de nascimento (YYYY-MM-DD)',
    example: '1998-05-14',
  })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Informe uma data de nascimento válida (AAAA-MM-DD).',
  })
  birthDate: string;

  @ApiProperty({ description: 'Indica se o aluno/atleta é menor de idade' })
  @IsBoolean()
  isMinor: boolean;

  @ApiProperty({ description: 'Nome do responsável ou contato de emergência' })
  @IsString()
  @IsNotEmpty({
    message: 'Informe o nome do responsável ou contato de emergência.',
  })
  @MaxLength(160)
  emergencyContactName: string;

  @ApiProperty({
    description: 'Telefone do responsável ou contato de emergência',
  })
  @IsString()
  @IsNotEmpty({
    message: 'Informe o telefone do responsável ou contato de emergência.',
  })
  @MaxLength(40)
  emergencyContactPhone: string;

  @ApiProperty({ description: 'Autorização gratuita de uso de imagem' })
  @IsBoolean()
  imageUseAuthorized: boolean;

  @ApiProperty()
  @IsBoolean()
  heartOrBloodPressureIssue: boolean;

  @ApiProperty()
  @IsBoolean()
  chestPainDuringActivity: boolean;

  @ApiProperty()
  @IsBoolean()
  chestPainLastMonth: boolean;

  @ApiProperty()
  @IsBoolean()
  boneOrJointIssue: boolean;

  @ApiProperty()
  @IsBoolean()
  dizzinessOrLossOfConsciousness: boolean;

  @ApiProperty()
  @IsBoolean()
  continuousMedication: boolean;

  @ApiProperty()
  @IsBoolean()
  continuousMedicalTreatment: boolean;

  @ApiProperty()
  @IsBoolean()
  heartOrPressureTreatment: boolean;

  @ApiProperty()
  @IsBoolean()
  surgeryAffectingActivity: boolean;

  @ApiProperty()
  @IsBoolean()
  otherMedicalReason: boolean;

  @ApiProperty({
    description:
      'Declaração de ciência sobre recomendação médica e responsabilidade',
  })
  @IsBoolean()
  declarationAccepted: boolean;
}
