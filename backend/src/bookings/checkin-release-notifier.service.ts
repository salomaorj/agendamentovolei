import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { BookingsService } from './bookings.service.js';

const POLL_INTERVAL_MS = 60_000;

@Injectable()
export class CheckinReleaseNotifierService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(CheckinReleaseNotifierService.name);
  private intervalHandle: ReturnType<typeof setInterval> | null = null;
  private isProcessing = false;

  constructor(private readonly bookingsService: BookingsService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
      return;
    }

    this.intervalHandle = setInterval(() => {
      void this.tick();
    }, POLL_INTERVAL_MS);
    this.intervalHandle.unref?.();

    // Run an initial check shortly after startup to catch classes that just opened
    const initialTimer = setTimeout(() => {
      void this.tick();
    }, 5_000);
    initialTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  async tick(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;
    try {
      await this.bookingsService.processRecentlyOpenedCheckins();
    } catch (error) {
      this.logger.error(
        `Erro ao verificar aulas recém-liberadas para check-in: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    } finally {
      this.isProcessing = false;
    }
  }
}
