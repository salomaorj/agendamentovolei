import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import { isValidObjectId, Model, Types } from 'mongoose';
import { User, UserDocument, UserRole } from './schemas/user.schema.js';
import {
  resolveWhatsAppNotifications,
  Student,
  StudentDocument,
  StudentGender,
  StudentLevel,
} from '../students/schemas/student.schema.js';
import {
  StudentRegistrationLog,
  StudentRegistrationLogDocument,
  StudentRegistrationSource,
} from '../students/schemas/student-registration-log.schema.js';
import {
  Booking,
  BookingDocument,
} from '../bookings/schemas/booking.schema.js';
import {
  CourtRental,
  CourtRentalDocument,
  RentalStatus,
} from '../rentals/schemas/rental.schema.js';
import {
  TournamentCategory,
  TournamentCategoryDocument,
  TournamentPlayerSource,
} from '../tournaments/schemas/tournament-category.schema.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { AdminResetPasswordDto } from './dto/admin-reset-password.dto.js';
import { AdminUpdateEmailDto } from './dto/admin-update-email.dto.js';
import { AdminUpdateRoleDto } from './dto/admin-update-role.dto.js';
import { AdminPurgeUserDto } from './dto/admin-purge-user.dto.js';
import { CreateCoachDto } from './dto/create-coach.dto.js';
import { CreateCoordinatorDto } from './dto/create-coordinator.dto.js';
import { GoogleRegisterDto } from './dto/google-register.dto.js';
import { UpdateWhatsAppNotificationsDto } from './dto/update-whatsapp-notifications.dto.js';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto.js';
import { hashPassword, verifyPassword } from './password.util.js';
import type { AuthJwtPayload } from './auth.types.js';

interface GoogleRegistrationTokenPayload {
  purpose: 'google-registration';
  googleId: string;
  email: string;
  name: string;
}

@Injectable()
export class AuthService {
  private readonly googleOAuthClient = new OAuth2Client();

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
    @InjectModel(StudentRegistrationLog.name)
    private readonly registrationLogModel: Model<StudentRegistrationLogDocument>,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(CourtRental.name)
    private readonly rentalModel: Model<CourtRentalDocument>,
    @InjectModel(TournamentCategory.name)
    private readonly tournamentCategoryModel: Model<TournamentCategoryDocument>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  getGoogleConfig() {
    const clientId = (
      this.configService.get<string>('GOOGLE_CLIENT_ID') ?? ''
    ).trim();
    return {
      enabled: clientId.length > 0,
      clientId,
    };
  }

  async loginWithGoogle(idToken: string) {
    const { enabled, clientId } = this.getGoogleConfig();
    if (!enabled) {
      throw new ServiceUnavailableException(
        'Login com Google não está configurado neste ambiente.',
      );
    }

    const googleProfile = await this.verifyGoogleIdToken(idToken, clientId);

    const user = await this.userModel
      .findOne({
        $or: [
          { googleId: googleProfile.googleId },
          { email: googleProfile.email },
        ],
      })
      .exec();

    if (user) {
      if (!user.active) {
        throw new UnauthorizedException(
          'Sua conta está desativada. Entre em contato com a escolinha.',
        );
      }

      if (!user.googleId) {
        user.googleId = googleProfile.googleId;
        await user.save();
      }

      let student: StudentDocument | null = null;
      if (user.role === UserRole.STUDENT && user.student) {
        student = await this.studentModel.findById(user.student).exec();
        if (student && !student.active) {
          throw new UnauthorizedException(
            'Sua matrícula de aluno está inativa. Procure a administração.',
          );
        }
      }

      const authResponse = await this.buildAuthResponse(user, student);
      return {
        status: 'authenticated' as const,
        ...authResponse,
      };
    }

    // New user via Google — require mandatory phone & level before creating Student + User
    const existingStudent = await this.studentModel
      .findOne({
        email: new RegExp(`^${this.escapeRegex(googleProfile.email)}$`, 'i'),
      })
      .exec();

    const registrationPayload: GoogleRegistrationTokenPayload = {
      purpose: 'google-registration',
      googleId: googleProfile.googleId,
      email: googleProfile.email,
      name: googleProfile.name,
    };

    const registrationToken = await this.jwtService.signAsync(
      registrationPayload,
      { expiresIn: '15m' },
    );

    return {
      status: 'needs_registration' as const,
      registrationToken,
      profile: {
        name: existingStudent?.name || googleProfile.name,
        email: googleProfile.email,
        phone: existingStudent?.phone ?? '',
        level: existingStudent?.level ?? StudentLevel.INICIANTE,
        gender: existingStudent?.gender ?? null,
      },
    };
  }

