import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

// argon2id (library default) with OWASP's minimum recommended parameters.
const ARGON2_OPTIONS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

@Injectable()
export class PasswordService {
  private dummyHash: Promise<string> | undefined;

  hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  /** Burn comparable time when the email is unknown, so timing doesn't reveal registered emails. */
  async verifyAgainstDummy(password: string): Promise<false> {
    this.dummyHash ??= this.hash('wayfare-timing-equalizer');
    await this.verify(await this.dummyHash, password);
    return false;
  }
}
