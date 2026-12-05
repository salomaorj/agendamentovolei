import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsMongoId } from 'class-validator';

export class ReorderCourtsDto {
  @ApiProperty({
    description: 'Lista ordenada com os IDs das quadras na ordem desejada',
    type: [String],
  })
  @IsArray({ message: 'Informe a lista ordenada de quadras.' })
  @ArrayMinSize(1, { message: 'Informe ao menos uma quadra para ordenar.' })
  @IsMongoId({ each: true, message: 'ID de quadra inválido na ordenação.' })
  courtIds: string[];
}
