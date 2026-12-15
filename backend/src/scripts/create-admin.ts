/**
 * Creates a platform_admin, or promotes an existing user. Credentials come from env vars so they
 * don't end up in shell history or process lists:
 *   ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" ADMIN_PASSWORD='…' pnpm run admin:create
 */
import { NestFactory } from '@nestjs/core';
import { emailSchema, signUpRequestSchema } from '@wayfare/shared';
import { AppModule } from '../app.module.js';
import { loadEnvFile } from '../config/env.js';
import { AuditService } from '../modules/audit/audit.service.js';
import { PasswordService } from '../modules/auth/password.service.js';
import { UsersRepository } from '../modules/auth/users.repository.js';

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
      await users.setRole(existing.id, 'platform_admin');
      userId = existing.id;
      console.log(`Promoted ${email} to platform_admin`);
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
