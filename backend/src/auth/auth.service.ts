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
import { isValidObjectId, Model } from 'mongoose';
import { User, UserDocument, UserRole } from './schemas/user.schema.js';
import {
  Student,
  StudentDocument,
  StudentLevel,
} from '../students/schemas/student.schema.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { CreateCoachDto } from './dto/create-coach.dto.js';
import { CreateCoordinatorDto } from './dto/create-coordinator.dto.js';
import { GoogleRegisterDto } from './dto/google-register.dto.js';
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
      student.active = true;
      await student.save();
    } else {
      student = await new this.studentModel({
        name,
        phone,
        email,
        level: dto.level,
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
      student.active = true;
      await student.save();
    } else {
      student = await new this.studentModel({
        name,
        phone,
        email,
        level: dto.level ?? StudentLevel.INICIANTE,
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

    return this.buildAuthResponse(user, student);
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
    await user.save();

    return { updated: true };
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
      throw new BadRequestException('ID do coordenador inválido.');
    }
    const coordinator = await this.userModel
      .findOne({ _id: id, role: UserRole.COORDINATOR })
      .exec();
    if (!coordinator) {
      throw new NotFoundException('Conta de coordenador não encontrada.');
    }
    await this.userModel.deleteOne({ _id: coordinator._id }).exec();
    return { deleted: true, id };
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
            active: student.active,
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
