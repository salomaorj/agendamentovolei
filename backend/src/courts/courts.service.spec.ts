import { BadRequestException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { vi } from 'vitest';
import { CourtsService } from './courts.service.js';
import { Court, CourtStatus } from './schemas/court.schema.js';

describe('CourtsService', () => {
  let service: CourtsService;

  const court1Id = new Types.ObjectId();
  const court2Id = new Types.ObjectId();

  const mockCourtModel = {
    find: vi.fn(),
    findById: vi.fn(),
    updateOne: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CourtsService,
        { provide: getModelToken(Court.name), useValue: mockCourtModel },
      ],
    }).compile();

    service = module.get<CourtsService>(CourtsService);
  });

  it('deve listar quadras ordenadas por displayOrder e depois number', async () => {
    const sortMock = vi.fn().mockReturnValue({
      exec: vi.fn().mockResolvedValue([]),
    });
    mockCourtModel.find.mockReturnValueOnce({ sort: sortMock });

    await service.findAll();

    expect(sortMock).toHaveBeenCalledWith({ displayOrder: 1, number: 1 });
  });

  it('deve permitir alterar o nome da quadra e rejeitar nome vazio', async () => {
    const courtDoc = {
      _id: court1Id,
      number: 1,
      displayOrder: 1,
      name: 'Quadra 1',
      description: 'Desc',
      surface: 'Areia',
      openTime: '06:00',
      closeTime: '22:00',
      hasLighting: true,
      isCovered: false,
      status: CourtStatus.AVAILABLE,
      maintenanceNote: '',
      save: vi.fn().mockImplementation(async function (this: unknown) {
        return this;
      }),
    };

    mockCourtModel.findById
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(courtDoc) })
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(courtDoc) });

    const updated = await service.update(court1Id.toString(), {
      name: '  Quadra Central  ',
    });
    expect(updated.name).toBe('Quadra Central');
    expect(courtDoc.save).toHaveBeenCalledTimes(1);

    await expect(
      service.update(court1Id.toString(), { name: '   ' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve reordenar quadras atualizando displayOrder na ordem recebida', async () => {
    mockCourtModel.find
      .mockReturnValueOnce({
        exec: vi
          .fn()
          .mockResolvedValue([{ _id: court1Id }, { _id: court2Id }]),
      })
      .mockReturnValueOnce({
        sort: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([
            { _id: court2Id, number: 2, displayOrder: 1, name: 'Quadra Coberta' },
            { _id: court1Id, number: 1, displayOrder: 2, name: 'Quadra Principal' },
          ]),
        }),
      });

    mockCourtModel.updateOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });

    const result = await service.reorder([
      court2Id.toString(),
      court1Id.toString(),
    ]);

    expect(mockCourtModel.updateOne).toHaveBeenNthCalledWith(
      1,
      { _id: court2Id.toString() },
      { $set: { displayOrder: 1 } },
    );
    expect(mockCourtModel.updateOne).toHaveBeenNthCalledWith(
      2,
      { _id: court1Id.toString() },
      { $set: { displayOrder: 2 } },
    );
    expect(result[0].name).toBe('Quadra Coberta');
  });

  it('deve rejeitar reordenação se algum ID de quadra não existir', async () => {
    mockCourtModel.find.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue([{ _id: court1Id }]),
    });

    await expect(
      service.reorder([court1Id.toString(), court2Id.toString()]),
    ).rejects.toThrow(NotFoundException);
  });
});
