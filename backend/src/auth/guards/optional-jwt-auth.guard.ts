import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import type { Request } from 'express';
import type { Model } from 'mongoose';
import type { AuthJwtPayload } from '../auth.types.js';
import { User, type UserDocument } from '../schemas/user.schema.js';

@Injectable()
export class OptionalJwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthJwtPayload }>();
    const token = this.extractBearerToken(request);

    if (!token) {
      request.user = undefined;
      return true;
    }

    try {
      const payload = await this.jwtService.verifyAsync<
        AuthJwtPayload & { purpose?: string }
      >(token, { algorithms: ['HS256'] });

      if (!payload?.sub || !payload?.role || payload.purpose) {
        request.user = undefined;
        return true;
      }

      const user = await this.userModel
        .findById(payload.sub)
        .select('active role student tokenVersion')
        .lean()
        .exec();

      if (
        !user ||
        !user.active ||
        (user.tokenVersion ?? 0) !== (payload.tokenVersion ?? 0)
      ) {
        request.user = undefined;
        return true;
      }

      request.user = {
        sub: payload.sub,
        email: payload.email,
        name: payload.name,
        role: user.role,
        studentId: user.student ? user.student.toString() : null,
        tokenVersion: user.tokenVersion ?? 0,
      };
    } catch {
      request.user = undefined;
    }

    return true;
  }

  private extractBearerToken(request: Request): string | null {
    const authHeader = request.headers.authorization;
    if (!authHeader) return null;
    const [type, token] = authHeader.split(' ');
    return type === 'Bearer' && token ? token : null;
  }
}
