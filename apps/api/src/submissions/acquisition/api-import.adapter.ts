import { BadRequestException } from '@nestjs/common';
import type { AcquiredMaterial, AcquisitionAdapter } from './acquisition.types';

/**
 * 향후 기관 API 연동용 스텁.
 * 실제 연동 전까지 호출되면 명확히 거부한다 (가짜 성공 금지).
 */
export class ApiImportAdapter implements AcquisitionAdapter {
  readonly method = 'API_IMPORT' as const;

  async acquire(_input: unknown): Promise<AcquiredMaterial> {
    throw new BadRequestException(
      '이 항목의 API 불러오기는 아직 연동되지 않았습니다. 직접 업로드를 이용해 주세요.',
    );
  }
}
