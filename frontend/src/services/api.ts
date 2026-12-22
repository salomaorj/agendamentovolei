import axios, { AxiosError } from 'axios';
import type {
  AdminAccountProfile,
  AdminEnrollPlayerPayload,
  AdminResetPasswordResponse,
  AdminUpdateEmailResponse,
  AdminUpdateRolePayload,
  AdminUpdateRoleResponse,
  AuthResponse,
  AuthUser,
  Booking,
  BookingStatus,
  ClassHistoryResponse,
  CoachAccount,
  CompleteGoogleRegistrationPayload,
  Court,
  CourtRental,
  CreateBookingPayload,
  CreateBookingResponse,
  CreateRentalPayload,
  CreateRentalResponse,
  CreateStudentPayload,
  CreateTournamentGuestPayload,
  DailyRentalScheduleResponse,
  DailyScheduleResponse,
  EligiblePartnerOption,
  GoogleAuthConfig,
  GoogleLoginResponse,
  LoginPayload,
  QuickClassActionState,
  RecurrenceEndUpdateResponse,
  RegisterPayload,
  SendTestWhatsAppPayload,
  UserRole,
  SendTestWhatsAppResponse,
  StatsResponse,
  Student,
  StudentGender,
  StudentParq,
  StudentParqOwnResponse,
  StudentParqViewerResponse,
  StudentRegistrationLogItem,
  StudentRegistrationSource,
  StudentWhatsAppNotificationPreferences,
  SubmitParqPayload,
  TournamentCategory,
  TournamentGuest,
  UpdateBookingResponse,
  UpdateCategoryConfigPayload,
  UpdateMatchScorePayload,
  UpdateMyProfileResponse,
  UpdateWhatsAppNotificationsResponse,
  WhatsAppConnectionStatus,
} from '../types';

export const AUTH_TOKEN_KEY = 'escolinha_bernard_token';

let onUnauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorizedHandler = handler;
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 10000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const requestUrl = error.config?.url ?? '';
    const isAuthEndpoint =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/google');

    if (error.response?.status === 401 && !isAuthEndpoint) {
      onUnauthorizedHandler?.();
    }
    return Promise.reject(error);
  },
);

export function isRequestCanceled(error: unknown): boolean {
  if (axios.isCancel(error)) return true;
  if (
    error instanceof Error &&
    (error.name === 'CanceledError' || error.name === 'AbortError')
  ) {
    return true;
  }
  return false;
}

export function extractErrorMessage(
  error: unknown,
  fallback = 'Ocorreu um erro inesperado. Tente novamente.',
): string {
  if (axios.isAxiosError(error)) {
    const err = error as AxiosError<{ message?: string | string[] }>;
    const msg = err.response?.data?.message;
    if (Array.isArray(msg)) {
      return msg.join(' ');
    }
    if (typeof msg === 'string' && msg.trim().length > 0) {
      return msg;
    }
    if (err.code === 'ECONNABORTED' || !err.response) {
      return 'Não foi possível conectar ao servidor. Verifique se o backend está ativo.';
    }
  }
  return fallback;
}

