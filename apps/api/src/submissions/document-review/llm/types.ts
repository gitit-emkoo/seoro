/** 2차 LLM 공통 타입 — API 키 연동 전에도 스키마 고정 */

export type LlmRegionBand = {
  id: string;
  /** 0-based PDF page */
  pageIndex: number;
  /** 용도 */
  purpose: 'extract' | 'tamper' | 'both';
  /** 페이지 비율 크롭 (0~1) */
  top: number;
  left: number;
  width: number;
  height: number;
  note: string;
};

export type LlmDocumentRegionSpec = {
  documentCode: string;
  /** LLM에 보내지 않는 쪽/내용 (문서용) */
  excludeNote: string;
  bands: LlmRegionBand[];
};

export type LlmRegionImage = {
  bandId: string;
  purpose: LlmRegionBand['purpose'];
  pageIndex: number;
  mimeType: 'image/png' | 'image/jpeg';
  /** base64 (data URL 없이 raw) */
  base64: string;
  note: string;
};

/** LLM이 돌려줘야 하는 고정 JSON */
export type LlmSecondPassResponse = {
  nameOnDocument: string | null;
  nameMatchesUser: boolean | null;
  extract: Record<string, string | number | boolean | null>;
  tamper: {
    ok: boolean;
    issues: string[];
    /** 관인·발급번호·원본 등 표식 */
    issuanceMarksPresent: boolean | null;
  };
  /** 제품 규칙 (소득 연도 등) */
  productRules: {
    ok: boolean;
    issues: string[];
  };
  summary: string | null;
  confidence: 'high' | 'medium' | 'low';
  rawNote?: string;
};

export type LlmSecondPassRequest = {
  documentCode: string;
  userName: string | null;
  originalFileName?: string;
  regions: LlmRegionImage[];
};
