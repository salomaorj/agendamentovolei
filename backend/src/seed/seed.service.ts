import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  Court,
  CourtDocument,
  CourtStatus,
} from '../courts/schemas/court.schema.js';
import {
  Team,
  TeamCategory,
  TeamDocument,
  TeamLevel,
} from '../teams/schemas/team.schema.js';
import {
  Booking,
  BookingDocument,
  BookingStatus,
  BookingType,
} from '../bookings/schemas/booking.schema.js';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectModel(Court.name) private readonly courtModel: Model<CourtDocument>,
    @InjectModel(Team.name) private readonly teamModel: Model<TeamDocument>,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.seedCourts();
    await this.seedInitialDataIfEmpty();
  }

  private async seedCourts(): Promise<void> {
    const existingCourts = await this.courtModel.countDocuments().exec();
    if (existingCourts >= 2) {
      return;
    }

    const defaultCourts = [
      {
        number: 1,
        name: 'Quadra 1 — Sol Nascente',
        description:
          'Quadra principal com areia fina peneirada padrão FIVB, rede oficial com antenas e iluminação LED de alta definição.',
        surface: 'Areia Fina Oficial FIVB',
        hasLighting: true,
        isCovered: false,
        openTime: '06:00',
        closeTime: '22:00',
        status: CourtStatus.AVAILABLE,
        maintenanceNote: '',
      },
      {
        number: 2,
        name: 'Quadra 2 — Brisa do Mar',
        description:
          'Quadra lateral com ótima ventilação natural, área de aquecimento exclusiva, ducha refrescante e arquibancada para torcida.',
        surface: 'Areia Fina Oficial FIVB',
        hasLighting: true,
        isCovered: true,
        openTime: '06:00',
        closeTime: '22:00',
        status: CourtStatus.AVAILABLE,
        maintenanceNote: '',
      },
    ];

    for (const court of defaultCourts) {
      await this.courtModel.updateOne(
        { number: court.number },
        { $setOnInsert: court },
        { upsert: true },
      );
    }

    this.logger.log('2 quadras padrão garantidas no MongoDB.');
  }

  private async seedInitialDataIfEmpty(): Promise<void> {
    const teamCount = await this.teamModel.countDocuments().exec();
    if (teamCount > 0) {
      return;
    }

    const courts = await this.courtModel.find().sort({ number: 1 }).exec();
    if (courts.length < 2) {
      return;
    }

    const teams = await this.teamModel.insertMany([
      {
        name: 'Dupla Areia Quente',
        category: TeamCategory.DUPLA_MASCULINA,
        level: TeamLevel.AVANCADO,
        captainName: 'Lucas Andrade',
        phone: '(11) 99123-4567',
        email: 'lucas@areiaquente.com.br',
        players: ['Lucas Andrade', 'Rafael Mendes'],
        color: '#E06D3B',
        active: true,
      },
      {
        name: 'Brisa Feminina',
        category: TeamCategory.DUPLA_FEMININA,
        level: TeamLevel.COMPETICAO,
        captainName: 'Camila Ferreira',
        phone: '(11) 98456-7890',
        email: 'camila@brisafeminina.com.br',
        players: ['Camila Ferreira', 'Juliana Rocha'],
        color: '#1F8A8A',
        active: true,
      },
      {
        name: 'Quarteto Atlântico',
        category: TeamCategory.QUARTETO_MISTO,
        level: TeamLevel.INTERMEDIARIO,
        captainName: 'Pedro Henrique',
        phone: '(11) 97654-3210',
        email: 'pedro@atlantico.com.br',
        players: ['Pedro Henrique', 'Ana Clara', 'Thiago Lima', 'Beatriz Dias'],
        color: '#2B59C3',
        active: true,
      },
      {
        name: 'Turma Manhã Iniciantes',
        category: TeamCategory.TREINO_ESCOLA,
        level: TeamLevel.INICIANTE,
        captainName: 'Fernanda Oliveira',
        phone: '(11) 96321-8765',
        email: 'fernanda@escolavolei.com.br',
        players: [
          'Fernanda Oliveira',
          'Bruno Costa',
          'Larissa Martins',
          'Diego Alves',
        ],
        color: '#D9822B',
        active: true,
      },
      {
        name: 'Dupla Pôr do Sol',
        category: TeamCategory.DUPLA_MISTA,
        level: TeamLevel.INTERMEDIARIO,
        captainName: 'Mariana Souza',
        phone: '(11) 95544-3322',
        email: 'mariana@pordosol.com.br',
        players: ['Mariana Souza', 'Gabriel Nogueira'],
        color: '#2E7D5B',
        active: true,
      },
    ]);

    const today = this.formatDate(new Date());
    const tomorrowDate = new Date();
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrow = this.formatDate(tomorrowDate);

    await this.bookingModel.insertMany([
      {
        court: courts[0]._id,
        team: teams[3]._id,
        date: today,
        startTime: '07:00',
        endTime: '08:00',
        bookingType: BookingType.AULA_PROFESSOR,
        coachName: 'Prof. Ricardo Souza',
        status: BookingStatus.CONFIRMED,
        notes: 'Fundamentos de manchete, toque e deslocamento na areia.',
      },
      {
        court: courts[1]._id,
        team: teams[0]._id,
        date: today,
        startTime: '08:00',
        endTime: '10:00',
        bookingType: BookingType.TREINO_LIVRE,
        coachName: '',
        status: BookingStatus.CONFIRMED,
        notes: 'Treino de saque viagem e transição defensiva.',
      },
      {
        court: courts[0]._id,
        team: teams[1]._id,
        date: today,
        startTime: '10:00',
        endTime: '11:00',
        bookingType: BookingType.AULA_PROFESSOR,
        coachName: 'Prof. Carla Ribeiro',
        status: BookingStatus.CONFIRMED,
        notes: 'Preparação tática para etapa regional.',
      },
      {
        court: courts[0]._id,
        team: teams[2]._id,
        date: today,
        startTime: '17:00',
        endTime: '19:00',
        bookingType: BookingType.JOGO_AMISTOSO,
        coachName: '',
        status: BookingStatus.CONFIRMED,
        notes: 'Amistoso 4x4 com rotação completa.',
      },
      {
        court: courts[1]._id,
        team: teams[4]._id,
        date: today,
        startTime: '18:00',
        endTime: '19:00',
        bookingType: BookingType.TREINO_LIVRE,
        coachName: '',
        status: BookingStatus.PENDING,
        notes: 'Aguardando confirmação final da dupla.',
      },
      {
        court: courts[0]._id,
        team: teams[1]._id,
        date: tomorrow,
        startTime: '08:00',
        endTime: '09:00',
        bookingType: BookingType.AULA_PROFESSOR,
        coachName: 'Prof. Carla Ribeiro',
        status: BookingStatus.CONFIRMED,
        notes: 'Treino físico na areia e bloqueio.',
      },
    ]);

    this.logger.log(
      'Dados iniciais de times e agendamentos de exemplo populados no MongoDB.',
    );
  }

  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
