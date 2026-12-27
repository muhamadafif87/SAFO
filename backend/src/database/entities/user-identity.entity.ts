import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { User } from './user.entity';

export enum AuthProvider {
  GOOGLE = 'google',
}

/**
 * Identitas login eksternal (OAuth) milik seorang user.
 * Dicocokkan lewat (provider, providerSubject) — `sub` dari Google bersifat permanen,
 * sedangkan email bisa berubah.
 */
@Entity('user_identities')
@Unique('UQ_user_identities_provider_subject', ['provider', 'providerSubject'])
@Unique('UQ_user_identities_user_provider', ['userId', 'provider'])
export class UserIdentity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, (user) => user.identities, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'varchar', length: 30 })
  provider: AuthProvider;

  @Column({ name: 'provider_subject', type: 'varchar', length: 255 })
  providerSubject: string;

  /** Email dari provider saat ditautkan (informasi saja, bukan kunci pencocokan). */
  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  updatedAt: Date;
}
