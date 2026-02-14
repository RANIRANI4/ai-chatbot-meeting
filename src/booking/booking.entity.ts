import { Entity, PrimaryGeneratedColumn, Column, ManyToOne } from 'typeorm';
import { Service } from './service.entity';

@Entity()
export class Booking {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  patientName: string;

  @Column()
  patientPhone: string;

  @Column()
  date: Date;

  @Column()
  time: string;

  @ManyToOne(() => Service)
  service: Service;

  @Column({ default: 'confirmed' })
  status: string; // confirmed, cancelled, completed
}