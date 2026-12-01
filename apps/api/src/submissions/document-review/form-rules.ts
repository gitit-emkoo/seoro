/**
 * 1차 업로드 게이트 — 지정 양식의 칸/라벨 세팅 (LLM 호출 없음).
 *
 * 출시 강화(1차): 혼인상세 · 어카운트인포 · Credit4U · 소득금액증명 · 일반건강검진결과통보서 · 등기사항전부증명서
 * (원천징수는 INCOME_JOB 허용 문서에서 제외 — 레거시 규칙만 유지)
 *
 * 거절 = 허용 양식의 필수 라벨·칸이 안 맞음.
 */

import { normalizeOcrText } from './form-ocr';

export type FormRuleMatch = {
  documentCode: string;
  matched: boolean;
  reason: string;
};

type LabelRule = {
  documentCode: string;
  requireAll: string[];
  requireAny?: string[][];
  forbidAny?: string[];
  passNote: string;
  failNote: string;
};

/**
 * docs/samples OCR(v3) 기준.
 * 가변값(성명·금액·주소)은 보지 않고 고정 표제·칸·푸터만 본다.
 */
const LABEL_RULES: LabelRule[] = [
  {
    /**
     * 혼인관계증명서(상세)
     * 고정: 표제(상세), 증명문, 상세증명서/법률 고지, 발급·발행·진위확인
     * 가족관계증명서(표제만 다름)는 forbid
     */
    documentCode: 'MARRIAGE_RELATION_DETAIL',
    requireAll: [
      '혼인관계증명서',
      '상세',
      '틀림없음을증명합니다',
      '발행번호',
    ],
    requireAny: [
      ['상세증명서'],
      ['가족관계의등록'],
      ['등록사항을현출'],
    ],
    // 법원행정처 OCR이 '범원행정처'로 깨질 수 있어 전산/진위/efamily 로 보강
    // requireAny 두 번째 축
    forbidAny: [
      '가족관계증명서',
      '가족관계중명서', // OCR 오탈
      '계좌상세내역',
      '신용정보조회서',
      '원천징수영수증',
      '소득금액증명',
      '재직증명서',
      '자격득실확인서',
    ],
    passNote:
      '혼인관계증명서(상세) 양식과 일치합니다. (표제·증명문·발급/발행·상세증명 고지)',
    failNote: '혼인관계증명서(상세) 양식의 고정 칸·라벨과 일치하지 않습니다.',
  },
  {
    /**
     * 어카운트인포 계좌 상세내역 (은행별 동일 양식)
     * 고정: 표제, 조회결과·조회기준일, 은행/계좌·잔액·합계 칸
     * 「잔액」문자열은 OCR이 '잔'만 남기는 경우가 있어 requireAll 대신
     * accountBalanceOk(잔액 | 잔+등록여부)로 같은 칸을 본다. 등록여부 단독 인정 금지.
     */
    documentCode: 'ACCOUNTINFO_LOOKUP',
    requireAll: [
      '계좌상세내역',
      '조회결과',
      '조회기준일',
      '합계',
    ],
    requireAny: [
      ['은행명', '계좌번호'],
      ['은행명', '상품명'],
      ['계좌번호', '상품명'],
    ],
    forbidAny: [
      '신용정보조회서',
      '혼인관계증명서',
      '가족관계증명서',
      '원천징수영수증',
      '소득금액증명',
      '재직증명서',
      '자격득실확인서',
      '대출정보',
      '채무보증정보',
    ],
    passNote:
      '어카운트인포 계좌 상세내역 양식과 일치합니다. (표제·조회기준·은행/계좌·잔액·합계)',
    failNote: '어카운트인포 계좌 상세내역 양식의 고정 칸·라벨과 일치하지 않습니다.',
  },
  {
    /**
     * Credit4U 신용정보조회서
     * 고정: 표제, 개설·발급, 대출정보, 채무보증정보 (단위 천원)
     */
    documentCode: 'CREDIT4U_CREDIT_REPORT',
    requireAll: ['신용정보조회서', '대출정보', '채무보증'],
    requireAny: [
      ['개설발급', '신용카드'],
      ['개설', '발급', '신용카드'],
      ['개설ㆍ발급'],
      ['개설·발급'],
    ],
    forbidAny: [
      '계좌상세내역',
      '혼인관계증명서',
      '가족관계증명서',
      '원천징수영수증',
      '소득금액증명',
      '재직증명서',
      '자격득실확인서',
      '조회기준일',
    ],
    passNote:
      'Credit4U 신용정보조회서 양식과 일치합니다. (표제·개설발급·대출·채무보증 칸)',
    failNote: 'Credit4U 신용정보조회서 양식의 고정 칸·라벨과 일치하지 않습니다.',
  },
  {
    /**
     * 소득금액증명 (홈택스)
     * 표제 글자가 띄어져 OCR이 '소득금액증명'을 못 붙이는 경우가 있어
     * 표제 문자열 단독에 의존하지 않음.
     * 고정: 국세청·종합소득세 신고현황·종합과세/수입·분리과세·결정세액·증명문·홈택스
     */
    documentCode: 'INCOME_AMOUNT',
    // 「위와같이증명」은 2쪽에 있어 1쪽 OCR만으로는 자주 빠짐 → requireAll에서 제외
    requireAll: [
      '국세청',
      '종합소득세',
      '종합과세',
      '수입금액',
      '분리과세',
      '결정세액',
    ],
    requireAny: [
      ['홈택스'],
      ['hometax'],
      ['연말정산', '지급명세서'],
      ['발급번호', '민원증명'],
      ['위와같이증명'],
      ['소득금액증명'],
    ],
    forbidAny: [
      '원천징수영수증',
      '별지제24호서식',
      '계좌상세내역',
      '신용정보조회서',
      '혼인관계증명서',
      '가족관계증명서',
      '재직증명서',
      '자격득실확인서',
      '대출정보',
      '채무보증정보',
    ],
    passNote:
      '소득금액증명 양식과 일치합니다. (국세청·종합소득세 현황·종합과세/수입·증명문·홈택스)',
    failNote: '소득금액증명 양식의 고정 칸·라벨과 일치하지 않습니다.',
  },
  {
    /**
     * 근로소득 원천징수영수증 (소득세법 시행규칙 별지 제24호)
     * 업로드: 3쪽 원본. OCR·칸 매칭은 1쪽만 (2·3쪽 버림).
     * ⑨⑯⑳ 원형 숫자는 OCR이 거의 못 읽음 → 고정 칸 라벨로 대체
     *   ⑨근무처 → 종(전)/주(현)근무지
     *   ⑳비과세 → 비과세(있으면) / 없으면 서식·영수문 축
     *   ⑯계 → 1쪽 골격(별지24·원천징수·영수)으로 충분
     */
    documentCode: 'WITHHOLDING_TAX',
    requireAll: [
      '별지제24호서식',
      '원천징수영수증',
      '근무지',
      '원천징수액',
      '소득자보관용',
    ],
    requireAny: [
      ['소득세법시행규칙'],
      ['소득세범시행규칙'], // OCR 오탈(법→범)
      ['시행규칙', '징수(보고)의무자'],
    ],
    forbidAny: [
      '종합과세',
      '위와같이증명',
      '계좌상세내역',
      '신용정보조회서',
      '혼인관계증명서',
      '가족관계증명서',
      '재직증명서',
      '자격득실확인서',
      '대출정보',
      '채무보증정보',
    ],
    passNote:
      '근로소득 원천징수영수증 양식과 일치합니다. (별지제24호·1쪽 근무지·원천징수 영수)',
    failNote: '근로소득 원천징수영수증 양식의 고정 칸·라벨과 일치하지 않습니다.',
  },
  {
    /**
     * 일반건강검진 결과통보서 (국민건강보험공단 · 건강모아)
     * docs/samples/health/checkup_general_2020·2025 기준.
     * OCR은 1쪽만 (종합소견). 표제는 연도·스캔에 따라 글자가 깨질 수 있어 requireAny.
     * 상단 수검자·검진일 칸은 전면 OCR에서 자주 빠짐 → 1차 미사용(2차 성명).
     * MVP: 일반만. 암검진·자격득실·병원 자체결과지는 forbid/불일치로 거절.
     */
    documentCode: 'HEALTH_CHECKUP',
    requireAll: [
      '건강검진종합소견',
      '판정',
      '의심질환',
      '유질환',
      '생활습관관리',
    ],
    requireAny: [
      ['일반건강검진결과통보서'],
      ['일반건강검진', '결과통보서'],
      ['결과통보서', '일반질환의심'],
      ['결과통보서', '종합소견', '유질환자'],
    ],
    forbidAny: [
      '자격득실확인서',
      '암검진결과통보서',
      '암검진결과',
      '혼인관계증명서',
      '가족관계증명서',
      '계좌상세내역',
      '신용정보조회서',
      '원천징수영수증',
      '소득금액증명',
      '재직증명서',
      '대출정보',
      '채무보증정보',
      '등기사항전부증명서',
      '등기사항전부중명서',
    ],
    passNote:
      '일반건강검진 결과통보서 양식과 일치합니다. (표제·종합소견·판정·의심/유질환)',
    failNote:
      '일반건강검진 결과통보서 양식의 고정 칸·라벨과 일치하지 않습니다.',
  },
  {
    /**
     * 등기사항전부증명서 (인터넷등기소)
     * docs/samples/real_estate — OCR은 1쪽만 (표제·고유번호·표제부).
     * 스캔본 표제 오탈: 등기→둥기, 증명→중명. 소유자·갑구는 2쪽(2차).
     * 말소사항 포함/없음 모두 동일 골격 — 1차는 양식 일치만 (제품 안내는 없는 것 권장).
     */
    documentCode: 'PROPERTY_REGISTRY',
    requireAll: ['고유번호', '표제부'],
    requireAny: [
      ['등기사항전부증명서'],
      ['등기사항전부중명서'],
      ['둥기사항전부'],
      ['등기사항전부', '말소사항'],
      ['전부증명서', '말소사항'],
      ['집합건물', '고유번호', '표제부'],
      ['건물', '고유번호', '표제부', '대지권'],
    ],
    forbidAny: [
      '자격득실확인서',
      '혼인관계증명서',
      '가족관계증명서',
      '계좌상세내역',
      '신용정보조회서',
      '원천징수영수증',
      '소득금액증명',
      '재직증명서',
      '일반건강검진결과통보서',
      '건강검진종합소견',
      '대출정보',
      '채무보증정보',
    ],
    passNote:
      '등기사항전부증명서 양식과 일치합니다. (표제·고유번호·표제부)',
    failNote:
      '등기사항전부증명서 양식의 고정 칸·라벨과 일치하지 않습니다.',
  },
];

