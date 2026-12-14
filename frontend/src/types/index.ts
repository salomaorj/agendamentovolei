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

export interface StudentWhatsAppNotificationPreferences {
  waitlistPromoted: boolean;
  coachChanged: boolean;
  classCancelled: boolean;
  checkinOpened: boolean;
  enrollmentChanged: boolean;
}

export interface UpdateWhatsAppNotificationsResponse {
  updated: boolean;
  whatsappNotifications: StudentWhatsAppNotificationPreferences;
}

export interface UpdateMyProfileResponse {
  updated: boolean;
  gender: StudentGender;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  hasPassword?: boolean;
  studentId: string | null;
  student?: Pick<
    Student,
    | '_id'
    | 'name'
    | 'phone'
    | 'email'
    | 'level'
    | 'gender'
    | 'active'
    | 'whatsappNotifications'
  > | null;
}

export interface AdminAccountProfile {
  userId: string | null;
  studentId: string | null;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  hasAccount: boolean;
  hasPassword: boolean;
  googleLinked: boolean;
  student: {
    _id: string;
    name: string;
    phone: string;
    email: string;
    level: StudentLevel;
    gender: StudentGender | null;
    notes: string;
    active: boolean;
  } | null;
}

export interface AdminResetPasswordResponse {
  updated: boolean;
  accountCreated: boolean;
}

