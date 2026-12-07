import { describe, expect, it, vi } from 'vitest';
import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import type { Model } from 'mongoose';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { OptionalJwtAuthGuard } from './optional-jwt-auth.guard.js';
import { UserRole, type UserDocument } from '../schemas/user.schema.js';

function makeContext(authHeader?: string) {
  const request: { headers: { authorization?: string }; user?: unknown } = {
    headers: authHeader ? { authorization: authHeader } : {},
  };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

function makeUserModel(user: Record<string, unknown> | null) {
  return {
    findById: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(user),
        }),
      }),
    }),
  } as unknown as Model<UserDocument>;
}

describe('JwtAuthGuard & OptionalJwtAuthGuard (security)', () => {
  it('rejects google-registration purpose token in JwtAuthGuard', async () => {
    const jwtService = {
      verifyAsync: vi.fn().mockResolvedValue({
        purpose: 'google-registration',
        googleId: 'g-1',
        email: 'x@example.com',
        name: 'X',
      }),
    } as unknown as JwtService;
    const guard = new JwtAuthGuard(jwtService, makeUserModel(null));
    const { context } = makeContext('Bearer reg-token');

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('ignores google-registration purpose token in OptionalJwtAuthGuard', async () => {
    const jwtService = {
      verifyAsync: vi.fn().mockResolvedValue({
        purpose: 'google-registration',
        googleId: 'g-1',
        email: 'x@example.com',
        name: 'X',
      }),
    } as unknown as JwtService;
    const guard = new OptionalJwtAuthGuard(jwtService, makeUserModel(null));
    const { context, request } = makeContext('Bearer reg-token');

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toBeUndefined();
  });

  it('rejects token when tokenVersion does not match DB user', async () => {
    const jwtService = {
      verifyAsync: vi.fn().mockResolvedValue({
        sub: 'user-1',
        email: 'a@b.com',
        name: 'Ana',
        role: UserRole.COACH,
        studentId: null,
        tokenVersion: 0,
      }),
    } as unknown as JwtService;
    const userModel = makeUserModel({
      active: true,
      role: UserRole.COACH,
      student: null,
      tokenVersion: 1,
    });
    const guard = new JwtAuthGuard(jwtService, userModel);
    const { context } = makeContext('Bearer stale-token');

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('accepts valid active user token and syncs role from DB', async () => {
    const jwtService = {
      verifyAsync: vi.fn().mockResolvedValue({
        sub: 'user-1',
        email: 'a@b.com',
        name: 'Ana',
        role: UserRole.COACH,
        studentId: null,
        tokenVersion: 2,
      }),
    } as unknown as JwtService;
    const userModel = makeUserModel({
      active: true,
      role: UserRole.ADMIN,
      student: null,
      tokenVersion: 2,
    });
    const guard = new JwtAuthGuard(jwtService, userModel);
    const { context, request } = makeContext('Bearer valid-token');

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({
      sub: 'user-1',
      email: 'a@b.com',
      name: 'Ana',
      role: UserRole.ADMIN,
      studentId: null,
      tokenVersion: 2,
    });
  });
});
