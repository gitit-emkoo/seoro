/**
 * 확정 스펙: docs/llm-second-pass-regions-draft.md
 * LLM에는 이 밴드만 보낸다.
 */
import type { LlmDocumentRegionSpec } from './types';

export const DOCUMENT_LLM_REGIONS: Record<string, LlmDocumentRegionSpec> = {
  MARRIAGE_RELATION_DETAIL: {
    documentCode: 'MARRIAGE_RELATION_DETAIL',
    excludeNote: '등록기준지 전문·QR 디코드·상단 장식 제외',
    bands: [
      {
        id: 'identity',
        pageIndex: 0,
        purpose: 'extract',
        top: 0.14,
        left: 0.06,
        width: 0.88,
        height: 0.18,
        note: '본인 표 성명',
      },
      {
        id: 'marriage_block',
        pageIndex: 0,
        purpose: 'extract',
        top: 0.32,
        left: 0.06,
        width: 0.88,
        height: 0.26,
        note: '혼인사항·상세내용',
      },
      {
        id: 'seal_issue',
        pageIndex: 0,
        purpose: 'tamper',
        top: 0.55,
        left: 0.06,
        width: 0.88,
        height: 0.4,
        note: '증명문·관인·발급일·발행번호',
      },
    ],
  },

  ACCOUNTINFO_LOOKUP: {
    documentCode: 'ACCOUNTINFO_LOOKUP',
    excludeNote: '개별 계좌 전행 나열 최소화·인쇄 UI 제외',
    bands: [
      {
        id: 'header_name',
        pageIndex: 0,
        purpose: 'both',
        top: 0.02,
        left: 0.04,
        width: 0.92,
        height: 0.16,
        note: '표제·성명·조회기준일',
      },
      {
        id: 'table_total',
        pageIndex: 0,
        purpose: 'extract',
        top: 0.14,
        left: 0.04,
        width: 0.92,
        height: 0.82,
        note: '계좌 표·잔액·합계',
      },
    ],
  },

  CREDIT4U_CREDIT_REPORT: {
    documentCode: 'CREDIT4U_CREDIT_REPORT',
    excludeNote: '개설·발급(카드) 상세 전량 제외',
    bands: [
      {
        id: 'header',
        pageIndex: 0,
        purpose: 'both',
        top: 0.02,
        left: 0.04,
        width: 0.92,
        // 표제+발급바 아래 주민·성명 표까지 (구은모 실물 기준)
        height: 0.26,
        note: '표제·발급번호·주민등록번호·성명 표',
      },
      {
        id: 'loans',
        pageIndex: 0,
        purpose: 'extract',
        top: 0.32,
        left: 0.04,
        width: 0.92,
        height: 0.26,
        note: '대출정보 표만 (금액 열·합, 단위 천원)',
      },
      {
        id: 'guarantees',
        pageIndex: 0,
        purpose: 'extract',
        top: 0.55,
        left: 0.04,
        width: 0.92,
        height: 0.22,
        note: '채무보증정보 표만 (금액 열·합, 단위 천원). 「해당 내역이 없습니다」면 0',
      },
      {
        id: 'original_mark',
        pageIndex: 0,
        purpose: 'tamper',
        top: 0.82,
        left: 0.04,
        width: 0.92,
        height: 0.16,
        note: '원본·하단 보안띠',
      },
    ],
  },

  INCOME_AMOUNT: {
    documentCode: 'INCOME_AMOUNT',
    excludeNote: '2쪽 용어설명·바코드 디코드 제외. 1쪽만.',
    bands: [
      {
        id: 'title_identity',
        pageIndex: 0,
        purpose: 'both',
        top: 0.02,
        left: 0.04,
        width: 0.92,
        height: 0.16,
        note: '표제·귀속연도·성명·발급번호',
      },
      {
        id: 'income_tables',
        pageIndex: 0,
        purpose: 'extract',
        top: 0.16,
        left: 0.04,
        width: 0.92,
        height: 0.42,
        note: '종합소득 수입금액 열 + 연말정산 법인명(상호) 셀 값·지급받은 총액. 빈 칸 헤더 문구는 값이 아님',
      },
      {
        id: 'seal',
        pageIndex: 0,
        purpose: 'tamper',
        top: 0.52,
        left: 0.35,
        width: 0.6,
        height: 0.22,
        note: '위와같이증명·세무서장 관인',
      },
    ],
  },

  HEALTH_CHECKUP: {
    documentCode: 'HEALTH_CHECKUP',
    excludeNote: '2·3쪽 수치 상세 제외. 1쪽 종합소견만. 체크박스와 의심질환 문장을 분리.',
    bands: [
      {
        id: 'title',
        pageIndex: 0,
        purpose: 'tamper',
        top: 0.02,
        left: 0.04,
        width: 0.92,
        height: 0.1,
        note: '일반건강검진 결과통보서 표제',
      },
      {
        id: 'judgment_checks',
        pageIndex: 0,
        purpose: 'extract',
        top: 0.1,
        left: 0.04,
        width: 0.92,
        height: 0.22,
        note: '종합소견 판정 체크칸만 — 실제로 체크된 판정·성명',
      },
      {
        id: 'opinion_text',
        pageIndex: 0,
        purpose: 'extract',
        top: 0.32,
        left: 0.04,
        width: 0.92,
        height: 0.5,
        note: '「의심 질환:」「유질환」문장·성명 호칭만. 상단 체크박스 제목 무시',
      },
    ],
  },

  PROPERTY_REGISTRY: {
    documentCode: 'PROPERTY_REGISTRY',
    excludeNote: '을구·말소 연혁 전량 제외',
    bands: [
      {
        id: 'title_address',
        pageIndex: 0,
        purpose: 'both',
        top: 0.02,
        left: 0.04,
        width: 0.92,
        height: 0.55,
        note: '표제·고유번호·표제부 주소',
      },
      {
        id: 'issue_footer',
        pageIndex: 0,
        purpose: 'tamper',
        top: 0.82,
        left: 0.04,
        width: 0.92,
        height: 0.16,
        note: '발행번호·발급확인번호',
      },
      {
        id: 'gapgu_owner',
        pageIndex: 1,
        purpose: 'extract',
        top: 0.05,
        left: 0.04,
        width: 0.92,
        height: 0.7,
        note: '갑구 현행 소유자',
      },
    ],
  },

  GRADUATION: {
    documentCode: 'GRADUATION',
    excludeNote: '성적·이수과목 제외. 학교 양식 상이 → 약식.',
    bands: [
      {
        id: 'body',
        pageIndex: 0,
        purpose: 'both',
        top: 0.08,
        left: 0.06,
        width: 0.88,
        height: 0.7,
        note: '성명·학교명·졸업 취지·발급 표식',
      },
    ],
  },
};

export function getLlmRegionSpec(documentCode: string) {
  return DOCUMENT_LLM_REGIONS[documentCode] ?? null;
}