export const authApi = {
  async getGoogleConfig(): Promise<GoogleAuthConfig> {
    const { data } = await api.get<GoogleAuthConfig>('/auth/google/config');
    return data;
  },
  async loginWithGoogle(idToken: string): Promise<GoogleLoginResponse> {
    const { data } = await api.post<GoogleLoginResponse>('/auth/google', {
      idToken,
    });
    return data;
  },
  async completeGoogleRegistration(
    payload: CompleteGoogleRegistrationPayload,
  ): Promise<AuthResponse> {
    const { data } = await api.post<AuthResponse>(
      '/auth/google/complete',
      payload,
    );
    return data;
  },
  async login(payload: LoginPayload): Promise<AuthResponse> {
    const { data } = await api.post<AuthResponse>('/auth/login', payload);
    return data;
  },
  async register(payload: RegisterPayload): Promise<AuthResponse> {
    const { data } = await api.post<AuthResponse>('/auth/register', payload);
    return data;
  },
  async me(): Promise<AuthUser> {
    const { data } = await api.get<AuthUser>('/auth/me');
    return data;
  },
  async changePassword(payload: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ updated: boolean }> {
    const { data } = await api.patch<{ updated: boolean }>(
      '/auth/password',
      payload,
    );
    return data;
  },
  async updateMyWhatsAppNotifications(
    payload: Partial<StudentWhatsAppNotificationPreferences>,
  ): Promise<UpdateWhatsAppNotificationsResponse> {
    const { data } = await api.patch<UpdateWhatsAppNotificationsResponse>(
      '/auth/me/whatsapp-notifications',
      payload,
    );
    return data;
  },
  async updateMyProfile(payload: {
    gender: StudentGender;
  }): Promise<UpdateMyProfileResponse> {
    const { data } = await api.patch<UpdateMyProfileResponse>(
      '/auth/me/profile',
      payload,
    );
    return data;
  },
  async listAdmins(): Promise<CoachAccount[]> {
    const { data } = await api.get<CoachAccount[]>('/auth/admins');
    return data;
  },
  async listCoaches(): Promise<CoachAccount[]> {
    const { data } = await api.get<CoachAccount[]>('/auth/coaches');
    return data;
  },
  async createCoach(payload: {
    name: string;
    email: string;
    password: string;
  }): Promise<CoachAccount> {
    const { data } = await api.post<CoachAccount>('/auth/coaches', payload);
    return data;
  },
  async removeCoach(id: string): Promise<void> {
    await api.delete(`/auth/coaches/${id}`);
  },
  async listCoordinators(): Promise<CoachAccount[]> {
    const { data } = await api.get<CoachAccount[]>('/auth/coordinators');
    return data;
  },
  async createCoordinator(payload: {
    name: string;
    email: string;
    password: string;
  }): Promise<CoachAccount> {
    const { data } = await api.post<CoachAccount>(
      '/auth/coordinators',
      payload,
    );
    return data;
  },
  async removeCoordinator(id: string): Promise<void> {
    await api.delete(`/auth/coordinators/${id}`);
  },
  async getAdminUserProfile(
    userId: string,
    signal?: AbortSignal,
  ): Promise<AdminAccountProfile> {
    const { data } = await api.get<AdminAccountProfile>(
      `/auth/users/${userId}/profile`,
      { signal },
    );
    return data;
  },
  async adminUpdateUserRole(
    userId: string,
    payload: AdminUpdateRolePayload,
  ): Promise<AdminUpdateRoleResponse> {
    const { data } = await api.patch<AdminUpdateRoleResponse>(
      `/auth/users/${userId}/role`,
      payload,
    );
    return data;
  },
  async adminPromoteToAdmin(
    userId: string,
  ): Promise<{ userId: string; role: UserRole }> {
    const { data } = await api.patch<{ userId: string; role: UserRole }>(
      `/auth/users/${userId}/promote-admin`,
    );
    return data;
  },
  async adminResetUserPassword(
    userId: string,
    payload: { newPassword: string; confirmPassword: string },
  ): Promise<AdminResetPasswordResponse> {
    const { data } = await api.patch<AdminResetPasswordResponse>(
      `/auth/users/${userId}/password`,
      payload,
    );
    return data;
  },
  async getAdminStudentProfile(
    studentId: string,
    signal?: AbortSignal,
  ): Promise<AdminAccountProfile> {
    const { data } = await api.get<AdminAccountProfile>(
      `/auth/students/${studentId}/profile`,
      { signal },
    );
    return data;
  },
  async adminResetStudentPassword(
    studentId: string,
    payload: { newPassword: string; confirmPassword: string },
  ): Promise<AdminResetPasswordResponse> {
    const { data } = await api.patch<AdminResetPasswordResponse>(
      `/auth/students/${studentId}/password`,
      payload,
    );
    return data;
  },
  async adminUpdateUserEmail(
    userId: string,
    email: string,
  ): Promise<AdminUpdateEmailResponse> {
    const { data } = await api.patch<AdminUpdateEmailResponse>(
      `/auth/users/${userId}/email`,
      { email },
    );
    return data;
  },
  async adminUpdateStudentEmail(
    studentId: string,
    email: string,
  ): Promise<AdminUpdateEmailResponse> {
    const { data } = await api.patch<AdminUpdateEmailResponse>(
      `/auth/students/${studentId}/email`,
      { email },
    );
    return data;
  },
};

