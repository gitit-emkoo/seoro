export type AcquisitionMethodCode = 'MANUAL_UPLOAD' | 'API_IMPORT';

export type AcquisitionStatusCode =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'FAILED';

/** 어댑터가 공통 계층으로 넘기는 확보 결과 */
export type AcquiredMaterial = {
  method: AcquisitionMethodCode;
  originalFileName: string;
  storedFileKey: string;
  mimeType: string;
  fileSize: number;
  documentTypeLabel?: string | null;
  note?: string | null;
};

export type ManualUploadInput = {
  /** 단일 호환 */
  file?: Express.Multer.File;
  /** 다중 첨부 (예금 등) */
  files?: Express.Multer.File[];
};

/**
 * 항목별 자료 확보 어댑터.
 * MANUAL_UPLOAD / API_IMPORT 가 같은 계약으로 공통 처리 계층에 연결된다.
 */
export interface AcquisitionAdapter {
  readonly method: AcquisitionMethodCode;
  acquire(input: unknown): Promise<AcquiredMaterial>;
}
