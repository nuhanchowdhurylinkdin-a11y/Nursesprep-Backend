import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'email_templates' })
export class EmailTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('varchar', { length: 100, name: 'template_type', unique: true })
  templateType: string;

  @Column('varchar', { length: 255 })
  subject: string;

  @Column('text', { name: 'html_content' })
  htmlContent: string;

  @Column('text', { name: 'text_content' })
  textContent: string;

  @Column('varchar', { length: 500, nullable: true })
  description: string;

  @Column('json', { name: 'available_variables', nullable: true })
  availableVariables: Record<string, string>;

  @Column('boolean', { name: 'is_active', default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamp', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'updated_at', onUpdate: 'CURRENT_TIMESTAMP(6)' })
  updatedAt: Date;
}
