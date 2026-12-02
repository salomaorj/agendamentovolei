import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import { Court, CourtDocument } from './schemas/court.schema.js';
import { UpdateCourtDto } from './dto/update-court.dto.js';

@Injectable()
export class CourtsService {
  constructor(
    @InjectModel(Court.name) private readonly courtModel: Model<CourtDocument>,
  ) {}

  async findAll(): Promise<CourtDocument[]> {
    return this.courtModel.find().sort({ number: 1 }).exec();
  }

  async findOne(id: string): Promise<CourtDocument> {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID da quadra inválido.');
    }
    const court = await this.courtModel.findById(id).exec();
    if (!court) {
      throw new NotFoundException('Quadra não encontrada.');
    }
    return court;
  }

  async update(id: string, dto: UpdateCourtDto): Promise<CourtDocument> {
    const court = await this.findOne(id);

    const openTime = dto.openTime ?? court.openTime;
    const closeTime = dto.closeTime ?? court.closeTime;
    if (openTime >= closeTime) {
      throw new BadRequestException(
        'O horário de abertura deve ser anterior ao horário de fechamento.',
      );
    }

    court.name = `Quadra ${court.number}`;
    if (dto.description !== undefined) court.description = dto.description.trim();
    if (dto.surface !== undefined) court.surface = dto.surface.trim();
    if (dto.hasLighting !== undefined) court.hasLighting = dto.hasLighting;
    if (dto.isCovered !== undefined) court.isCovered = dto.isCovered;
    if (dto.openTime !== undefined) court.openTime = dto.openTime;
    if (dto.closeTime !== undefined) court.closeTime = dto.closeTime;
    if (dto.status !== undefined) court.status = dto.status;
    if (dto.maintenanceNote !== undefined) {
      court.maintenanceNote = dto.maintenanceNote.trim();
    }

    return court.save();
  }
}
