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
  StudentGender,
  StudentLevel,
} from '../students/schemas/student.schema.js';
import {
  Booking,
  BookingDocument,
  ClassLevel,
  ClassType,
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
    await this.ensureCourtDisplayOrder();
    await this.seedDefaultAdmin();
    await this.migrateLegacyBookings();
    await this.seedInitialStudentsAndClasses();
  }

  private async seedCourts(): Promise<void> {
    const defaultCourts = [
      {
        number: 1,
        displayOrder: 1,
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
        displayOrder: 2,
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
      {
        number: 3,
        displayOrder: 3,
        name: 'Quadra 01 - Faya',
        description:
          'Quadra oficial da Arena Barão de Mesquita (Faya) com areia fina padrão FIVB, rede oficial e iluminação LED.',
        surface: 'Areia Fina Oficial FIVB',
        hasLighting: true,
        isCovered: false,
        openTime: '06:00',
        closeTime: '22:00',
        status: CourtStatus.AVAILABLE,
        maintenanceNote: '',
      },
      {
        number: 4,
        displayOrder: 4,
        name: 'Quadra 02 - Faya',
        description:
          'Segunda quadra oficial da Arena Barão de Mesquita (Faya) com areia fina padrão FIVB, rede oficial e iluminação LED.',
        surface: 'Areia Fina Oficial FIVB',
        hasLighting: true,
        isCovered: false,
        openTime: '06:00',
        closeTime: '22:00',
        status: CourtStatus.AVAILABLE,
        maintenanceNote: '',
      },
    ];

    for (const court of defaultCourts) {
      await this.courtModel
        .updateOne(
          { number: court.number },
          { $setOnInsert: court },
          { upsert: true },
        )
        .exec();
    }

    this.logger.log(
      'Quadra 1, Quadra 2, Quadra 01 - Faya e Quadra 02 - Faya garantidas no MongoDB.',
    );
  }

  private async ensureCourtDisplayOrder(): Promise<void> {
    const courtsMissingOrder = await this.courtModel
      .find({
        $or: [
          { displayOrder: { $exists: false } },
          { displayOrder: null },
          { displayOrder: { $lte: 0 } },
        ],
      })
      .exec();

    if (courtsMissingOrder.length === 0) {
      return;
    }

    await Promise.all(
      courtsMissingOrder.map((court) =>
        this.courtModel
          .updateOne(
            { _id: court._id },
            { $set: { displayOrder: court.number } },
          )
          .exec(),
      ),
    );
  }

  private async seedDefaultAdmin(): Promise<void> {
    const existingAdmin = await this.userModel
      .findOne({ role: UserRole.ADMIN })
      .exec();

    if (existingAdmin) {
      return;
    }

    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    const configuredPassword = (
      this.configService.get<string>('ADMIN_PASSWORD') ?? ''
    ).trim();

    if (isProd && configuredPassword.length < 8) {
      throw new Error(
        'ADMIN_PASSWORD obrigatória em produção (mínimo 8 caracteres) para criar o administrador inicial.',
      );
    }

    const adminEmail = (
      this.configService.get<string>('ADMIN_EMAIL') ||
      'admin@escolinhabernard.com.br'
    )
      .trim()
      .toLowerCase();
    const adminPassword = configuredPassword || 'admin123';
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
    if (!configuredPassword) {
      this.logger.warn(
        'Usando senha padrão de admin em ambiente local (ADMIN_PASSWORD não configurada).',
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
          { classType: { $exists: false } },
          { $set: { classType: ClassType.AULA } },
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

    if (studentCount === 0) {
      await this.studentModel.insertMany([
        {
          name: 'Lucas Andrade',
          phone: '(21) 99123-4567',
          email: 'lucas.andrade@email.com',
          level: StudentLevel.AVANCADO,
          gender: StudentGender.MASCULINO,
          notes: 'Treina saque viagem e bloqueio.',
          active: true,
        },
        {
          name: 'Rafael Mendes',
          phone: '(21) 99234-5678',
          email: 'rafael.mendes@email.com',
          level: StudentLevel.AVANCADO,
          gender: StudentGender.MASCULINO,
          notes: '',
          active: true,
        },
        {
          name: 'Camila Ferreira',
          phone: '(21) 98456-7890',
          email: 'camila.ferreira@email.com',
          level: StudentLevel.AVANCADO,
          gender: StudentGender.FEMININO,
          notes: 'Etapas estaduais de vôlei de praia.',
          active: true,
        },
        {
          name: 'Juliana Rocha',
          phone: '(21) 98567-8901',
          email: 'juliana.rocha@email.com',
          level: StudentLevel.INTERMEDIARIO_PLUS,
          gender: StudentGender.FEMININO,
          notes: '',
          active: true,
        },
        {
          name: 'Pedro Henrique',
          phone: '(21) 97654-3210',
          email: 'pedro.henrique@email.com',
          level: StudentLevel.INTERMEDIARIO,
          gender: StudentGender.MASCULINO,
          notes: '',
          active: true,
        },
        {
          name: 'Ana Clara Silva',
          phone: '(21) 97765-4321',
          email: 'ana.clara@email.com',
          level: StudentLevel.INTERMEDIARIO_PLUS,
          gender: StudentGender.FEMININO,
          notes: 'Prefere horários no fim da tarde.',
          active: true,
        },
        {
          name: 'Thiago Lima',
          phone: '(21) 97876-5432',
          email: '',
          level: StudentLevel.INICIANTE_PLUS,
          gender: StudentGender.MASCULINO,
          notes: '',
          active: true,
        },
        {
          name: 'Beatriz Dias',
          phone: '(21) 97987-6543',
          email: '',
          level: StudentLevel.INICIANTE,
          gender: StudentGender.FEMININO,
          notes: '',
          active: true,
        },
        {
          name: 'Fernanda Oliveira',
          phone: '(21) 96321-8765',
          email: 'fernanda.oliveira@email.com',
          level: StudentLevel.INICIANTE,
          gender: StudentGender.FEMININO,
          notes: 'Fundamentos de manchete e toque.',
          active: true,
        },
        {
          name: 'Bruno Costa',
          phone: '(21) 96432-9876',
          email: '',
          level: StudentLevel.INICIANTE_PLUS,
          gender: StudentGender.MASCULINO,
          notes: '',
          active: true,
        },
        {
          name: 'Mariana Souza',
          phone: '(21) 95544-3322',
          email: 'mariana.souza@email.com',
          level: StudentLevel.INTERMEDIARIO,
          gender: StudentGender.FEMININO,
          notes: '',
          active: true,
        },
        {
          name: 'Gabriel Nogueira',
          phone: '(21) 95655-4433',
          email: '',
          level: StudentLevel.INICIANTE,
          gender: StudentGender.MASCULINO,
          notes: '',
          active: true,
        },
      ]);

      this.logger.log('12 alunos iniciais populados no MongoDB.');
    }
  }
}