export const courtsApi = {
  async list(): Promise<Court[]> {
    const { data } = await api.get<Court[]>('/courts');
    return data;
  },
  async update(id: string, payload: Partial<Court>): Promise<Court> {
    const { data } = await api.patch<Court>(`/courts/${id}`, payload);
    return data;
  },
  async reorder(courtIds: string[]): Promise<Court[]> {
    const { data } = await api.patch<Court[]>('/courts/order', { courtIds });
    return data;
  },
};

export const studentsApi = {
  async list(params?: {
    search?: string;
    active?: string;
    level?: string;
  }): Promise<Student[]> {
    const { data } = await api.get<Student[]>('/students', { params });
    return data;
  },
  async create(payload: CreateStudentPayload): Promise<Student> {
    const { data } = await api.post<Student>('/students', payload);
    return data;
  },
  async update(
    id: string,
    payload: Partial<CreateStudentPayload>,
  ): Promise<Student> {
    const { data } = await api.patch<Student>(`/students/${id}`, payload);
    return data;
  },
  async remove(id: string): Promise<void> {
    await api.delete(`/students/${id}`);
  },
  async listRegistrationLogs(params?: {
    search?: string;
    source?: StudentRegistrationSource;
  }): Promise<StudentRegistrationLogItem[]> {
    const { data } = await api.get<StudentRegistrationLogItem[]>(
      '/students/registration-logs',
      { params },
    );
    return data;
  },
  async getMyParq(signal?: AbortSignal): Promise<StudentParqOwnResponse> {
    const { data } = await api.get<StudentParqOwnResponse>(
      '/students/me/parq',
      { signal },
    );
    return data;
  },
  async submitMyParq(payload: SubmitParqPayload): Promise<StudentParq> {
    const { data } = await api.put<StudentParq>('/students/me/parq', payload);
    return data;
  },
  async getStudentParq(
    id: string,
    signal?: AbortSignal,
  ): Promise<StudentParqViewerResponse> {
    const { data } = await api.get<StudentParqViewerResponse>(
      `/students/${id}/parq`,
      { signal },
    );
    return data;
  },
};

