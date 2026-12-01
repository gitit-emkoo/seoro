export type AllowedDocumentSpec = {
  code: string;
  label: string;
  issuer?: string;
  /** 보고서 필드 라벨 매핑 */
  reportMapping?: {
    income?: string;
    workplace?: string;
    /** 개인사업자 소득금액증명 시 직장칸 고정값 */
    workplaceFixed?: string;
    primary?: string;
    /** 소득금액(수입금액) 표기 */
    incomeDisplay?: 'amount_with_revenue';
  };
};

export function parseAllowedDocuments(raw: unknown): AllowedDocumentSpec[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object')
    .map((x) => ({
      code: String(x.code || ''),
      label: String(x.label || ''),
      issuer: x.issuer ? String(x.issuer) : undefined,
      reportMapping:
        x.reportMapping && typeof x.reportMapping === 'object'
          ? (x.reportMapping as AllowedDocumentSpec['reportMapping'])
          : undefined,
    }))
    .filter((x) => x.code && x.label);
}

/** 시드/항목 기본 허용 문서 */
export const DEFAULT_ALLOWED_DOCUMENTS: Record<string, AllowedDocumentSpec[]> = {
  MARRIAGE_HISTORY: [
    {
      code: 'MARRIAGE_RELATION_DETAIL',
      label: '혼인관계증명서(상세)',
      issuer: '전자가족관계등록시스템',
      reportMapping: { primary: '혼인 이력' },
    },
  ],
  ASSETS_DEPOSIT: [
    {
      code: 'ACCOUNTINFO_LOOKUP',
      label: '어카운트인포 계좌통합조회 결과',
      issuer: '어카운트인포',
      reportMapping: { primary: '예금' },
    },
  ],
  ASSETS_DEBT: [
    {
      code: 'CREDIT4U_CREDIT_REPORT',
      label: 'Credit4U 일반신용정보조회서',
      issuer: 'Credit4U',
      reportMapping: { primary: '부채' },
    },
  ],
  INCOME_JOB: [
    {
      code: 'INCOME_AMOUNT',
      label: '소득금액증명',
      issuer: '국세청 홈택스',
      reportMapping: {
        income: '연 소득',
        workplace: '근무처',
      },
    },
  ],
  EDUCATION: [
    {
      code: 'GRADUATION',
      label: '최종학력 졸업증명서',
      issuer: '정부24·대학',
      reportMapping: { primary: '최종 학력' },
    },
  ],
  HEALTH: [
    {
      code: 'HEALTH_CHECKUP',
      label: '일반건강검진 결과통보서',
      issuer: '국민건강보험공단',
      reportMapping: { primary: '건강정보' },
    },
  ],
  REAL_ESTATE: [
    {
      code: 'PROPERTY_REGISTRY',
      label: '등기사항전부증명서',
      issuer: '인터넷등기소',
      reportMapping: { primary: '부동산' },
    },
  ],
};

export const DOCUMENT_REVIEW_RULE_VERSION = 'v5.5-registry-current-owner';
