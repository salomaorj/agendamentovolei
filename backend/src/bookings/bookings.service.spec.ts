import { BadRequestException, ConflictException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { vi } from 'vitest';
import { BookingsService } from './bookings.service.js';
import { Booking, BookingStatus } from './schemas/booking.schema.js';
import { Court, CourtStatus } from '../courts/schemas/court.schema.js';
import { Team } from '../teams/schemas/team.schema.js';

describe('BookingsService', () => {
  let service: BookingsService;

  const courtId = new Types.ObjectId();
  const teamId = new Types.ObjectId();

  const mockCourt = {
    _id: courtId,
    number: 1,
    name: 'Quadra 1 — Sol Nascente',
    openTime: '06:00',
    closeTime: '22:00',
    status: CourtStatus.AVAILABLE,
  };

  const mockTeam = {
    _id: teamId,
    name: 'Dupla Areia Quente',
    active: true,
  };

  const mockCourtModel = {
    findById: vi.fn(),
    find: vi.fn(),
  };

  const mockTeamModel = {
    findById: vi.fn(),
    countDocuments: vi.fn(),
  };

  const mockBookingModel = {
    findOne: vi.fn(),
    findById: vi.fn(),
    find: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: getModelToken(Booking.name), useValue: mockBookingModel },
        { provide: getModelToken(Court.name), useValue: mockCourtModel },
        { provide: getModelToken(Team.name), useValue: mockTeamModel },
      ],
    }).compile();

    service = module.get<BookingsService>(BookingsService);
  });

  it('deve rejeitar agendamento em quadra em manutenção', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue({
        ...mockCourt,
        status: CourtStatus.MAINTENANCE,
      }),
    });
    mockTeamModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockTeam),
    });

    await expect(
      service.create({
        courtId: courtId.toString(),
        teamId: teamId.toString(),
        date: '2026-12-05',
        startTime: '08:00',
        endTime: '09:00',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve rejeitar agendamento fora do horário de funcionamento da quadra', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });
    mockTeamModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockTeam),
    });

    await expect(
      service.create({
        courtId: courtId.toString(),
        teamId: teamId.toString(),
        date: '2026-12-05',
        startTime: '21:00',
        endTime: '23:00',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve rejeitar agendamento com conflito de horário na mesma quadra', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });
    mockTeamModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockTeam),
    });

    mockBookingModel.findOne.mockReturnValue({
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({
            startTime: '08:00',
            endTime: '09:00',
            status: BookingStatus.CONFIRMED,
            court: mockCourt,
            team: { name: 'Brisa Feminina' },
          }),
        }),
      }),
    });

    await expect(
      service.create({
        courtId: courtId.toString(),
        teamId: teamId.toString(),
        date: '2026-12-05',
        startTime: '08:30',
        endTime: '09:30',
      }),
    ).rejects.toThrow(ConflictException);
  });
});
