import { createHmac, randomBytes } from 'node:crypto';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const WINDOW_MS = 60_000;
const MAX_ADDRESS_ATTEMPTS = 60;
const MAX_CREDENTIAL_ATTEMPTS = 8;
const MAX_BUCKETS = 4096;

interface AttemptBucket {
  count: number;
  expiresAt: number;
}

@Injectable()
export class CredentialAttemptsService {
  private readonly buckets = new Map<string, AttemptBucket>();
  private readonly key = randomBytes(32);
  private nextSweep = 0;

  consume(
    remoteAddress: string | undefined,
    email: string,
    now = performance.now(),
  ): void {
    if (now >= this.nextSweep) {
      for (const [key, bucket] of this.buckets) {
        if (bucket.expiresAt <= now) this.buckets.delete(key);
      }
      this.nextSweep = now + WINDOW_MS;
    }

    const addressKey = `address:${remoteAddress ?? 'unknown'}`;
    const emailHash = createHmac('sha256', this.key)
      .update(email)
      .digest('hex');
    const credentialKey = `credential:${addressKey}:${emailHash}`;
    const address = this.currentBucket(addressKey, now);
    const credential = this.currentBucket(credentialKey, now);
    const newBuckets = Number(!address) + Number(!credential);

    if (
      (address?.count ?? 0) >= MAX_ADDRESS_ATTEMPTS ||
      (credential?.count ?? 0) >= MAX_CREDENTIAL_ATTEMPTS ||
      this.buckets.size + newBuckets > MAX_BUCKETS
    ) {
      throw new HttpException(
        'Too many account requests. Try again shortly.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.increment(addressKey, address, now);
    this.increment(credentialKey, credential, now);
  }

  private currentBucket(key: string, now: number): AttemptBucket | undefined {
    const bucket = this.buckets.get(key);
    if (bucket && bucket.expiresAt <= now) {
      this.buckets.delete(key);
      return undefined;
    }
    return bucket;
  }

  private increment(
    key: string,
    bucket: AttemptBucket | undefined,
    now: number,
  ): void {
    if (bucket) bucket.count += 1;
    else this.buckets.set(key, { count: 1, expiresAt: now + WINDOW_MS });
  }
}
