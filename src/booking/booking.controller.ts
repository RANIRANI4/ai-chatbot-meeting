import { Controller, Get, Query } from '@nestjs/common';
import { BookingService } from './booking.service';

@Controller('booking')
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Get('list')
  async getBookings(@Query('date') date?: string) {
    if (date) {
      return this.bookingService.getBookingsByDate(date);
    }
    // Retourner tous les RDV confirmés
    return this.bookingService.getAllBookings();
  }

  @Get('slots')
  async getAvailableSlots(@Query('date') date: string) {
    return this.bookingService.getAvailableSlots(date);
  }
}