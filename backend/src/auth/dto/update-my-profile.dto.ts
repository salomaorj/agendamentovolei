import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { StudentGender } from '../../students/schemas/student.schema.js';

export class UpdateMyProfileDto {
  @ApiProperty({ enum: StudentGender, example: StudentGender.FEMININO })
  @IsEnum(StudentGender, {
    message: 'Selecione um sexo válido: Masculino ou Feminino.',
  })
  gender: StudentGender;
}
