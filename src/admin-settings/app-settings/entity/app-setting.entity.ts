import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'app_settings' })
export class AppSetting {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'int', default: 14 })
  trial_length_days!: number;

  @Column({ type: 'varchar', length: 100, default: 'USD - United State Dollar ($)' })
  default_currency!: string;

  @Column({ type: 'boolean', default: false })
  maintenance_mode!: boolean;

  @Column({ type: 'boolean', default: true })
  enable_new_registrations!: boolean;

  @Column({ type: 'boolean', default: true })
  global_discount_banner!: boolean;

  @CreateDateColumn({ type: 'timestamp' })
  created_at!: Date;

  @UpdateDateColumn({
    type: 'timestamp',
    onUpdate: 'CURRENT_TIMESTAMP(6)',
  })
  updated_at!: Date;
}