  async completeGoogleRegistration(dto: GoogleRegisterDto) {
    let payload: GoogleRegistrationTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<GoogleRegistrationTokenPayload>(
        dto.registrationToken,
      );
    } catch {
      throw new UnauthorizedException(
        'Sessão de cadastro com Google expirada. Clique em "Continuar com o Google" novamente.',
      );
    }

    if (
      payload?.purpose !== 'google-registration' ||
      !payload.googleId ||
      !payload.email
    ) {
      throw new UnauthorizedException(
        'Token de cadastro com Google inválido.',
      );
    }

    const email = payload.email.trim().toLowerCase();
    const name = dto.name.trim();
    const phone = dto.phone.trim();

    if (!name) {
      throw new BadRequestException('Informe seu nome completo.');
    }
    if (!phone) {
      throw new BadRequestException('Informe seu telefone / WhatsApp.');
    }

    const existingUser = await this.userModel
      .findOne({ $or: [{ googleId: payload.googleId }, { email }] })
      .exec();

    if (existingUser) {
      throw new ConflictException(
        'Já existe uma conta cadastrada com este e-mail. Tente entrar novamente com o Google.',
      );
    }

    // Reuse an existing student profile if admin already pre-registered this email
    let student = await this.studentModel
      .findOne({ email: new RegExp(`^${this.escapeRegex(email)}$`, 'i') })
      .exec();

    if (student) {
      student.name = name;
      student.phone = phone;
      student.email = email;
      student.level = dto.level;
      student.gender = dto.gender;
      student.active = true;
      await student.save();
    } else {
      student = await new this.studentModel({
        name,
        phone,
        email,
        level: dto.level,
        gender: dto.gender,
        notes: '',
        active: true,
      }).save();
    }

    const user = await new this.userModel({
      name,
      email,
      passwordHash: null,
      hasPassword: false,
      googleId: payload.googleId,
      role: UserRole.STUDENT,
      student: student._id,
      active: true,
    }).save();

    await this.recordRegistrationLog(
      user,
      student,
      StudentRegistrationSource.SITE_GOOGLE,
    );

