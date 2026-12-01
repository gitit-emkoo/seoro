import { BadRequestException, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  unlinkSync,
  renameSync,
  readdirSync,
  statSync,
} from 'fs';
import { readFile, writeFile } from 'fs/promises';
import { dirname, join } from 'path';
import { randomUUID } from 'crypto';
import type { ObjectStorage, StoredObject } from './storage.types';

@Injectable()
export class StorageService implements ObjectStorage, OnModuleInit, OnModuleDestroy {
  private readonly root =
    process.env.UPLOAD_DIR || join(process.cwd(), 'uploads');

  /** 일반 임시 파일 TTL (ms). 기본 24시간 */
  readonly tempDefaultTtlMs =
    Number(process.env.UPLOAD_TEMP_TTL_MS) || 24 * 60 * 60 * 1000;

  /** 추가 확인 임시 파일 TTL (ms). 기본 7일 */
  readonly tempNeedsReviewTtlMs =
    Number(process.env.UPLOAD_TEMP_NEEDS_REVIEW_TTL_MS) || 7 * 24 * 60 * 60 * 1000;

  private purgeTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    if (!existsSync(this.root)) {
      mkdirSync(this.root, { recursive: true });
    }
  }

  onModuleInit() {
    // 시작 시 1회 + 1시간마다 임시 파일 정리
    void this.purgeExpiredTempFiles();
    this.purgeTimer = setInterval(
      () => void this.purgeExpiredTempFiles(),
      60 * 60 * 1000,
    );
    if (typeof this.purgeTimer === 'object' && 'unref' in this.purgeTimer) {
      this.purgeTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.purgeTimer) clearInterval(this.purgeTimer);
  }

  private safeUser(userId: string) {
    return userId.replace(/[^a-zA-Z0-9_-]/g, '');
  }

  private safeName(originalName: string) {
    return originalName.replace(/[^\w.\-가-힣]/g, '_');
  }

  async savePrivate(
    userId: string,
    originalName: string,
    buffer: Buffer,
  ): Promise<StoredObject> {
    const safeUser = this.safeUser(userId);
    const safeName = this.safeName(originalName);
    const key = `${safeUser}/${Date.now()}_${randomUUID()}_${safeName}`;
    mkdirSync(join(this.root, safeUser), { recursive: true });
    await writeFile(join(this.root, key), buffer);
    return { key };
  }

  /** 검사 전용 임시 저장 (정식 제출 prefix 와 분리) */
  async saveTemp(
    userId: string,
    originalName: string,
    buffer: Buffer,
  ): Promise<StoredObject> {
    const safeUser = this.safeUser(userId);
    const safeName = this.safeName(originalName);
    const key = `temp/${safeUser}/${Date.now()}_${randomUUID()}_${safeName}`;
    mkdirSync(join(this.root, 'temp', safeUser), { recursive: true });
    await writeFile(join(this.root, key), buffer);
    return { key };
  }

  async deleteKey(key: string | null | undefined) {
    if (!key) return;
    try {
      const path = this.resolvePath(key);
      if (existsSync(path)) unlinkSync(path);
    } catch {
      // 삭제 실패는 검사를 막지 않음
    }
  }

  assertTempOwnedBy(userId: string, tempKey: string) {
    const safeUser = this.safeUser(userId);
    const normalized = tempKey.replace(/\\/g, '/');
    const prefix = `temp/${safeUser}/`;
    if (!normalized.startsWith(prefix) || normalized.includes('..')) {
      throw new BadRequestException('잘못된 임시 파일 참조입니다.');
    }
  }

  /** 임시 → 정식 키로 승격 (소유권 검증 후 rename) */
  async promoteTemp(userId: string, tempKey: string, originalName: string) {
    this.assertTempOwnedBy(userId, tempKey);
    const safeUser = this.safeUser(userId);
    const safeName = this.safeName(originalName);
    const nextKey = `${safeUser}/${Date.now()}_${randomUUID()}_${safeName}`;
    mkdirSync(join(this.root, safeUser), { recursive: true });
    const from = this.resolvePath(tempKey);
    const to = this.resolvePath(nextKey);
    mkdirSync(dirname(to), { recursive: true });
    if (existsSync(from)) {
      try {
        renameSync(from, to);
      } catch {
        const { copyFileSync } = await import('fs');
        copyFileSync(from, to);
        unlinkSync(from);
      }
    }
    return { key: nextKey };
  }

  /** temp/ 아래 TTL 만료 파일 삭제 */
  async purgeExpiredTempFiles(ttlMs = this.tempNeedsReviewTtlMs) {
    const tempRoot = join(this.root, 'temp');
    if (!existsSync(tempRoot)) return { deleted: 0 };
    const now = Date.now();
    let deleted = 0;

    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        const st = statSync(full);
        if (st.isDirectory()) {
          walk(full);
          continue;
        }
        if (now - st.mtimeMs > ttlMs) {
          try {
            unlinkSync(full);
            deleted += 1;
          } catch {
            // ignore
          }
        }
      }
    };

    try {
      walk(tempRoot);
    } catch {
      // ignore
    }
    return { deleted };
  }

  resolvePath(key: string) {
    const normalized = key.replace(/\\/g, '/');
    if (normalized.includes('..') || normalized.startsWith('/')) {
      throw new Error('Invalid storage key');
    }
    return join(this.root, normalized);
  }

  openReadStream(key: string) {
    return createReadStream(this.resolvePath(key));
  }

  async readBuffer(key: string): Promise<Buffer> {
    return readFile(this.resolvePath(key));
  }
}
