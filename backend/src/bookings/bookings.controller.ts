import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { BookingsService } from './bookings.service.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { UpdateBookingDto } from './dto/update-booking.dto.js';
import { QueryBookingDto } from './dto/query-booking.dto.js';
import { BookingStatus } from './schemas/booking.schema.js';
import { IsEnum } from 'class-validator';

class UpdateBookingStatusDto {
  @IsEnum(BookingStatus)
  status: BookingStatus;
}

@ApiTags('Agendamentos')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @ApiOperation({ summary: 'Cria um novo agendamento para um time em uma das 2 quadras' })
  create(@Body() createBookingDto: CreateBookingDto) {
    return this.bookingsService.create(createBookingDto);
  }

  @Get()
  @ApiOperation({ summary: 'Lista agendamentos com filtros por data, quadra, time e status' })
  findAll(@Query() query: QueryBookingDto) {
    return this.bookingsService.findAll(query);
  }

  @Get('schedule')
  @ApiOperation({ summary: 'Retorna a grade diária das 2 quadras com ocupação e reservas' })
  @ApiQuery({ name: 'date', required: true, example: '2026-12-02' })
  getDailySchedule(@Query('date') date: string) {
    return this.bookingsService.getDailySchedule(date);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Retorna estatísticas do dia, ocupação das quadras e próximos agendamentos' })
  @ApiQuery({ name: 'date', required: false, example: '2026-12-02' })
  getStats(@Query('date') date?: string) {
    return this.bookingsService.getStats(date);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Busca um agendamento pelo ID' })
  findOne(@Param('id') id: string) {
    return this.bookingsService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Atualiza um agendamento existente com validação de conflitos' })
  update(@Param('id') id: string, @Body() updateBookingDto: UpdateBookingDto) {
    return this.bookingsService.update(id, updateBookingDto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Altera o status de um agendamento (confirmado, pendente, concluído, cancelado)' })
  updateStatus(@Param('id') id: string, @Body() body: UpdateBookingStatusDto) {
    return this.bookingsService.updateStatus(id, body.status);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove permanentemente um agendamento' })
  remove(@Param('id') id: string) {
    return this.bookingsService.remove(id);
  }
}