export const bookingsApi = {
  async list(
    params?: {
      date?: string;
      startDate?: string;
      endDate?: string;
      courtId?: string;
      studentId?: string;
      classLevel?: string;
      status?: BookingStatus;
    },
    signal?: AbortSignal,
  ): Promise<Booking[]> {
    const { data } = await api.get<Booking[]>('/bookings', { params, signal });
    return data;
  },
  async listMine(signal?: AbortSignal): Promise<Booking[]> {
    const { data } = await api.get<Booking[]>('/bookings/mine', { signal });
    return data;
  },
  async getHistory(
    params?: {
      date?: string;
      startDate?: string;
      endDate?: string;
      courtId?: string;
      studentId?: string;
      classLevel?: string;
      status?: BookingStatus;
      includeFuture?: 'true' | 'false';
      search?: string;
    },
    signal?: AbortSignal,
  ): Promise<ClassHistoryResponse> {
    const { data } = await api.get<ClassHistoryResponse>('/bookings/history', {
      params,
      signal,
    });
    return data;
  },
  async getDailySchedule(
    date: string,
    signal?: AbortSignal,
  ): Promise<DailyScheduleResponse> {
    const { data } = await api.get<DailyScheduleResponse>('/bookings/schedule', {
      params: { date },
      signal,
    });
    return data;
  },
  async getStats(date?: string, signal?: AbortSignal): Promise<StatsResponse> {
    const { data } = await api.get<StatsResponse>('/bookings/stats', {
      params: date ? { date } : undefined,
      signal,
    });
    return data;
  },
  async create(payload: CreateBookingPayload): Promise<CreateBookingResponse> {
    const { data } = await api.post<CreateBookingResponse>('/bookings', payload);
    return data;
  },
  async update(
    id: string,
    payload: Partial<CreateBookingPayload>,
  ): Promise<UpdateBookingResponse> {
    const { data } = await api.patch<UpdateBookingResponse>(
      `/bookings/${id}`,
      payload,
    );
    return data;
  },
  async updateRecurrenceEnd(
    id: string,
    repeatEndDate: string,
  ): Promise<RecurrenceEndUpdateResponse> {
    const { data } = await api.patch<RecurrenceEndUpdateResponse>(
      `/bookings/${id}/recurrence-end`,
      { repeatEndDate },
    );
    return data;
  },
  async updateStatus(
    id: string,
    status: BookingStatus,
    cancellationReason?: string,
  ): Promise<Booking> {
    const { data } = await api.patch<Booking>(`/bookings/${id}/status`, {
      status,
      ...(cancellationReason !== undefined ? { cancellationReason } : {}),
    });
    return data;
  },
  async cancel(id: string, reason?: string): Promise<Booking> {
    const { data } = await api.post<Booking>(`/bookings/${id}/cancel`, {
      reason: reason?.trim() ?? '',
    });
    return data;
  },
  async addStudent(bookingId: string, studentId: string): Promise<Booking> {
    const { data } = await api.post<Booking>(
      `/bookings/${bookingId}/students`,
      { studentId },
    );
    return data;
  },
  async addStudentToWaitlist(
    bookingId: string,
    studentId: string,
  ): Promise<Booking> {
    const { data } = await api.post<Booking>(
      `/bookings/${bookingId}/waitlist/students`,
      { studentId },
    );
    return data;
  },
  async removeStudent(bookingId: string, studentId: string): Promise<Booking> {
    const { data } = await api.delete<Booking>(
      `/bookings/${bookingId}/students/${studentId}`,
    );
    return data;
  },
  async setStudentExternalCheckin(
    bookingId: string,
    studentId: string,
    checkedIn: boolean,
  ): Promise<Booking> {
    const { data } = await api.patch<Booking>(
      `/bookings/${bookingId}/students/${studentId}/external-checkin`,
      { checkedIn },
    );
    return data;
  },
  async checkIn(bookingId: string): Promise<Booking> {
    const { data } = await api.post<Booking>(`/bookings/${bookingId}/checkin`);
    return data;
  },
  async checkOut(bookingId: string): Promise<Booking> {
    const { data } = await api.delete<Booking>(
      `/bookings/${bookingId}/checkin`,
    );
    return data;
  },
  async joinWaitlist(bookingId: string): Promise<Booking> {
    const { data } = await api.post<Booking>(`/bookings/${bookingId}/waitlist`);
    return data;
  },
  async getQuickActionState(token: string): Promise<QuickClassActionState> {
    const { data } = await api.post<QuickClassActionState>(
      '/bookings/quick-action/state',
      { token },
    );
    return data;
  },
  async quickActionCheckIn(token: string): Promise<QuickClassActionState> {
    const { data } = await api.post<QuickClassActionState>(
      '/bookings/quick-action/checkin',
      { token },
    );
    return data;
  },
  async quickActionCheckOut(token: string): Promise<QuickClassActionState> {
    const { data } = await api.post<QuickClassActionState>(
      '/bookings/quick-action/checkout',
      { token },
    );
    return data;
  },
  async quickActionJoinWaitlist(token: string): Promise<QuickClassActionState> {
    const { data } = await api.post<QuickClassActionState>(
      '/bookings/quick-action/waitlist/join',
      { token },
    );
    return data;
  },
  async quickActionLeaveWaitlist(token: string): Promise<QuickClassActionState> {
    const { data } = await api.post<QuickClassActionState>(
      '/bookings/quick-action/waitlist/leave',
      { token },
    );
    return data;
  },
  async leaveWaitlist(bookingId: string): Promise<Booking> {
    const { data } = await api.delete<Booking>(
      `/bookings/${bookingId}/waitlist`,
    );
    return data;
  },
  async adminRemoveFromWaitlist(
    bookingId: string,
    studentId: string,
  ): Promise<Booking> {
    const { data } = await api.delete<Booking>(
      `/bookings/${bookingId}/waitlist/${studentId}`,
    );
    return data;
  },
  async remove(
    id: string,
    scope: 'single' | 'future' = 'single',
  ): Promise<{ deleted: boolean; id: string; deletedCount?: number }> {
    const { data } = await api.delete<{
      deleted: boolean;
      id: string;
      deletedCount?: number;
    }>(`/bookings/${id}`, {
      params: scope === 'future' ? { scope: 'future' } : undefined,
    });
    return data;
  },
  async removeAll(): Promise<{ deleted: boolean; deletedCount: number }> {
    const { data } = await api.delete<{
      deleted: boolean;
      deletedCount: number;
    }>('/bookings');
    return data;
  },
};

