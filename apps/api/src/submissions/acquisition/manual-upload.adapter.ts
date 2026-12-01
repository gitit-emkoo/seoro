import { BadRequestException } from '@nestjs/common';
import { assertAllowedUploadMagic } from '../../common/file-magic.util';
import { decodeUploadFileName } from '../../common/filename.util';
import { StorageService } from '../../storage/storage.service';
import type {
  AcquiredMaterial,
  AcquisitionAdapter,
  ManualUploadInput,
} from './acquisition.types';

const MAX_BYTES = 10 * 1024 * 1024;

export class ManualUploadAdapter implements AcquisitionAdapter {
  readonly method = 'MANUAL_UPLOAD' as const;

  constructor(
    private readonly storage: StorageService,
    private readonly userId: string,
  ) {}

  async acquire(input: unknown): Promise<AcquiredMaterial> {
    const { file } = input as ManualUploadInput;
    if (!file) {
      throw new BadRequestException('파일이 필요합니다.');
    }
    if (file.size > MAX_BYTES) {
      throw new BadRequestException('파일 크기는 10MB 이하여야 합니다.');
    }
    const mimeType = assertAllowedUploadMagic(file.buffer, file.mimetype);

    const originalFileName = decodeUploadFileName(file.originalname);
    const saved = await this.storage.savePrivate(
      this.userId,
      originalFileName,
      file.buffer,
    );

    return {
      method: this.method,
      originalFileName,
      storedFileKey: saved.key,
      mimeType,
      fileSize: file.size,
    };
  }
}
