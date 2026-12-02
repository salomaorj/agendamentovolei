export type CourtStatus = 'available' | 'maintenance';

export const MAX_STUDENTS_PER_CLASS = 16;

export type UserRole = 'admin' | 'coach' | 'coordinator' | 'student';

export interface CoachAccount {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
}

export type CoordinatorAccount = CoachAccount;

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  studentId: string | null;
  student?: Pick<Student, '_id' | 'name' | 'phone' | 'email' | 'level' | 'active'> | null;
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  phone: string;
  level: StudentLevel;
}

export interface Court {
  _id: string;
  number: number;
  name: string;
  description: string;
  surface: string;
  hasLighting: boolean;
  isCovered: boolean;
  openTime: string;
  closeTime: string;
  status: CourtStatus;
  maintenanceNote: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ClassLevel =
  | 'Iniciante'
  | 'Iniciante Plus'
  | 'Intermediário'
  | 'Intermediário Plus'
  | 'Avançado';

export type StudentLevel = ClassLevel;

export interface Student {
  _id: string;
  name: string;
  phone?: string;
  email?: string;
  level: StudentLevel;
  notes?: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateStudentPayload {
  name: string;
  phone: string;
  email?: string;
  level: StudentLevel;
  notes?: string;
  active: boolean;
}

export type BookingStatus = 'confirmed' | 'pending' | 'completed' | 'cancelled';

export interface WaitlistEntry {
  student: Student;
  joinedAt: string;
}

export interface WithdrawalRecord {
  student: string;
  studentName: string;
  removedAt: string;
  removedBy: 'self' | 'admin';
  promotedStudentName?: string;
}

export interface Booking {
  _id: string;
  court: Court;
  students: Student[];
  waitlist?: WaitlistEntry[];
  withdrawalHistory?: WithdrawalRecord[];
  enrolledCount?: number;
  waitlistCount?: number;
  maxStudents: number;
  classLevel: ClassLevel;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:00
  endTime: string; // HH:00
  coachName: string;
  status: BookingStatus;
  cancellationReason: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateBookingPayload {
  courtId: string;
  studentIds: string[];
  classLevel: ClassLevel;
  date: string;
  startTime: string;
  endTime?: string;
  coachName?: string;
  status?: BookingStatus;
  cancellationReason?: string;
  notes?: string;
}

export interface CourtDailySchedule {
  court: Court;
  bookings: Booking[];
  activeBookingsCount?: number;
  bookedHours: number;
  totalHours: number;
  occupancyRate: number;
  enrolledStudentsCount: number;
}

export interface DailyScheduleResponse {
  date: string;
  courts: CourtDailySchedule[];
  totalBookings: number;
  totalEnrolledStudents: number;
  maxStudentsPerClass: number;
}

export interface CourtOccupancyStat {
  courtId: string;
  courtNumber: number;
  courtName: string;
  status: CourtStatus;
  bookedHours: number;
  totalHours: number;
  occupancyRate: number;
  bookingsCount: number;
  enrolledStudentsCount: number;
}

export interface StatsResponse {
  date: string;
  totalCourts: number;
  availableCourtsCount: number;
  activeStudentsCount: number;
  totalStudentsCount: number;
  todayBookingsCount: number;
  todayEnrolledStudentsCount: number;
  maxStudentsPerClass: number;
  courtsOccupancy: CourtOccupancyStat[];
  upcomingBookings: Booking[];
}

export const CLASS_LEVELS: ClassLevel[] = [
  'Iniciante',
  'Iniciante Plus',
  'Intermediário',
  'Intermediário Plus',
  'Avançado',
];

export const STUDENT_LEVELS: StudentLevel[] = CLASS_LEVELS;

export const CANCELLATION_REASON_PRESETS: string[] = [
  'Chuva / condições climáticas',
  'Falta de alunos (quórum mínimo)',
  'Manutenção emergencial na quadra',
];