    return this.buildAuthResponse(user, student);
  }

  async registerStudent(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const name = dto.name.trim();
    const phone = dto.phone.trim();

    const existingUser = await this.userModel.findOne({ email }).exec();
    if (existingUser) {
      throw new ConflictException(
        'Já existe uma conta cadastrada com este e-mail.',
      );
    }

    // Reuse an existing student profile if admin already pre-registered this email
    let student = await this.studentModel
      .findOne({ email: new RegExp(`^${this.escapeRegex(email)}$`, 'i') })
      .exec();

    if (student) {
      student.name = name;
      student.phone = phone;
      student.email = email;
      if (dto.level) student.level = dto.level;
      student.gender = dto.gender;
      student.active = true;
      await student.save();
    } else {
      student = await new this.studentModel({
        name,
        phone,
        email,
        level: dto.level ?? StudentLevel.INICIANTE,
        gender: dto.gender,
        notes: '',
        active: true,
      }).save();
    }

    const passwordHash = await hashPassword(dto.password);
    const user = await new this.userModel({
      name,
      email,
      passwordHash,
      hasPassword: true,
      role: UserRole.STUDENT,
      student: student._id,
      active: true,
    }).save();

    await this.recordRegistrationLog(
      user,
      student,
      StudentRegistrationSource.SITE_EMAIL,
    );

    return this.buildAuthResponse(user, student);
  }

  private async recordRegistrationLog(
    user: UserDocument,
    student: StudentDocument,
    source: StudentRegistrationSource,
  ): Promise<void> {
    try {
      await this.registrationLogModel.create({
        studentId: student._id,
        userId: user._id,
        studentName: student.name,
        email: (student.email || user.email).trim().toLowerCase(),
        phone: student.phone,
        level: student.level,
        gender: student.gender ?? null,
        source,
        registeredAt: new Date(),
      });
    } catch {
      // Não interrompe o cadastro caso o registro de auditoria falhe
    }
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.userModel
      .findOne({ email })
      .select('+passwordHash')
      .exec();

    if (!user) {
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    if (!user.passwordHash) {
      throw new UnauthorizedException(
        'Esta conta foi criada com o Google. Clique em "Continuar com o Google" para entrar.',
      );
    }

    const valid = await verifyPassword(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    if (!user.active) {
      throw new UnauthorizedException(
        'Sua conta está desativada. Entre em contato com a escolinha.',
      );
    }

    let student: StudentDocument | null = null;
    if (user.role === UserRole.STUDENT && user.student) {
      student = await this.studentModel.findById(user.student).exec();
      if (student && !student.active) {
        throw new UnauthorizedException(
          'Sua matrícula de aluno está inativa. Procure a administração.',
        );
      }
    }

    return this.buildAuthResponse(user, student);
  }

  async getProfile(userId: string) {
    const user = await this.userModel.findById(userId).exec();
    if (!user || !user.active) {
      throw new UnauthorizedException('Usuário não encontrado ou inativo.');
    }

    let student: StudentDocument | null = null;
    if (user.role === UserRole.STUDENT && user.student) {
      student = await this.studentModel.findById(user.student).exec();
    }

    return this.serializeUser(user, student);
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.userModel
      .findById(userId)
      .select('+passwordHash')
      .exec();

    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado.');
    }

    if (!user.passwordHash) {
      throw new BadRequestException(
        'Sua conta utiliza login com Google e não possui senha local cadastrada.',
      );
    }

    const valid = await verifyPassword(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new BadRequestException('A senha atual está incorreta.');
    }

    user.passwordHash = await hashPassword(dto.newPassword);
    user.hasPassword = true;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();

    return { updated: true };
  }

  async updateMyWhatsAppNotifications(
    userId: string,
    dto: UpdateWhatsAppNotificationsDto,
  ) {
    const user = await this.userModel.findById(userId).exec();
    if (!user || !user.active) {
      throw new UnauthorizedException('Usuário não encontrado ou inativo.');
    }
    if (user.role !== UserRole.STUDENT || !user.student) {
      throw new BadRequestException(
        'Apenas contas de aluno podem configurar preferências de notificação de aulas.',
      );
    }

    const student = await this.studentModel.findById(user.student).exec();
    if (!student || !student.active) {
      throw new NotFoundException('Perfil de aluno não encontrado ou inativo.');
    }

    const current = resolveWhatsAppNotifications(student.whatsappNotifications);
    const next = {
      waitlistPromoted: dto.waitlistPromoted ?? current.waitlistPromoted,
      coachChanged: dto.coachChanged ?? current.coachChanged,
      classCancelled: dto.classCancelled ?? current.classCancelled,
      checkinOpened: dto.checkinOpened ?? current.checkinOpened,
      enrollmentChanged: dto.enrollmentChanged ?? current.enrollmentChanged,
    };

    student.whatsappNotifications = next;
    await student.save();

    return {
      updated: true,
      whatsappNotifications: next,
    };
  }

  async updateMyProfile(userId: string, dto: UpdateMyProfileDto): Promise<{
    updated: boolean;
    gender: StudentGender;
  }> {
    const user = await this.userModel.findById(userId).exec();
    if (!user || !user.active) {
      throw new UnauthorizedException('Usuário não encontrado ou inativo.');
    }
    if (user.role !== UserRole.STUDENT || !user.student) {
      throw new BadRequestException(
        'Apenas contas de aluno podem atualizar dados do perfil de aluno.',
      );
    }

    const student = await this.studentModel.findById(user.student).exec();
    if (!student || !student.active) {
      throw new NotFoundException('Perfil de aluno não encontrado ou inativo.');
    }

    student.gender = dto.gender;
    await student.save();

    return {
      updated: true,
      gender: student.gender,
    };
  }

  async adminPromoteToAdmin(userId: string, actingUserId: string) {
    if (!isValidObjectId(userId)) {
      throw new BadRequestException('ID de usuário inválido.');
    }
    if (userId === actingUserId) {
      throw new BadRequestException('Você já é administrador.');
    }
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }
    if (user.role === UserRole.ADMIN) {
      throw new BadRequestException('Este usuário já é administrador.');
    }
    if (!user.active) {
      throw new BadRequestException(
        'Ative a conta do usuário antes de torná-lo administrador.',
      );
    }

    user.role = UserRole.ADMIN;
    user.student = null;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();

    return { userId: user._id.toString(), role: user.role };
  }

  async adminUpdateUserRole(
    userId: string,
    dto: AdminUpdateRoleDto,
    actingUserId: string,
  ) {
    if (!isValidObjectId(userId)) {
      throw new BadRequestException('ID de usuário inválido.');
    }
    if (userId === actingUserId) {
      throw new BadRequestException(
        'Você não pode alterar o seu próprio tipo de perfil.',
      );
    }

    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }
    if (user.role === dto.role) {
      throw new BadRequestException(
        'Este usuário já possui o perfil selecionado.',
      );
    }
    if (!user.active && dto.role === UserRole.ADMIN) {
      throw new BadRequestException(
        'Ative a conta do usuário antes de torná-lo administrador.',
      );
    }

    if (user.role === UserRole.ADMIN && dto.role !== UserRole.ADMIN) {
      const otherActiveAdmins = await this.userModel
        .countDocuments({
          role: UserRole.ADMIN,
          active: true,
          _id: { $ne: user._id },
        })
        .exec();
      if (otherActiveAdmins === 0) {
        throw new BadRequestException(
          'Não é possível alterar o perfil do único administrador ativo do sistema.',
        );
      }
    }

    const previousRole = user.role;

    if (dto.role === UserRole.STUDENT) {
      let existingStudent: StudentDocument | null = null;
      if (user.student) {
        existingStudent = await this.studentModel.findById(user.student).exec();
      }
      if (!existingStudent && user.email) {
        existingStudent = await this.studentModel
          .findOne({ email: new RegExp(`^${this.escapeRegex(user.email)}$`, 'i') })
          .exec();
      }

      if (existingStudent) {
        let changed = false;
        const nextPhone = dto.phone?.trim();
        if (!existingStudent.phone?.trim() && nextPhone) {
          existingStudent.phone = nextPhone;
          changed = true;
        }
        if (!existingStudent.gender && dto.gender) {
          existingStudent.gender = dto.gender;
          changed = true;
        }
        if (dto.level) {
          existingStudent.level = dto.level;
          changed = true;
        }
        if (!existingStudent.active && user.active) {
          existingStudent.active = true;
          changed = true;
        }
        if (changed) {
          await existingStudent.save();
        }
        user.student = existingStudent._id;
      } else {
        const phone = dto.phone?.trim() ?? '';
        if (!phone) {
          throw new BadRequestException(
            'Informe o celular/WhatsApp para converter este usuário em aluno.',
          );
        }
        if (!dto.gender) {
          throw new BadRequestException(
            'Informe o sexo para converter este usuário em aluno.',
          );
        }
        const createdStudent = await new this.studentModel({
          name: user.name,
          phone,
          email: user.email,
          level: dto.level ?? StudentLevel.INICIANTE,
          gender: dto.gender,
          notes: '',
          active: user.active,
        }).save();
        user.student = createdStudent._id;
      }
    } else {
      user.student = null;
    }

    user.role = dto.role;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();

    return {
      userId: user._id.toString(),
      role: user.role,
      previousRole,
      studentId: user.student ? user.student.toString() : null,
    };
  }

  async adminGetUserProfile(userId: string) {
    if (!isValidObjectId(userId)) {
      throw new BadRequestException('ID de usuário inválido.');
    }

    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    let existingStudent: StudentDocument | null = null;
    if (user.student) {
      existingStudent = await this.studentModel.findById(user.student).exec();
    } else if (user.email) {
      existingStudent = await this.studentModel
        .findOne({ email: new RegExp(`^${this.escapeRegex(user.email)}$`, 'i') })
        .exec();
    }

    const student =
      user.role === UserRole.STUDENT ? existingStudent : null;

    return {
      userId: user._id.toString(),
      studentId: student
        ? student._id.toString()
        : (user.student?.toString() ?? null),
      name: student?.name ?? user.name,
      email: user.email,
      role: user.role,
      active: user.active,
      hasAccount: true,
      hasPassword: user.hasPassword !== false,
      googleLinked: Boolean(user.googleId),
      hasStudentRecord: Boolean(existingStudent),
      student: student
        ? {
            _id: student._id.toString(),
            name: student.name,
            phone: student.phone,
            email: student.email,
            level: student.level,
            gender: student.gender ?? null,
            notes: student.notes ?? '',
            active: student.active,
          }
        : null,
    };
  }

  async adminResetUserPassword(userId: string, dto: AdminResetPasswordDto) {
    if (!isValidObjectId(userId)) {
      throw new BadRequestException('ID de usuário inválido.');
    }
    this.assertPasswordConfirmation(dto);

    const user = await this.userModel
      .findById(userId)
      .select('+passwordHash')
      .exec();

    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }
    if (user.role === UserRole.ADMIN) {
      throw new BadRequestException(
        'Não é permitido alterar senha de administradores por esta rota.',
      );
    }

    user.passwordHash = await hashPassword(dto.newPassword);
    user.hasPassword = true;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();

    return { updated: true, accountCreated: false };
  }

  async adminGetStudentProfile(studentId: string) {
    if (!isValidObjectId(studentId)) {
      throw new BadRequestException('ID do aluno inválido.');
    }

    const student = await this.studentModel.findById(studentId).exec();
    if (!student) {
      throw new NotFoundException('Aluno não encontrado.');
    }

    const normalizedEmail = (student.email ?? '').trim().toLowerCase();
    let user = await this.userModel.findOne({ student: student._id }).exec();
    if (!user && normalizedEmail) {
      user = await this.userModel.findOne({ email: normalizedEmail }).exec();
    }

    return {
      userId: user ? user._id.toString() : null,
      studentId: student._id.toString(),
      name: student.name,
      email: user?.email ?? normalizedEmail,
      role: user?.role ?? UserRole.STUDENT,
      active: student.active,
      hasAccount: Boolean(user),
      hasPassword: user ? user.hasPassword !== false : false,
      googleLinked: Boolean(user?.googleId),
      hasStudentRecord: true,
      student: {
        _id: student._id.toString(),
        name: student.name,
        phone: student.phone,
        email: student.email,
        level: student.level,
        gender: student.gender ?? null,
        notes: student.notes ?? '',
        active: student.active,
      },
    };
  }

  async adminResetStudentPassword(
    studentId: string,
    dto: AdminResetPasswordDto,
  ) {
    if (!isValidObjectId(studentId)) {
      throw new BadRequestException('ID do aluno inválido.');
    }
    this.assertPasswordConfirmation(dto);

    const student = await this.studentModel.findById(studentId).exec();
    if (!student) {
      throw new NotFoundException('Aluno não encontrado.');
    }

    const normalizedEmail = (student.email ?? '').trim().toLowerCase();
    let user = await this.userModel
      .findOne({ student: student._id })
      .select('+passwordHash')
      .exec();

    if (!user && normalizedEmail) {
      const userByEmail = await this.userModel
        .findOne({ email: normalizedEmail })
        .select('+passwordHash')
        .exec();

      if (userByEmail) {
        if (userByEmail.role !== UserRole.STUDENT) {
          throw new ConflictException(
            'O e-mail deste aluno já está vinculado a uma conta de administrador, professor ou recepção.',
          );
        }
        user = userByEmail;
      }
    }

    if (user) {
      if (!user.student) {
        user.student = student._id;
      }
      user.passwordHash = await hashPassword(dto.newPassword);
      user.hasPassword = true;
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      await user.save();
      return { updated: true, accountCreated: false };
    }

    if (!normalizedEmail) {
      throw new BadRequestException(
        'Este aluno não possui e-mail cadastrado. Cadastre um e-mail no perfil do aluno antes de definir uma senha de acesso.',
      );
    }

    const passwordHash = await hashPassword(dto.newPassword);
    await new this.userModel({
      name: student.name,
      email: normalizedEmail,
      passwordHash,
      hasPassword: true,
      role: UserRole.STUDENT,
      student: student._id,
      active: student.active,
    }).save();

    return { updated: true, accountCreated: true };
  }

  async adminUpdateUserEmail(userId: string, dto: AdminUpdateEmailDto) {
    if (!isValidObjectId(userId)) {
      throw new BadRequestException('ID de usuário inválido.');
    }
    const nextEmail = this.normalizeAdminEmail(dto.email);

    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }
    if (user.role === UserRole.ADMIN) {
      throw new BadRequestException(
        'Não é permitido alterar o e-mail de administradores por esta rota.',
      );
    }
    if (user.googleId) {
      throw new BadRequestException(
        'Não é possível alterar o e-mail de contas vinculadas ao Google.',
      );
    }

    if (nextEmail !== user.email) {
      const existing = await this.userModel
        .findOne({ email: nextEmail, _id: { $ne: user._id } })
        .exec();
      if (existing) {
        throw new ConflictException(
          'Já existe uma conta cadastrada com este e-mail.',
        );
      }
    }

    user.email = nextEmail;
    const ops: Promise<unknown>[] = [user.save()];
    if (user.role === UserRole.STUDENT && user.student) {
      ops.push(
        this.studentModel
          .updateOne({ _id: user.student }, { $set: { email: nextEmail } })
          .exec(),
      );
    }
    await Promise.all(ops);

    return { updated: true, email: nextEmail };
  }

  async adminUpdateStudentEmail(studentId: string, dto: AdminUpdateEmailDto) {
    if (!isValidObjectId(studentId)) {
      throw new BadRequestException('ID do aluno inválido.');
    }
    const nextEmail = this.normalizeAdminEmail(dto.email);

    const student = await this.studentModel.findById(studentId).exec();
    if (!student) {
      throw new NotFoundException('Aluno não encontrado.');
    }

    const previousEmail = (student.email ?? '').trim().toLowerCase();
    let user = await this.userModel.findOne({ student: student._id }).exec();
    if (!user && previousEmail) {
      const userByPrevEmail = await this.userModel
        .findOne({ email: previousEmail })
        .exec();
      if (userByPrevEmail && userByPrevEmail.role === UserRole.STUDENT) {
        user = userByPrevEmail;
      }
    }

    if (user?.googleId) {
      throw new BadRequestException(
        'Não é possível alterar o e-mail de contas vinculadas ao Google.',
      );
    }

    const existingUser = await this.userModel
      .findOne(
        user
          ? { email: nextEmail, _id: { $ne: user._id } }
          : { email: nextEmail },
      )
      .exec();
    if (existingUser) {
      throw new ConflictException(
        'Já existe uma conta cadastrada com este e-mail.',
      );
    }

    student.email = nextEmail;
    if (user) {
      if (!user.student) {
        user.student = student._id;
      }
      user.email = nextEmail;
      await Promise.all([student.save(), user.save()]);
    } else {
      await student.save();
    }

    return { updated: true, email: nextEmail };
  }

  private normalizeAdminEmail(email: string): string {
    const normalized = (email ?? '').trim().toLowerCase();
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      throw new BadRequestException('Informe um endereço de e-mail válido.');
    }
    return normalized;
  }

  private assertPasswordConfirmation(dto: AdminResetPasswordDto) {
    if (!dto.newPassword || dto.newPassword.length < 8) {
      throw new BadRequestException(
        'A nova senha deve ter ao menos 8 caracteres.',
      );
    }
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException(
        'A confirmação da nova senha não confere.',
      );
    }
  }

  async listAdmins() {
    const admins = await this.userModel
      .find({ role: UserRole.ADMIN })
      .sort({ name: 1 })
      .exec();

    return admins.map((admin) => ({
      id: admin._id.toString(),
      name: admin.name,
      email: admin.email,
      role: admin.role,
      active: admin.active,
    }));
  }

  async listCoaches() {
    const coaches = await this.userModel
      .find({ role: UserRole.COACH })
      .sort({ name: 1 })
      .exec();

    return coaches.map((coach) => ({
      id: coach._id.toString(),
      name: coach.name,
      email: coach.email,
      role: coach.role,
      active: coach.active,
    }));
  }

  async createCoach(dto: CreateCoachDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.userModel.findOne({ email }).exec();
    if (existing) {
      throw new ConflictException(
        'Já existe uma conta cadastrada com este e-mail.',
      );
    }

    const passwordHash = await hashPassword(dto.password);
    const created = await new this.userModel({
      name: dto.name.trim(),
      email,
      passwordHash,
      role: UserRole.COACH,
      student: null,
      active: true,
    }).save();

    return {
      id: created._id.toString(),
      name: created.name,
      email: created.email,
      role: created.role,
      active: created.active,
    };
  }

  async removeCoach(id: string) {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID do professor inválido.');
    }
    const coach = await this.userModel
      .findOne({ _id: id, role: UserRole.COACH })
      .exec();
    if (!coach) {
      throw new NotFoundException('Conta de professor não encontrada.');
    }
    const studentIds = await this.findRelatedStudentIds([coach], coach.email);
    await this.purgeReferencesAndStudents(studentIds, [coach._id]);
    await this.userModel.deleteOne({ _id: coach._id }).exec();
    return { deleted: true, id };
  }

  async listCoordinators() {
    const coordinators = await this.userModel
      .find({ role: UserRole.COORDINATOR })
      .sort({ name: 1 })
      .exec();

    return coordinators.map((coordinator) => ({
      id: coordinator._id.toString(),
      name: coordinator.name,
      email: coordinator.email,
      role: coordinator.role,
      active: coordinator.active,
    }));
  }

  async createCoordinator(dto: CreateCoordinatorDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.userModel.findOne({ email }).exec();
    if (existing) {
      throw new ConflictException(
        'Já existe uma conta cadastrada com este e-mail.',
      );
    }

    const passwordHash = await hashPassword(dto.password);
    const created = await new this.userModel({
      name: dto.name.trim(),
      email,
      passwordHash,
      role: UserRole.COORDINATOR,
      student: null,
      active: true,
    }).save();

    return {
      id: created._id.toString(),
      name: created.name,
      email: created.email,
      role: created.role,
      active: created.active,
    };
  }

  async removeCoordinator(id: string) {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID da conta de recepção inválido.');
    }
    const coordinator = await this.userModel
      .findOne({ _id: id, role: UserRole.COORDINATOR })
      .exec();
    if (!coordinator) {
      throw new NotFoundException('Conta de recepção não encontrada.');
    }
    const studentIds = await this.findRelatedStudentIds(
      [coordinator],
      coordinator.email,
    );
    await this.purgeReferencesAndStudents(studentIds, [coordinator._id]);
    await this.userModel.deleteOne({ _id: coordinator._id }).exec();
    return { deleted: true, id };
  }

  async adminPurgeUserByEmail(dto: AdminPurgeUserDto, actingAdminId: string) {
    const email = dto.email.trim().toLowerCase();
    const users = await this.userModel.find({ email }).exec();
    const matchedUserIds = users.map((u) => u._id);

    if (users.some((u) => u._id.toString() === actingAdminId)) {
      throw new BadRequestException(
        'Você não pode excluir sua própria conta de administrador.',
      );
    }

    if (users.some((u) => u.role === UserRole.ADMIN && u.active)) {
      const otherActiveAdmins = await this.userModel
        .countDocuments({
          role: UserRole.ADMIN,
          active: true,
          _id: { $nin: matchedUserIds },
        })
        .exec();

      if (otherActiveAdmins === 0) {
        throw new BadRequestException(
          'Não é possível remover o único administrador ativo do sistema.',
        );
      }
    }

    const studentIds = await this.findRelatedStudentIds(users, email);
    const cleanup = await this.purgeReferencesAndStudents(
      studentIds,
      matchedUserIds,
    );

    let deletedUsers = 0;
    if (matchedUserIds.length > 0) {
      const deleteUsersRes = await this.userModel
        .deleteMany({ _id: { $in: matchedUserIds } })
        .exec();
      deletedUsers += deleteUsersRes.deletedCount ?? 0;
    }

    if (studentIds.length > 0) {
      const deleteOrphanStudentUsersRes = await this.userModel
        .deleteMany({
          role: UserRole.STUDENT,
          student: { $in: studentIds },
        })
        .exec();
      deletedUsers += deleteOrphanStudentUsersRes.deletedCount ?? 0;

      await this.userModel
        .updateMany(
          { student: { $in: studentIds }, role: { $ne: UserRole.STUDENT } },
          { $set: { student: null } },
        )
        .exec();
    }

    return {
      deleted: deletedUsers > 0 || cleanup.deletedStudents > 0,
      email,
      deletedUsers,
      ...cleanup,
    };
  }

  private async findRelatedStudentIds(
    users: Array<{ student?: Types.ObjectId | null }>,
    email?: string,
  ): Promise<Types.ObjectId[]> {
    const orFilters: Record<string, unknown>[] = [];
    const linkedIds = users
      .map((u) => u.student)
      .filter((id): id is Types.ObjectId => Boolean(id));

    if (linkedIds.length > 0) {
      orFilters.push({ _id: { $in: linkedIds } });
    }

    const normalizedEmail = email?.trim().toLowerCase() ?? '';
    if (normalizedEmail) {
      orFilters.push({
        email: new RegExp(`^${this.escapeRegex(normalizedEmail)}$`, 'i'),
      });
    }

    if (orFilters.length === 0) return [];

    const students = await this.studentModel
      .find({ $or: orFilters })
      .select('_id')
      .exec();

    const uniqueMap = new Map<string, Types.ObjectId>();
    for (const id of linkedIds) {
      uniqueMap.set(id.toString(), id);
    }
    for (const student of students) {
      uniqueMap.set(student._id.toString(), student._id);
    }
    return Array.from(uniqueMap.values());
  }

  private async purgeReferencesAndStudents(
    studentIds: Types.ObjectId[],
    userIds: Types.ObjectId[],
  ): Promise<{
    deletedStudents: number;
    cleanedBookings: number;
    cleanedRentals: number;
    cleanedTournamentCategories: number;
  }> {
    let deletedStudents = 0;
    let cleanedBookings = 0;
    let cleanedRentals = 0;
    let cleanedTournamentCategories = 0;

    if (studentIds.length > 0) {
      const studentIdStrings = studentIds.map((id) => id.toString());

      const [
        bookingsRes,
        reservedRentalsRes,
        otherRentalsRes,
        tournamentStudentsRes,
        deleteStudentsRes,
      ] = await Promise.all([
        this.bookingModel
          .updateMany(
            {
              $or: [
                { students: { $in: studentIds } },
                { externalCheckinStudents: { $in: studentIds } },
                { preEnrolledStudents: { $in: studentIds } },
                { 'waitlist.student': { $in: studentIds } },
                { 'withdrawalHistory.student': { $in: studentIds } },
              ],
            },
            {
              $pull: {
                students: { $in: studentIds },
                externalCheckinStudents: { $in: studentIds },
                preEnrolledStudents: { $in: studentIds },
                waitlist: { student: { $in: studentIds } },
                withdrawalHistory: { student: { $in: studentIds } },
              },
            },
          )
          .exec(),
        this.rentalModel
          .updateMany(
            {
              reservedByStudent: { $in: studentIds },
              status: RentalStatus.RESERVED,
            },
            {
              $set: {
                status: RentalStatus.AVAILABLE,
                reservedByStudent: null,
                reservedAt: null,
              },
            },
          )
          .exec(),
        this.rentalModel
          .updateMany(
            {
              reservedByStudent: { $in: studentIds },
              status: { $ne: RentalStatus.RESERVED },
            },
            {
              $set: {
                reservedByStudent: null,
                reservedAt: null,
              },
            },
          )
          .exec(),
        this.tournamentCategoryModel
          .updateMany(
            {
              'entries.players': {
                $elemMatch: {
                  source: TournamentPlayerSource.STUDENT,
                  refId: { $in: studentIdStrings },
                },
              },
            },
            {
              $pull: {
                entries: {
                  players: {
                    $elemMatch: {
                      source: TournamentPlayerSource.STUDENT,
                      refId: { $in: studentIdStrings },
                    },
                  },
                },
              },
            },
          )
          .exec(),
        this.studentModel.deleteMany({ _id: { $in: studentIds } }).exec(),
      ]);

      cleanedBookings += bookingsRes.modifiedCount ?? 0;
      cleanedRentals +=
        (reservedRentalsRes.modifiedCount ?? 0) +
        (otherRentalsRes.modifiedCount ?? 0);
      cleanedTournamentCategories += tournamentStudentsRes.modifiedCount ?? 0;
      deletedStudents += deleteStudentsRes.deletedCount ?? 0;
    }

    if (userIds.length > 0) {
      const userIdStrings = userIds.map((id) => id.toString());
      const tournamentUsersRes = await this.tournamentCategoryModel
        .updateMany(
          { 'entries.registeredByUserId': { $in: userIdStrings } },
          { $set: { 'entries.$[entry].registeredByUserId': null } },
          {
            arrayFilters: [
              { 'entry.registeredByUserId': { $in: userIdStrings } },
            ],
          },
        )
        .exec();
      cleanedTournamentCategories += tournamentUsersRes.modifiedCount ?? 0;
    }

    return {
      deletedStudents,
      cleanedBookings,
      cleanedRentals,
      cleanedTournamentCategories,
    };
  }

  private async buildAuthResponse(
    user: UserDocument,
    student: StudentDocument | null,
  ) {
    const studentId = student
      ? student._id.toString()
      : (user.student?.toString() ?? null);

    const payload: AuthJwtPayload = {
      sub: user._id.toString(),
      email: user.email,
      name: student?.name ?? user.name,
      role: user.role,
      studentId,
      tokenVersion: user.tokenVersion ?? 0,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      user: this.serializeUser(user, student),
    };
  }

  private serializeUser(user: UserDocument, student: StudentDocument | null) {
    const studentId = student
      ? student._id.toString()
      : (user.student?.toString() ?? null);

    return {
      id: user._id.toString(),
      name: student?.name ?? user.name,
      email: user.email,
      role: user.role,
      hasPassword: user.hasPassword !== false,
      studentId,
      student: student
        ? {
            _id: student._id.toString(),
            name: student.name,
            phone: student.phone,
            email: student.email,
            level: student.level,
            gender: student.gender ?? null,
            active: student.active,
            whatsappNotifications: resolveWhatsAppNotifications(
              student.whatsappNotifications,
            ),
          }
        : null,
    };
  }

  protected async verifyGoogleIdToken(
    idToken: string,
    clientId: string,
  ): Promise<{ googleId: string; email: string; name: string }> {
    let payload:
      | {
          sub?: string;
          email?: string;
          email_verified?: boolean;
          name?: string;
        }
      | undefined;

    try {
      const ticket = await this.googleOAuthClient.verifyIdToken({
        idToken,
        audience: clientId,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException(
        'Não foi possível validar sua conta Google. Tente novamente.',
      );
    }

    if (!payload?.sub || !payload.email) {
      throw new UnauthorizedException(
        'A conta Google não retornou os dados necessários para login.',
      );
    }

    if (payload.email_verified !== true) {
      throw new UnauthorizedException(
        'O e-mail da sua conta Google precisa estar verificado para entrar.',
      );
    }

    const email = payload.email.trim().toLowerCase();
    const fallbackName = email.split('@')[0] || 'Aluno';

    return {
      googleId: payload.sub,
      email,
      name: payload.name?.trim() || fallbackName,
    };
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
