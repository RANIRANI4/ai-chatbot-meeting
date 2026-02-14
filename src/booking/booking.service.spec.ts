import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Booking } from './booking.entity';
import { Service } from './service.entity';

@Injectable()
export class BookingService {
  private readonly SLOT_DURATION = 15; // minutes

  constructor(
    @InjectRepository(Booking)
    private bookingRepository: Repository<Booking>,
    @InjectRepository(Service)
    private serviceRepository: Repository<Service>,
  ) {}

  async createBooking(
    patientName: string,
    patientPhone: string,
    date: string,
    time: string,
    serviceName?: string,
  ): Promise<Booking | { error: string }> {
    // Vérifier la disponibilité avant de créer
    const available = await this.isSlotAvailable(date, time);
    if (!available) {
      return { error: `Le créneau du ${date} à ${time} est déjà pris` };
    }

    const booking = this.bookingRepository.create({
      patientName,
      patientPhone,
      date: new Date(date),
      time,
      status: 'confirmed',
    });

    if (serviceName) {
      const service = await this.serviceRepository.findOne({
        where: { name: serviceName },
      });
      if (service) {
        booking.service = service;
      }
    }

    return this.bookingRepository.save(booking);
  }

  async getBookingsByDate(date: string): Promise<Booking[]> {
    return this.bookingRepository.find({
      where: { date: new Date(date), status: 'confirmed' },
      relations: ['service'],
      order: { time: 'ASC' },
    });
  }

  async isSlotAvailable(date: string, time: string): Promise<boolean> {
    const bookings = await this.bookingRepository.find({
      where: { date: new Date(date), status: 'confirmed' },
    });

    const requestedStart = this.timeToMinutes(time);
    const requestedEnd = requestedStart + this.SLOT_DURATION;

    for (const booking of bookings) {
      const bookingStart = this.timeToMinutes(booking.time);
      const bookingEnd = bookingStart + this.SLOT_DURATION;

      // Vérifier si les créneaux se chevauchent
      if (requestedStart < bookingEnd && requestedEnd > bookingStart) {
        return false;
      }
    }

    return true;
  }

  async getAvailableSlots(date: string): Promise<string[]> {
    const allSlots = this.generateAllSlots();
    const bookings = await this.bookingRepository.find({
      where: { date: new Date(date), status: 'confirmed' },
    });

    const bookedTimes = bookings.map((b) => b.time);
    
    return allSlots.filter((slot) => {
      const slotStart = this.timeToMinutes(slot);
      const slotEnd = slotStart + this.SLOT_DURATION;

      for (const booking of bookings) {
        const bookingStart = this.timeToMinutes(booking.time);
        const bookingEnd = bookingStart + this.SLOT_DURATION;

        if (slotStart < bookingEnd && slotEnd > bookingStart) {
          return false;
        }
      }
      return true;
    });
  }

  async cancelBooking(id: number): Promise<Booking | null> {
    const booking = await this.bookingRepository.findOne({ where: { id } });
    if (booking) {
      booking.status = 'cancelled';
      return this.bookingRepository.save(booking);
    }
    return null;
  }

  async getServices(): Promise<Service[]> {
    return this.serviceRepository.find();
  }

  async createService(name: string, duration: number, price: number): Promise<Service> {
    const service = this.serviceRepository.create({ name, duration, price });
    return this.serviceRepository.save(service);
  }

  private timeToMinutes(time: string): number {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
  }

  private generateAllSlots(): string[] {
    const slots: string[] = [];
    // Matin: 9h-12h
    for (let h = 9; h < 12; h++) {
      for (let m = 0; m < 60; m += this.SLOT_DURATION) {
        slots.push(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`);
      }
    }
    // Après-midi: 14h-18h
    for (let h = 14; h < 18; h++) {
      for (let m = 0; m < 60; m += this.SLOT_DURATION) {
        slots.push(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`);
      }
    }
    return slots;
  }
}