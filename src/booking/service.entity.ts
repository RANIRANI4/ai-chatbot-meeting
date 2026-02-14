import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity()
export class Service {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column()
  duration: number; // en minutes

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price: number;
}