/** 원천징수: 법정 3쪽 원본만 통과 (OCR은 1쪽만 사용) */
const WITHHOLDING_REQUIRED_PAGES = 3;

/** 혼인만: 법원행정처 OCR 깨짐 보강 — requireAll 통과 후 추가 축 */
function marriageFooterOk(normalized: string) {
  return (
    includesNorm(normalized, '전산정보') ||
    includesNorm(normalized, '전산운영') ||
    includesNorm(normalized, '법원행정') ||
    includesNorm(normalized, '범원행정') ||
    includesNorm(normalized, '진위확인') ||
    includesNorm(normalized, 'efamily') ||
    includesNorm(normalized, 'scourt')
  );
}

/**
 * 예금만: 잔액 칸 OCR 별칭 (양식 세팅 유지, 판독 깨짐만 흡수).
 * 어카운트인포 표 헤더 잔액|등록여부 — '잔액' 또는 ('잔'+옆칸 등록여부).
 * 등록여부·정지상태 단독은 잔액 칸 증거로 쓰지 않는다.
 */
function accountBalanceOk(normalized: string) {
  return (
    includesNorm(normalized, '잔액') ||
    (includesNorm(normalized, '잔') && includesNorm(normalized, '등록여부'))
  );
}

function includesNorm(haystack: string, needle: string) {
  return haystack.includes(normalizeOcrText(needle));
}

