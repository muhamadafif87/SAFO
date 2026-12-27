import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { MitraProfile } from './mitra-profile.entity';
import { OrderStatusLog } from './order-status-log.entity';
import { Order } from './order.entity';
import { Review } from './review.entity';
import { UserIdentity } from './user-identity.entity';

export enum UserRole {
  CUSTOMER = 'customer',
  MITRA = 'mitra',
  ADMIN = 'admin',
}

export enum UserStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
}

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'name', length: 155 })
  name: string;

  @Column({ unique: true, length: 255 })
  email: string;

  /** NULL untuk akun yang dibuat via Google (tidak punya password SAFO). */
  @Column({ name: 'password_hash', type: 'varchar', length: 255, nullable: true })
  passwordHash: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  phone: string | null;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.CUSTOMER })
  role: UserRole;

  @Column({ type: 'enum', enum: UserStatus, default: UserStatus.ACTIVE })
  status: UserStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  updatedAt: Date;

  @OneToOne(() => MitraProfile, (profile) => profile.user)
  mitraProfile: MitraProfile;

  @OneToMany(() => Order, (order) => order.customer)
  orders: Order[];

  @OneToMany(() => OrderStatusLog, (log) => log.changedBy)
  statusLogs: OrderStatusLog[];

  @OneToMany(() => Review, (review) => review.customer)
  reviews: Review[];

  @OneToMany(() => UserIdentity, (identity) => identity.user)
  identities: UserIdentity[];
}