export interface AdminUpdateEmailResponse {
  updated: boolean;
  email: string;
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface GoogleAuthConfig {
  enabled: boolean;
  clientId: string;
}

export interface GooglePendingProfile {
  name: string;
  email: string;
  phone: string;
  level: StudentLevel;
  gender: StudentGender | null;
}

export type GoogleLoginResponse =
  | ({ status: 'authenticated' } & AuthResponse)
  | {
      status: 'needs_registration';
      registrationToken: string;
      profile: GooglePendingProfile;
    };

export interface CompleteGoogleRegistrationPayload {
  registrationToken: string;
  name: string;
  phone: string;
  level: StudentLevel;
  gender: StudentGender;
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
  gender: StudentGender;
}

export interface Court {
  _id: string;
  number: number;
  displayOrder?: number;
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

export type ClassType = 'Aula' | 'Bate-bola';

export type StudentLevel = ClassLevel;

export type StudentGender = 'Masculino' | 'Feminino';

export interface Student {
  _id: string;
  name: string;
  phone?: string;
  email?: string;
  level: StudentLevel;
  gender?: StudentGender | null;
  notes?: string;
  active: boolean;
  whatsappNotifications?: StudentWhatsAppNotificationPreferences;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateStudentPayload {
  name: string;
  phone: string;
  email?: string;
  level: StudentLevel;
  gender: StudentGender;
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
  classType?: ClassType;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:00
  endTime: string; // HH:00
  coachName: string;
  status: BookingStatus;
  cancellationReason: string;
  notes: string;
  recurrenceGroupId?: string;
  recurrenceDaysOfWeek?: number[];
  recurrenceEndDate?: string;
  preEnrolledStudents?: string[];
  checkinOpenDaysBefore?: number | null;
  checkinOpenTime?: string;
  checkinOpensAt?: string | null;
  isCheckinOpen?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateBookingPayload {
  courtId: string;
  studentIds: string[];
  classLevel: ClassLevel;
  classType?: ClassType;
  date: string;
  startTime: string;
  endTime?: string;
  coachName?: string;
  status?: BookingStatus;
  cancellationReason?: string;
  notes?: string;
  repeatDaysOfWeek?: number[];
  repeatEndDate?: string;
  checkinOpenDaysBefore?: number | null;
  checkinOpenTime?: string;
  applyToFutureSeries?: boolean;
}

export interface CreateBookingResponse extends Booking {
  createdCount?: number;
  skippedCount?: number;
  skippedDates?: string[];
}

export interface UpdateBookingResponse extends Booking {
  updatedFutureCount?: number;
  addedFutureCount?: number;
  removedFutureCount?: number;
  skippedFutureCount?: number;
}

export interface RecurrenceEndUpdateResponse {
  updated: boolean;
  recurrenceGroupId: string;
  recurrenceEndDate: string;
  addedCount: number;
  removedCount: number;
}

export interface StudentAttendanceClassRef {
  _id: string;
  date: string;
  startTime: string;
  endTime: string;
  courtName: string;
  classLevel: string;
}

export interface StudentAttendanceSummary {
  studentId: string;
  name: string;
  phone: string;
  email: string;
  level: string;
  classesCount: number;
  lastClassDate: string;
  lastClassTime: string;
  classes: StudentAttendanceClassRef[];
}

export interface ClassHistorySummary {
  totalClasses: number;
  playedClassesCount: number;
  cancelledClassesCount: number;
  totalParticipations: number;
  uniqueStudentsCount: number;
}

export interface ClassHistoryResponse {
  classes: Booking[];
  summary: ClassHistorySummary;
  studentAttendance: StudentAttendanceSummary[];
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

export const CLASS_TYPES: ClassType[] = ['Aula', 'Bate-bola'];

export const STUDENT_LEVELS: StudentLevel[] = CLASS_LEVELS;

export const STUDENT_GENDERS: StudentGender[] = ['Masculino', 'Feminino'];

export const WEEKDAY_OPTIONS: { value: number; short: string; label: string }[] =
  [
    { value: 0, short: 'Dom', label: 'Domingo' },
    { value: 1, short: 'Seg', label: 'Segunda' },
    { value: 2, short: 'Ter', label: 'Terça' },
    { value: 3, short: 'Qua', label: 'Quarta' },
    { value: 4, short: 'Qui', label: 'Quinta' },
    { value: 5, short: 'Sex', label: 'Sexta' },
    { value: 6, short: 'Sáb', label: 'Sábado' },
  ];

export const CANCELLATION_REASON_PRESETS: string[] = [
  'Chuva / condições climáticas',
  'Falta de alunos (quórum mínimo)',
  'Manutenção emergencial na quadra',
];

export type RentalStatus = 'available' | 'reserved' | 'cancelled';

export interface CourtRental {
  _id: string;
  court: Court;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  price: number; // Valor em reais (BRL)
  status: RentalStatus;
  reservedByStudent: Student | null;
  reservedAt: string | null;
  isMine?: boolean;
  cancellationReason: string;
  notes: string;
  recurrenceGroupId?: string;
  recurrenceDaysOfWeek?: number[];
  recurrenceEndDate?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateRentalPayload {
  courtId: string;
  date: string;
  startTime: string;
  endTime?: string;
  price: number;
  status?: RentalStatus;
  cancellationReason?: string;
  notes?: string;
  repeatDaysOfWeek?: number[];
  repeatEndDate?: string;
  releaseReservation?: boolean;
  applyToFutureSeries?: boolean;
}

export interface CreateRentalResponse extends CourtRental {
  createdCount?: number;
  skippedCount?: number;
  skippedDates?: string[];
}

export interface CourtDailyRentalSchedule {
  court: Court;
  rentals: CourtRental[];
  availableCount: number;
  reservedCount: number;
  activeRentalsCount: number;
  reservedRevenue: number;
}

export interface DailyRentalScheduleResponse {
  date: string;
  courts: CourtDailyRentalSchedule[];
  totalRentals: number;
  totalAvailable: number;
  totalReserved: number;
  totalReservedRevenue: number;
}

export interface WhatsAppConnectionStatus {
  configured: boolean;
  connected: boolean;
  state: string;
  instanceName: string;
  error?: string;
}

export interface SendTestWhatsAppPayload {
  phone: string;
  message?: string;
}

export interface SendTestWhatsAppResponse {
  sent: boolean;
  number: string;
}


