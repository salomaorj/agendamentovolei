import { UserRole } from './schemas/user.schema.js';

export interface AuthJwtPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  studentId: string | null;
  tokenVersion?: number;
}
