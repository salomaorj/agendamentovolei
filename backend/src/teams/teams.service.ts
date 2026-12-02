import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import { Team, TeamDocument } from './schemas/team.schema.js';
import { CreateTeamDto } from './dto/create-team.dto.js';
import { UpdateTeamDto } from './dto/update-team.dto.js';

@Injectable()
export class TeamsService {
  constructor(
    @InjectModel(Team.name) private readonly teamModel: Model<TeamDocument>,
  ) {}

  async create(dto: CreateTeamDto): Promise<TeamDocument> {
    const existing = await this.teamModel
      .findOne({ name: new RegExp(`^${this.escapeRegex(dto.name.trim())}$`, 'i') })
      .exec();

    if (existing) {
      throw new ConflictException(
        `Já existe um time cadastrado com o nome "${dto.name}".`,
      );
    }

    const cleanedPlayers = (dto.players ?? [])
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    const created = new this.teamModel({
      ...dto,
      name: dto.name.trim(),
      captainName: dto.captainName.trim(),
      phone: dto.phone.trim(),
      email: dto.email?.trim() ?? '',
      players: cleanedPlayers,
    });
    return created.save();
  }

  async findAll(filters?: {
    search?: string;
    active?: string;
    level?: string;
    category?: string;
  }): Promise<TeamDocument[]> {
    const query: Record<string, unknown> = {};

    if (filters?.active === 'true') {
      query.active = true;
    } else if (filters?.active === 'false') {
      query.active = false;
    }

    if (filters?.level) {
      query.level = filters.level;
    }

    if (filters?.category) {
      query.category = filters.category;
    }

    if (filters?.search?.trim()) {
      const regex = new RegExp(this.escapeRegex(filters.search.trim()), 'i');
      query.$or = [
        { name: regex },
        { captainName: regex },
        { players: regex },
      ];
    }

    return this.teamModel.find(query).sort({ active: -1, name: 1 }).exec();
  }

  async findOne(id: string): Promise<TeamDocument> {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID do time inválido.');
    }
    const team = await this.teamModel.findById(id).exec();
    if (!team) {
      throw new NotFoundException('Time não encontrado.');
    }
    return team;
  }

  async update(id: string, dto: UpdateTeamDto): Promise<TeamDocument> {
    const team = await this.findOne(id);

    if (dto.name && dto.name.trim().toLowerCase() !== team.name.toLowerCase()) {
      const duplicate = await this.teamModel
        .findOne({
          _id: { $ne: team._id },
          name: new RegExp(`^${this.escapeRegex(dto.name.trim())}$`, 'i'),
        })
        .exec();

      if (duplicate) {
        throw new ConflictException(
          `Já existe um time cadastrado com o nome "${dto.name}".`,
        );
      }
    }

    if (dto.players !== undefined) {
      dto.players = dto.players.map((p) => p.trim()).filter((p) => p.length > 0);
    }

    Object.assign(team, {
      ...dto,
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.captainName !== undefined
        ? { captainName: dto.captainName.trim() }
        : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
      ...(dto.email !== undefined ? { email: dto.email.trim() } : {}),
    });

    return team.save();
  }

  async remove(id: string): Promise<{ deleted: boolean; id: string }> {
    const team = await this.findOne(id);
    await this.teamModel.deleteOne({ _id: team._id }).exec();
    return { deleted: true, id };
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
