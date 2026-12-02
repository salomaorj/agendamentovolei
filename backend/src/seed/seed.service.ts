import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  Court,
  CourtDocument,
  CourtStatus,
} from '../courts/schemas/court.schema.js';
import {
  Student,
  StudentDocument,
  StudentLevel,
} from '../students/schemas/student.schema.js';
import {
  Booking,
  BookingDocument,
  BookingStatus,
  ClassLevel,
  MAX_STUDENTS_PER_CLASS,
} from '../bookings/schemas/booking.schema.js';
import {
  User,
  UserDocument,
  UserRole,
} from '../auth/schemas/user.schema.js';
import { hashPassword } from '../auth/password.util.js';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    private readonly configService: ConfigService,
    @InjectModel(Court.name) private readonly courtModel: Model<CourtDocument>,
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.seedCourts();
    await this.normalizeCourtNames();
    await this.seedDefaultAdmin();
    await this.migrateLegacyBookings();
    await this.seedInitialStudentsAndClasses();
  }

  private async seedCourts(): Promise<void> {
    const existingCourts = await this.courtModel.countDocuments().exec();
    if (existingCourts >= 2) {
      return;
    }

    const defaultCourts = [
      {
        number: 1,
        name: 'Quadra 1',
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
        name: 'Quadra 2',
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

    this.logger.log('Quadra 1 e Quadra 2 garantidas no MongoDB.');
  }

  private async normalizeCourtNames(): Promise<void> {
    await Promise.all([
      this.courtModel
        .updateOne(
          { number: 1, name: { $ne: 'Quadra 1' } },
          { $set: { name: 'Quadra 1' } },
        )
        .exec(),
      this.courtModel
        .updateOne(
          { number: 2, name: { $ne: 'Quadra 2' } },
          { $set: { name: 'Quadra 2' } },
        )
        .exec(),
    ]);
  }

  private async seedDefaultAdmin(): Promise<void> {
    const existingAdmin = await this.userModel
      .findOne({ role: UserRole.ADMIN })
      .exec();

    if (existingAdmin) {
      return;
    }

    const adminEmail = (
      this.configService.get<string>('ADMIN_EMAIL') ||
      'admin@escolinhabernard.com.br'
    )
      .trim()
      .toLowerCase();
    const adminPassword =
      this.configService.get<string>('ADMIN_PASSWORD') || 'admin123';
    const adminName =
      this.configService.get<string>('ADMIN_NAME') || 'Administrador';

    const passwordHash = await hashPassword(adminPassword);
    await new this.userModel({
      name: adminName,
      email: adminEmail,
      passwordHash,
      role: UserRole.ADMIN,
      student: null,
      active: true,
    }).save();

    this.logger.log(`Conta de administrador inicial criada: ${adminEmail}`);
    if (!this.configService.get<string>('ADMIN_PASSWORD')) {
      this.logger.warn(
        'Usando senha padrão de admin (ADMIN_PASSWORD não configurada). Altere a senha pelo painel ou configure ADMIN_PASSWORD no Coolify.',
      );
    }
  }

  private async migrateLegacyBookings(): Promise<void> {
    await Promise.all([
      this.studentModel
        .updateMany(
          { level: { $nin: Object.values(StudentLevel) } },
          { $set: { level: StudentLevel.AVANCADO } },
        )
        .exec(),
      this.bookingModel
        .updateMany(
          { students: { $exists: false } },
          {
            $set: {
              students: [],
              maxStudents: MAX_STUDENTS_PER_CLASS,
              cancellationReason: '',
              classLevel: ClassLevel.INICIANTE,
            },
          },
        )
        .exec(),
      this.bookingModel
        .updateMany(
          { cancellationReason: { $exists: false } },
          { $set: { cancellationReason: '' } },
        )
        .exec(),
      this.bookingModel
        .updateMany(
          { classLevel: { $exists: false } },
          { $set: { classLevel: ClassLevel.INICIANTE } },
        )
        .exec(),
      this.bookingModel
        .updateMany(
          { waitlist: { $exists: false } },
          { $set: { waitlist: [] } },
        )
        .exec(),
      this.bookingModel
        .updateMany(
          { withdrawalHistory: { $exists: false } },
          { $set: { withdrawalHistory: [] } },
        )
        .exec(),
    ]);
  }

  private async seedInitialStudentsAndClasses(): Promise<void> {
    const studentCount = await this.studentModel.countDocuments().exec();
    let students: StudentDocument[] = [];

    if (studentCount === 0) {
      students = await this.studentModel.insertMany([
        {
          name: 'Lucas Andrade',
          phone: '(21) 99123-4567',
          email: 'lucas.andrade@email.com',
          level: StudentLevel.AVANCADO,
          notes: 'Treina saque viagem e bloqueio.',
          active: true,
        },
        {
          name: 'Rafael Mendes',
          phone: '(21) 99234-5678',
          email: 'rafael.mendes@email.com',
          level: StudentLevel.AVANCADO,
          notes: '',
          active: true,
        },
        {
          name: 'Camila Ferreira',
          phone: '(21) 98456-7890',
          email: 'camila.ferreira@email.com',
          level: StudentLevel.AVANCADO,
          notes: 'Etapas estaduais de vôlei de praia.',
          active: true,
        },
        {
          name: 'Juliana Rocha',
          phone: '(21) 98567-8901',
          email: 'juliana.rocha@email.com',
          level: StudentLevel.INTERMEDIARIO_PLUS,
          notes: '',
          active: true,
        },
        {
          name: 'Pedro Henrique',
          phone: '(21) 97654-3210',
          email: 'pedro.henrique@email.com',
          level: StudentLevel.INTERMEDIARIO,
          notes: '',
          active: true,
        },
        {
          name: 'Ana Clara Silva',
          phone: '(21) 97765-4321',
          email: 'ana.clara@email.com',
          level: StudentLevel.INTERMEDIARIO_PLUS,
          notes: 'Prefere horários no fim da tarde.',
          active: true,
        },
        {
          name: 'Thiago Lima',
          phone: '(21) 97876-5432',
          email: '',
          level: StudentLevel.INICIANTE_PLUS,
          notes: '',
          active: true,
        },
        {
          name: 'Beatriz Dias',
          phone: '(21) 97987-6543',
          email: '',
          level: StudentLevel.INICIANTE,
          notes: '',
          active: true,
        },
        {
          name: 'Fernanda Oliveira',
          phone: '(21) 96321-8765',
          email: 'fernanda.oliveira@email.com',
          level: StudentLevel.INICIANTE,
          notes: 'Fundamentos de manchete e toque.',
          active: true,
        },
        {
          name: 'Bruno Costa',
          phone: '(21) 96432-9876',
          email: '',
          level: StudentLevel.INICIANTE_PLUS,
          notes: '',
          active: true,
        },
        {
          name: 'Mariana Souza',
          phone: '(21) 95544-3322',
          email: 'mariana.souza@email.com',
          level: StudentLevel.INTERMEDIARIO,
          notes: '',
          active: true,
        },
        {
          name: 'Gabriel Nogueira',
          phone: '(21) 95655-4433',
          email: '',
          level: StudentLevel.INICIANTE,
          notes: '',
          active: true,
        },
      ]);

      this.logger.log(
        `${students.length} alunos iniciais populados no MongoDB.`,
      );
    }

    const bookingCount = await this.bookingModel.countDocuments().exec();
    if (bookingCount > 0) {
      return;
    }

    if (students.length === 0) {
      students = await this.studentModel.find({ active: true }).exec();
    }

    const courts = await this.courtModel.find().sort({ number: 1 }).exec();
    if (courts.length < 2 || students.length < 6) {
      return;
    }

    const today = this.formatDate(new Date());
    const tomorrowDate = new Date();
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrow = this.formatDate(tomorrowDate);

    await this.bookingModel.insertMany([
      {
        court: courts[0]._id,
        students: students.slice(7, 12).map((s) => s._id),
        maxStudents: MAX_STUDENTS_PER_CLASS,
        classLevel: ClassLevel.INICIANTE,
        date: today,
        startTime: '07:00',
        endTime: '08:00',
        coachName: 'Prof. Ricardo Souza',
        status: BookingStatus.CONFIRMED,
        cancellationReason: '',
        notes: 'Fundamentos de manchete, toque e deslocamento na areia.',
      },
      {
        court: courts[1]._id,
        students: students.slice(0, 6).map((s) => s._id),
        maxStudents: MAX_STUDENTS_PER_CLASS,
        classLevel: ClassLevel.AVANCADO,
        date: today,
        startTime: '08:00',
        endTime: '09:00',
        coachName: 'Prof. Carla Ribeiro',
        status: BookingStatus.CONFIRMED,
        cancellationReason: '',
        notes: 'Treino de saque viagem e transição defensiva.',
      },
      {
        court: courts[0]._id,
        students: students.slice(2, 8).map((s) => s._id),
        maxStudents: MAX_STUDENTS_PER_CLASS,
        classLevel: ClassLevel.INTERMEDIARIO,
        date: today,
        startTime: '10:00',
        endTime: '11:00',
        coachName: 'Prof. Carla Ribeiro',
        status: BookingStatus.CONFIRMED,
        cancellationReason: '',
        notes: 'Preparação tática e jogo condicionado.',
      },
      {
        court: courts[0]._id,
        students: students.slice(0, 8).map((s) => s._id),
        maxStudents: MAX_STUDENTS_PER_CLASS,
        classLevel: ClassLevel.INTERMEDIARIO_PLUS,
        date: today,
        startTime: '17:00',
        endTime: '18:00',
        coachName: 'Prof. Ricardo Souza',
        status: BookingStatus.CONFIRMED,
        cancellationReason: '',
        notes: 'Treino coletivo com rotação completa.',
      },
      {
        court: courts[1]._id,
        students: students.slice(4, 10).map((s) => s._id),
        maxStudents: MAX_STUDENTS_PER_CLASS,
        classLevel: ClassLevel.INICIANTE_PLUS,
        date: today,
        startTime: '18:00',
        endTime: '19:00',
        coachName: '',
        status: BookingStatus.PENDING,
        cancellationReason: '',
        notes: 'Aguardando confirmação dos alunos.',
      },
      {
        court: courts[0]._id,
        students: students.slice(0, 4).map((s) => s._id),
        maxStudents: MAX_STUDENTS_PER_CLASS,
        classLevel: ClassLevel.AVANCADO,
        date: tomorrow,
        startTime: '08:00',
        endTime: '09:00',
        coachName: 'Prof. Carla Ribeiro',
        status: BookingStatus.CONFIRMED,
        cancellationReason: '',
        notes: 'Treino físico na areia e bloqueio.',
      },
    ]);

    this.logger.log(
      'Dados iniciais de aulas de hora em hora populados no MongoDB.',
    );
  }

  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