function matchOneRule(rule: LabelRule, normalized: string): FormRuleMatch {
  for (const bad of rule.forbidAny || []) {
    if (includesNorm(normalized, bad)) {
      if (
        rule.documentCode === 'MARRIAGE_RELATION_DETAIL' &&
        (bad.includes('가족관계증명') || bad.includes('가족관계중명'))
      ) {
        return {
          documentCode: rule.documentCode,
          matched: false,
          reason:
            '가족관계증명서 양식입니다. 혼인관계증명서(상세)만 제출할 수 있습니다.',
        };
      }
      if (
        rule.documentCode === 'HEALTH_CHECKUP' &&
        bad.includes('자격득실')
      ) {
        return {
          documentCode: rule.documentCode,
          matched: false,
          reason:
            '자격득실확인서 양식입니다. 일반건강검진 결과통보서만 제출할 수 있습니다.',
        };
      }
      if (
        rule.documentCode === 'HEALTH_CHECKUP' &&
        bad.includes('암검진')
      ) {
        return {
          documentCode: rule.documentCode,
          matched: false,
          reason:
            '암검진 결과 양식입니다. 일반건강검진 결과통보서만 제출할 수 있습니다.',
        };
      }
      return {
        documentCode: rule.documentCode,
        matched: false,
        reason: rule.failNote,
      };
    }
  }

  for (const need of rule.requireAll) {
    if (!includesNorm(normalized, need)) {
      return {
        documentCode: rule.documentCode,
        matched: false,
        reason: rule.failNote,
      };
    }
  }

  if (rule.requireAny?.length) {
    const anyOk = rule.requireAny.some((group) =>
      group.every((g) => includesNorm(normalized, g)),
    );
    if (!anyOk) {
      return {
        documentCode: rule.documentCode,
        matched: false,
        reason: rule.failNote,
      };
    }
  } else if (!rule.requireAll.length) {
    return {
      documentCode: rule.documentCode,
      matched: false,
      reason: rule.failNote,
    };
  }

  if (
    rule.documentCode === 'MARRIAGE_RELATION_DETAIL' &&
    !marriageFooterOk(normalized)
  ) {
    return {
      documentCode: rule.documentCode,
      matched: false,
      reason: rule.failNote,
    };
  }

  if (
    rule.documentCode === 'ACCOUNTINFO_LOOKUP' &&
    !accountBalanceOk(normalized)
  ) {
    return {
      documentCode: rule.documentCode,
      matched: false,
      reason: rule.failNote,
    };
  }

  return {
    documentCode: rule.documentCode,
    matched: true,
    reason: rule.passNote,
  };
}

