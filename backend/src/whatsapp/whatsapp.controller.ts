import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { UserRole } from '../auth/schemas/user.schema.js';
import { WhatsAppService } from './whatsapp.service.js';
import { SendTestWhatsAppDto } from './dto/send-test-whatsapp.dto.js';

@ApiTags('WhatsApp (Evolution API)')
@Controller('whatsapp')
export class WhatsAppController {
  constructor(private readonly whatsAppService: WhatsAppService) {}

  @Get('status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Consulta o status da conexão com o WhatsApp via Evolution API',
  })
  getStatus() {
    return this.whatsAppService.getConnectionState();
  }

  @Get('dispatches')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Admin] Lista os últimos 30 envios de WhatsApp (diagnóstico)',
  })
  getDispatches() {
    return this.whatsAppService.getRecentDispatches();
  }

  @Post('test')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Envia uma mensagem de teste via WhatsApp (Evolution API) para validar a integração',
  })
  sendTest(@Body() dto: SendTestWhatsAppDto) {
    return this.whatsAppService.sendTestMessage(dto.phone, dto.message);
  }
}
