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
  hasStudentRecord?: boolean;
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

export interface AdminUpdateRolePayload {
  role: UserRole;
  phone?: string;
  level?: StudentLevel;
  gender?: StudentGender;
}

export interface AdminUpdateRoleResponse {
  userId: string;
  role: UserRole;
  previousRole: UserRole;
  studentId: string | null;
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

export interface StudentParqHealthQuestions {
  heartOrBloodPressureIssue: boolean;
  chestPainDuringActivity: boolean;
  chestPainLastMonth: boolean;
  boneOrJointIssue: boolean;
  dizzinessOrLossOfConsciousness: boolean;
  continuousMedication: boolean;
  continuousMedicalTreatment: boolean;
  heartOrPressureTreatment: boolean;
  surgeryAffectingActivity: boolean;
  otherMedicalReason: boolean;
}

export interface SubmitParqPayload extends StudentParqHealthQuestions {
  fullName: string;
  phone: string;
  cpf: string;
  birthDate: string;
  isMinor: boolean;
  emergencyContactName: string;
  emergencyContactPhone: string;
  declarationAccepted: boolean;
}

export interface StudentParq extends Omit<SubmitParqPayload, 'cpf'> {
  cpf?: string;
  referenceYear?: number;
  hasMedicalRisk: boolean;
  submittedAt: string;
}

export interface StudentParqOwnResponse {
  studentId: string;
  fullName: string;
  phone: string;
  parq: StudentParq | null;
  parqHistory: StudentParq[];
  currentYear: number;
  needsAnnualRenewal: boolean;
}

export interface StudentParqViewerResponse {
  studentId: string;
  studentName: string;
  phone: string;
  parq: StudentParq | null;
  parqHistory: StudentParq[];
  currentYear: number;
  needsAnnualRenewal: boolean;
  cpfHidden: boolean;
}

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
  parq?: StudentParq | null;
  parqHistory?: StudentParq[];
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
  externalCheckinStudents?: string[];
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

export type TournamentFormat =
  | 'doubles_mixed'
  | 'doubles_male'
  | 'king_of_the_beach';

export type TournamentStatus =
  | 'registration'
  | 'groups'
  | 'knockout'
  | 'final_group'
  | 'completed';

export type TournamentSeries = 'ouro' | 'prata';

export type TournamentMatchRound =
  | 'group'
  | 'qf'
  | 'sf'
  | 'third_place'
  | 'final'
  | 'kob_final';

export type TournamentMatchStatus = 'pending' | 'in_progress' | 'completed';

export type TournamentPlayerSource = 'student' | 'guest';

export interface TournamentGuest {
  _id: string;
  name: string;
  phone: string;
  level: StudentLevel;
  gender: StudentGender;
}

export interface CreateTournamentGuestPayload {
  name: string;
  phone: string;
  level: StudentLevel;
  gender: StudentGender;
}

export interface TournamentPlayerRef {
  source: TournamentPlayerSource;
  refId: string;
  name: string;
  gender: StudentGender;
  level: StudentLevel;
}

export interface TournamentEntry {
  id: string;
  displayName: string;
  players: TournamentPlayerRef[];
  createdAt: string;
  isMine: boolean;
}

export interface TournamentGroup {
  id: string;
  name: string;
  stage: 'group' | 'final_group';
  entryIds: string[];
  tieBreakOrder: string[];
}

export interface TournamentSetScore {
  scoreA: number;
  scoreB: number;
}

export interface TournamentMatch {
  id: string;
  stage: 'group' | 'knockout' | 'final_group';
  series: TournamentSeries | null;
  round: TournamentMatchRound;
  groupId: string | null;
  matchNumber: number;
  courtNumber?: number | null;
  scheduleSlot?: number | null;
  label: string;
  sideAEntryIds: string[];
  sideBEntryIds: string[];
  isBye: boolean;
  sets: TournamentSetScore[];
  status: TournamentMatchStatus;
  winnerSide: 'A' | 'B' | null;
  nextMatchId: string | null;
  nextMatchSlot: 'A' | 'B' | null;
  loserNextMatchId: string | null;
  loserNextMatchSlot: 'A' | 'B' | null;
}

export interface TournamentStandingRow {
  entryId: string;
  displayName: string;
  players: TournamentPlayerRef[];
  played: number;
  wins: number;
  losses: number;
  tablePoints: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDiff: number;
  tied: boolean;
  tieResolvedByDraw: boolean;
}

export interface TournamentGroupStandings {
  groupId: string;
  groupName: string;
  stage: 'group' | 'final_group';
  rows: TournamentStandingRow[];
  allMatchesCompleted: boolean;
  needsTieBreakDraw: boolean;
  unresolvedTieClusters: string[][];
}

export interface TournamentPodiumPlace {
  entryId: string;
  displayName: string;
}

export interface TournamentSeriesPodium {
  first: TournamentPodiumPlace | null;
  second: TournamentPodiumPlace | null;
  third: TournamentPodiumPlace | null;
}

export interface TournamentPodium {
  ouro?: TournamentSeriesPodium;
  prata?: TournamentSeriesPodium;
  king?: TournamentSeriesPodium;
}

export interface TournamentCategory {
  _id: string;
  slug: string;
  name: string;
  categoryLabel: string;
  format: TournamentFormat;
  date: string;
  maxEntries: number;
  pointsToWin: 15 | 18 | 21;
  setsToWin: number;
  registrationOpen: boolean;
  status: TournamentStatus;
  displayOrder: number;
  entries: TournamentEntry[];
  groups: TournamentGroup[];
  matches: TournamentMatch[];
  standingsByGroup: TournamentGroupStandings[];
  podium: TournamentPodium;
  hasScoredMatches: boolean;
  canDrawGroups: boolean;
  canDrawNextPhase: boolean;
  canResetPhase: boolean;
}

export interface EligiblePartnerOption {
  _id: string;
  name: string;
  level: StudentLevel;
  gender: StudentGender | null;
}

export interface UpdateCategoryConfigPayload {
  date?: string;
  pointsToWin?: 15 | 18 | 21;
  setsToWin?: number;
  registrationOpen?: boolean;
}

export interface AdminEnrollPlayerPayload {
  source: TournamentPlayerSource;
  refId: string;
}

export interface UpdateMatchScorePayload {
  mode: 'point' | 'final' | 'reset';
  side?: 'A' | 'B';
  delta?: 1 | -1;
  sets?: TournamentSetScore[];
}

export type StudentRegistrationSource =
  | 'site_email'
  | 'site_google'
  | 'admin';

export interface StudentRegistrationLogItem {
  id: string;
  studentId: string | null;
  studentName: string;
  email: string;
  phone: string;
  level: StudentLevel;
  gender: StudentGender | null;
  source: StudentRegistrationSource;
  registeredAt: string;
  studentExists: boolean;
  isLegacy: boolean;
}

export interface QuickClassActionState {
  bookingId: string;
  studentName: string;
  studentActive: boolean;
  studentLevel?: ClassLevel;
  levelRestricted?: boolean;
  court: {
    _id: string;
    name: string;
    number: number;
  };
  date: string;
  startTime: string;
  endTime: string;
  classLevel: string;
  classType: string;
  coachName: string;
  status: BookingStatus;
  cancellationReason: string;
  enrolledCount: number;
  maxStudents: number;
  waitlistCount: number;
  isCheckinOpen: boolean;
  checkinOpensAt: string | null;
  isEnrolled: boolean;
  waitlistPosition: number;
}