const BY_CODE = Object.fromEntries(
  LABEL_RULES.map((r) => [r.documentCode, r]),
) as Record<string, LabelRule>;

export function matchAllowedFormByOcr(
  allowedCodes: string[],
  ocrText: string,
  opts?: { pageCount?: number },
): FormRuleMatch {
  const normalized = normalizeOcrText(ocrText);
  const codes = allowedCodes.filter((c) => BY_CODE[c]);
  if (!codes.length) {
    return {
      documentCode: '',
      matched: false,
      reason: '이 항목에 등록된 양식 규칙이 없습니다.',
    };
  }

  const results = codes.map((c) => matchOneRule(BY_CODE[c], normalized));
  const hit = results.find((r) => r.matched);
  if (hit) {
    if (
      hit.documentCode === 'WITHHOLDING_TAX' &&
      opts?.pageCount != null &&
      opts.pageCount !== WITHHOLDING_REQUIRED_PAGES
    ) {
      return {
        documentCode: 'WITHHOLDING_TAX',
        matched: false,
        reason: `근로소득 원천징수영수증은 ${WITHHOLDING_REQUIRED_PAGES}쪽 원본이어야 합니다. (현재 ${opts.pageCount}쪽)`,
      };
    }
    return hit;
  }

  const specific = results.find((r) => r.reason.includes('가족관계'));
  if (specific) return specific;

  return {
    documentCode: '',
    matched: false,
    reason:
      '지정된 문서와 일치하지 않습니다. 허용된 문서만 제출할 수 있습니다.',
  };
}

export function hasFormRule(documentCode: string) {
  return Boolean(BY_CODE[documentCode]);
}

export const SKIP_FORM_GATE_ITEM_CODES = new Set(['EDUCATION']);

export function shouldSkipFormGate(itemCode: string) {
  return SKIP_FORM_GATE_ITEM_CODES.has(itemCode);
}
