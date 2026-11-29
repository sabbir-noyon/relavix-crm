import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';

const version = 'scrypt-v1';
const saltLength = 16;
const keyLength = 32;
const maxConcurrent = 2;
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const hashPattern = /^scrypt-v1\$([\da-f]{32})\$([\da-f]{64})$/;
const dummySalt = Buffer.alloc(saltLength);
const dummyKey = Buffer.alloc(keyLength);

@Injectable()
export class PasswordService {
  private active = 0;

  async hash(password: string): Promise<string> {
    const salt = randomBytes(saltLength);
    const key = await this.derive(password, salt);
    return `${version}$${salt.toString('hex')}$${key.toString('hex')}`;
  }

  async verify(password: string, stored: string | undefined): Promise<boolean> {
    const [, encodedSalt, encodedKey] = stored?.match(hashPattern) ?? [];
    const salt = encodedSalt ? Buffer.from(encodedSalt, 'hex') : dummySalt;
    const expectedKey = encodedKey ? Buffer.from(encodedKey, 'hex') : dummyKey;
    const key = await this.derive(password, salt);
    return timingSafeEqual(key, expectedKey) && Boolean(encodedKey);
  }

  private async derive(password: string, salt: Buffer): Promise<Buffer> {
    if (this.active >= maxConcurrent) {
      throw new ServiceUnavailableException(
        'Account access is busy. Try again shortly.',
      );
    }
    this.active += 1;
    try {
      return await new Promise((resolve, reject) => {
        scrypt(password, salt, keyLength, options, (error, key) => {
          if (error) reject(error);
          else resolve(key);
        });
      });
    } finally {
      this.active -= 1;
    }
  }
}
