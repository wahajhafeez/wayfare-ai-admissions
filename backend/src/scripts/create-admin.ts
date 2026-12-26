/**
 * Creates a platform_admin. Credentials come from env vars so they don't end up in shell history or
 * process lists:
 *   ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" ADMIN_PASSWORD='…' pnpm run admin:create
 *
 * If the email already has an account the script refuses: sign-up is public and emails are not
 * verified, so a stranger could register the owner's address first and be promoted. With
 * ADMIN_PROMOTE=1 it promotes anyway — but sets the password from ADMIN_PASSWORD and ends every
 * session of that account in the same transaction, so whoever held it is signed out.
 */
import { NestFactory } from '@nestjs/core';
import { emailSchema, signUpRequestSchema } from '@wayfare/shared';
import { AppModule } from '../app.module.js';
import { loadEnvFile } from '../config/env.js';
import { AuditService } from '../modules/audit/audit.service.js';
import { PasswordService } from '../modules/auth/password.service.js';
import { SessionsRepository } from '../modules/auth/sessions.repository.js';
import { UsersRepository } from '../modules/auth/users.repository.js';
import { DB, type Database } from '../database/database.module.js';

async function main() {
  loadEnvFile();
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const users = app.get(UsersRepository);
    const audit = app.get(AuditService);
    const email = emailSchema.parse(process.env.ADMIN_EMAIL);
    const existing = await users.findActiveByEmail(email);

    let userId: string;
    if (existing) {
      if (process.env.ADMIN_PROMOTE !== '1') {
        console.error(
          `✗ ${email} already has an account. Not promoting it: that account may belong to someone else ` +
            '(sign-up is public). Use a fresh email, or set ADMIN_PROMOTE=1 to promote it with a NEW ' +
            'password (ADMIN_PASSWORD) and sign out all its sessions.',
        );
        process.exitCode = 1;
        return;
      }
      const password = signUpRequestSchema.shape.password.parse(process.env.ADMIN_PASSWORD);
      const passwordHash = await app.get(PasswordService).hash(password);
      const sessions = app.get(SessionsRepository);
      const ended = await app.get<Database>(DB).transaction(async (tx) => {
        await users.promote(existing.id, 'platform_admin', passwordHash, tx);
        return sessions.deleteAllForUser(existing.id, tx);
      });
      userId = existing.id;
      console.log(`Promoted ${email} to platform_admin with a new password; ${ended} session(s) ended`);
    } else {
      const input = signUpRequestSchema.parse({
        email,
        fullName: process.env.ADMIN_NAME,
        password: process.env.ADMIN_PASSWORD,
      });
      const passwordHash = await app.get(PasswordService).hash(input.password);
      const user = await users.insert({
        ...input,
        passwordHash,
        role: 'platform_admin',
      });
      userId = user.id;
      console.log(`Created platform_admin ${email}`);
    }
    await audit.record({
      action: 'user.role_granted',
      entityType: 'user',
      entityId: userId,
      metadata: { role: 'platform_admin', via: 'cli' },
    });
  } finally {
    await app.close();
  }
}

await main();
