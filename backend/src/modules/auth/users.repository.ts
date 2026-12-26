import { Inject, Injectable } from '@nestjs/common';
import type { UserRole } from '@wayfare/shared';
import { and, eq, isNull } from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import { users, type UserRow } from '../../database/schema/index.js';

@Injectable()
export class UsersRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async findActiveByEmail(email: string): Promise<UserRow | undefined> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.email, email), isNull(users.deletedAt)))
      .limit(1);
    return row;
  }

  async findActiveById(id: string): Promise<UserRow | undefined> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .limit(1);
    return row;
  }

  async insert(
    values: {
      email: string;
      fullName: string;
      passwordHash: string;
      role?: UserRole;
    },
    tx: Pick<Database, 'insert'> = this.db,
  ): Promise<UserRow> {
    const [row] = await tx.insert(users).values(values).returning();
    if (!row) throw new Error('Insert into users returned no row');
    return row;
  }

  async setRole(id: string, role: UserRole): Promise<void> {
    await this.db.update(users).set({ role }).where(eq(users.id, id));
  }

  /** Promotion by the CLI: new role AND new password in one statement (see create-admin.ts). */
  async promote(
    id: string,
    role: UserRole,
    passwordHash: string,
    tx: Pick<Database, 'update'> = this.db,
  ): Promise<void> {
    await tx.update(users).set({ role, passwordHash }).where(eq(users.id, id));
  }
}