export const rentalsApi = {
  async getDailySchedule(
    date: string,
    signal?: AbortSignal,
  ): Promise<DailyRentalScheduleResponse> {
    const { data } = await api.get<DailyRentalScheduleResponse>(
      '/rentals/schedule',
      {
        params: { date },
        signal,
      },
    );
    return data;
  },
  async listMine(signal?: AbortSignal): Promise<CourtRental[]> {
    const { data } = await api.get<CourtRental[]>('/rentals/mine', { signal });
    return data;
  },
  async create(payload: CreateRentalPayload): Promise<CreateRentalResponse> {
    const { data } = await api.post<CreateRentalResponse>('/rentals', payload);
    return data;
  },
  async update(
    id: string,
    payload: Partial<CreateRentalPayload>,
  ): Promise<CourtRental> {
    const { data } = await api.patch<CourtRental>(`/rentals/${id}`, payload);
    return data;
  },
  async updateRecurrenceEnd(
    id: string,
    repeatEndDate: string,
  ): Promise<RecurrenceEndUpdateResponse> {
    const { data } = await api.patch<RecurrenceEndUpdateResponse>(
      `/rentals/${id}/recurrence-end`,
      { repeatEndDate },
    );
    return data;
  },
  async reserve(id: string): Promise<CourtRental> {
    const { data } = await api.post<CourtRental>(`/rentals/${id}/reserve`);
    return data;
  },
  async cancelReservation(id: string): Promise<CourtRental> {
    const { data } = await api.delete<CourtRental>(`/rentals/${id}/reserve`);
    return data;
  },
  async releaseReservation(id: string): Promise<CourtRental> {
    const { data } = await api.post<CourtRental>(`/rentals/${id}/release`);
    return data;
  },
  async remove(
    id: string,
    scope: 'single' | 'future' = 'single',
  ): Promise<{ deleted: boolean; id: string; deletedCount?: number }> {
    const { data } = await api.delete<{
      deleted: boolean;
      id: string;
      deletedCount?: number;
    }>(`/rentals/${id}`, {
      params: scope === 'future' ? { scope: 'future' } : undefined,
    });
    return data;
  },
};

export interface WhatsAppDispatchLogEntry {
  at: string;
  number: string;
  event: string;
  status: 'sent' | 'failed' | 'not_configured';
  detail?: string;
}

export const whatsappApi = {
  async getDispatches(): Promise<WhatsAppDispatchLogEntry[]> {
    const { data } = await api.get<WhatsAppDispatchLogEntry[]>(
      '/whatsapp/dispatches',
    );
    return data;
  },
  async getStatus(signal?: AbortSignal): Promise<WhatsAppConnectionStatus> {
    const { data } = await api.get<WhatsAppConnectionStatus>(
      '/whatsapp/status',
      {
        signal,
        timeout: 15000,
      },
    );
    return data;
  },
  async sendTest(
    payload: SendTestWhatsAppPayload,
  ): Promise<SendTestWhatsAppResponse> {
    const { data } = await api.post<SendTestWhatsAppResponse>(
      '/whatsapp/test',
      payload,
      {
        timeout: 15000,
      },
    );
    return data;
  },
};

