export type CourtStatus = 'available' | 'maintenance';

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

export type TeamCategory =
  | 'Dupla Masculina'
  | 'Dupla Feminina'
  | 'Dupla Mista'
  | 'Quarteto Misto'
  | 'Treino Escola';

export type TeamLevel =
  | 'Iniciante'
  | 'Intermediário'
  | 'Avançado'
  | 'Competição';

export interface Team {
  _id: string;
  name: string;
  category: TeamCategory;
  level: TeamLevel;
  captainName: string;
  phone: string;
  email: string;
  players: string[];
  color: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateTeamPayload {
  name: string;
  category: TeamCategory;
  level: TeamLevel;
  captainName: string;
  phone: string;
  email?: string;
  players: string[];
  color: string;
  active: boolean;
}

export type BookingStatus = 'confirmed' | 'pending' | 'completed' | 'cancelled';

export type BookingType =
  | 'Treino Livre'
  | 'Aula com Professor'
  | 'Jogo Amistoso'
  | 'Torneio Interno';

export interface Booking {
  _id: string;
  court: Court;
  team: Team;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  bookingType: BookingType;
  coachName: string;
  status: BookingStatus;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateBookingPayload {
  courtId: string;
  teamId: string;
  date: string;
  startTime: string;
  endTime: string;
  bookingType: BookingType;
  coachName?: string;
  status?: BookingStatus;
  notes?: string;
}

export interface CourtDailySchedule {
  court: Court;
  bookings: Booking[];
  bookedHours: number;
  totalHours: number;
  occupancyRate: number;
}

export interface DailyScheduleResponse {
  date: string;
  courts: CourtDailySchedule[];
  totalBookings: number;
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
}

export interface StatsResponse {
  date: string;
  totalCourts: number;
  availableCourtsCount: number;
  activeTeamsCount: number;
  totalTeamsCount: number;
  todayBookingsCount: number;
  courtsOccupancy: CourtOccupancyStat[];
  upcomingBookings: Booking[];
}

export const TEAM_CATEGORIES: TeamCategory[] = [
  'Dupla Masculina',
  'Dupla Feminina',
  'Dupla Mista',
  'Quarteto Misto',
  'Treino Escola',
];

export const TEAM_LEVELS: TeamLevel[] = [
  'Iniciante',
  'Intermediário',
  'Avançado',
  'Competição',
];

export const BOOKING_TYPES: BookingType[] = [
  'Treino Livre',
  'Aula com Professor',
  'Jogo Amistoso',
  'Torneio Interno',
];

export const TEAM_COLOR_SWATCHES = [
  '#E06D3B',
  '#1F8A8A',
  '#2B59C3',
  '#D9822B',
  '#2E7D5B',
  '#B84A62',
  '#6E56CF',
  '#0F766E',
];
