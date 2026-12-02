import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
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
import { hashPassword, verifyPassword } from './password.util.js';
import type { AuthJwtPayload } from './auth.types.js';

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
    private readonly jwtService: JwtService,
  ) {}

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

    const valid = await verifyPassword(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new BadRequestException('A senha atual está incorreta.');
    }

    user.passwordHash = await hashPassword(dto.newPassword);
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

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