export const tournamentsApi = {
  async listCategories(signal?: AbortSignal): Promise<TournamentCategory[]> {
    const { data } = await api.get<TournamentCategory[]>(
      '/tournaments/categories',
      { signal },
    );
    return data;
  },
  async listEligiblePartners(
    categoryId?: string,
    signal?: AbortSignal,
  ): Promise<EligiblePartnerOption[]> {
    const { data } = await api.get<EligiblePartnerOption[]>(
      '/tournaments/eligible-partners',
      {
        params: categoryId ? { categoryId } : undefined,
        signal,
      },
    );
    return data;
  },
  async selfEnroll(
    categoryId: string,
    partnerStudentId?: string,
  ): Promise<TournamentCategory> {
    const { data } = await api.post<TournamentCategory>(
      `/tournaments/categories/${categoryId}/enroll`,
      partnerStudentId ? { partnerStudentId } : {},
    );
    return data;
  },
  async selfWithdraw(categoryId: string): Promise<TournamentCategory> {
    const { data } = await api.delete<TournamentCategory>(
      `/tournaments/categories/${categoryId}/enroll`,
    );
    return data;
  },
  async updateCategoryConfig(
    categoryId: string,
    payload: UpdateCategoryConfigPayload,
  ): Promise<TournamentCategory> {
    const { data } = await api.patch<TournamentCategory>(
      `/tournaments/categories/${categoryId}/config`,
      payload,
    );
    return data;
  },
  async adminAddEntry(
    categoryId: string,
    players: AdminEnrollPlayerPayload[],
  ): Promise<TournamentCategory> {
    const { data } = await api.post<TournamentCategory>(
      `/tournaments/categories/${categoryId}/entries`,
      { players },
    );
    return data;
  },
  async adminRemoveEntry(
    categoryId: string,
    entryId: string,
  ): Promise<TournamentCategory> {
    const { data } = await api.delete<TournamentCategory>(
      `/tournaments/categories/${categoryId}/entries/${entryId}`,
    );
    return data;
  },
  async drawGroups(categoryId: string): Promise<TournamentCategory> {
    const { data } = await api.post<TournamentCategory>(
      `/tournaments/categories/${categoryId}/draw-groups`,
    );
    return data;
  },
  async resolveGroupTie(
    categoryId: string,
    groupId: string,
  ): Promise<TournamentCategory> {
    const { data } = await api.post<TournamentCategory>(
      `/tournaments/categories/${categoryId}/groups/${groupId}/resolve-tie`,
    );
    return data;
  },
  async drawNextPhase(categoryId: string): Promise<TournamentCategory> {
    const { data } = await api.post<TournamentCategory>(
      `/tournaments/categories/${categoryId}/draw-next-phase`,
    );
    return data;
  },
  async resetPhase(categoryId: string): Promise<TournamentCategory> {
    const { data } = await api.post<TournamentCategory>(
      `/tournaments/categories/${categoryId}/reset-phase`,
    );
    return data;
  },
  async updateMatchScore(
    categoryId: string,
    matchId: string,
    payload: UpdateMatchScorePayload,
  ): Promise<TournamentCategory> {
    const { data } = await api.patch<TournamentCategory>(
      `/tournaments/categories/${categoryId}/matches/${matchId}/score`,
      payload,
    );
    return data;
  },
  async listGuests(signal?: AbortSignal): Promise<TournamentGuest[]> {
    const { data } = await api.get<TournamentGuest[]>('/tournaments/guests', {
      signal,
    });
    return data;
  },
  async createGuest(
    payload: CreateTournamentGuestPayload,
  ): Promise<TournamentGuest> {
    const { data } = await api.post<TournamentGuest>(
      '/tournaments/guests',
      payload,
    );
    return data;
  },
  async updateGuest(
    id: string,
    payload: Partial<CreateTournamentGuestPayload>,
  ): Promise<TournamentGuest> {
    const { data } = await api.patch<TournamentGuest>(
      `/tournaments/guests/${id}`,
      payload,
    );
    return data;
  },
  async removeGuest(id: string): Promise<void> {
    await api.delete(`/tournaments/guests/${id}`);
  },
};



