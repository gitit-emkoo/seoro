import {
  expectedIncomeTaxYear,
  type FieldExtractResult,
  type ProfileFactOut,
} from '../field-extract';
import { isMaskedPersonName, namesMatch } from '../name-match';
import type { LlmSecondPassResponse } from './types';

function formatWon(n: number) {
  return `${n.toLocaleString('ko-KR')}원`;
}

/** 원화 금액 — 콤마/점 천단위·‘원’ 제거 후 정수 */
function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return Math.round(v);
  }
  if (typeof v === 'string') {
    const t = v.trim().replace(/원/g, '').trim();
    if (!t) return null;
    // 6.926.400 (유럽식 천단위)
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) {
      const n = Number(t.replace(/\./g, '').replace(/,.*/, ''));
      return Number.isFinite(n) ? n : null;
    }
    // 6,926,400 / 6926400 / 잡문자 섞임 → 숫자만
    const digits = t.replace(/[^\d]/g, '');
    if (!digits) return null;
    const n = Number(digits);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function str(v: unknown): string | null {
  if (typeof v === 'string' && v.trim()) return v.trim();
  return null;
}

const EMPLOYER_HEADER_NOISE =
  /^(사업자등록번호|법인명|상호|소득발생처|구분|비고|근무처)$/;

function cleanEmployer(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  if (EMPLOYER_HEADER_NOISE.test(s.replace(/\s+/g, ''))) return null;
  return s;
}

function cleanOwner(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  return s.replace(/^소유자\s*/u, '').trim() || null;
}

const DOC_TITLE_NOISE =
  /신용정보조회서|계좌\s*상세내역|소득금액증명|혼인관계증명|졸업증명|등기사항|결과통보서/;

/**
 * LLM이 주민번호 마스킹·호칭을 성명에 붙이거나 문서 제목을 성명으로 넣는 경우 정리.
 * 예: "구은모(8611112******)님" → "구은모"
 */
function cleanNameOnDocument(raw: unknown): string | null {
  let s = str(raw);
  if (!s) return null;
  if (DOC_TITLE_NOISE.test(s.replace(/\s+/g, ''))) return null;
  // 괄호 안 주민번호·마스킹 제거
  s = s.replace(/\([^)]*\)/g, ' ');
  s = s.replace(/님\s*$/u, '').trim();
  // 한글 성명 토큰 우선 (2~4자)
  const hangul = s.match(/[\uac00-\ud7a3]{2,4}/);
  if (hangul) return hangul[0];
  // 마스킹 성명(손*** 등)은 그대로
  const masked = s.match(/[\uac00-\ud7a3]{1,2}\s*[*＊x×]{2,}/i);
  if (masked) return masked[0].replace(/\s+/g, '');
  return s || null;
}

function failName(note: string): FieldExtractResult {
  return {
    ok: false,
    nameMismatch: true,
    needsReview: false,
    note,
    resultSummary: null,
    resultPayload: null,
  };
}

function needsReview(note: string): FieldExtractResult {
  return {
    ok: false,
    nameMismatch: false,
    needsReview: true,
    note,
    resultSummary: null,
    resultPayload: null,
  };
}

function ok(
  summary: string,
  facts: ProfileFactOut[],
  extra: Record<string, unknown> = {},
): FieldExtractResult {
  return {
    ok: true,
    nameMismatch: false,
    needsReview: false,
    note: '내용 확인이 완료되었습니다.',
    resultSummary: summary,
    resultPayload: { ...extra, primaryValue: summary, facts },
  };
}

/**
 * LLM JSON → 기존 FieldExtractResult (보고서·verify-batch 호환)
 */
export function mapLlmResponseToExtract(
  documentCode: string,
  llm: LlmSecondPassResponse,
  userName?: string | null,
): FieldExtractResult {
  // 성명 대조는 서버가 확정 (LLM nameMatchesUser는 신뢰하지 않음)
  // 등기(PROPERTY_REGISTRY)는 예외: 가입자 성명 칸이 없음 → 갑구 최신 소유주·주소만 추출
  // 주민번호 **** 는 성명 마스킹이 아님 — clean 후 판정
  const skipApplicantNameGate = documentCode === 'PROPERTY_REGISTRY';
  const nameOn = cleanNameOnDocument(llm.nameOnDocument);
  if (userName?.trim() && !skipApplicantNameGate) {
    if (!nameOn) {
      return needsReview('서류에서 성명을 확인하지 못했습니다.');
    }
    // 성명 칸 자체가 마스킹(손*** 등)만 거절. 주민 뒷자리 * 는 허용.
    if (isMaskedPersonName(nameOn)) {
      return needsReview(
        '성명이 마스킹되어 있습니다. 성명을 공개(마스킹 해제)로 다시 발급해 제출해 주세요.',
      );
    }
    if (!namesMatch(userName, nameOn, { allowMasked: false })) {
      return failName('서류의 성명이 가입자 이름과 다릅니다.');
    }
  }
  if (llm.tamper && llm.tamper.ok === false) {
    return needsReview(
      llm.tamper.issues?.length
        ? `위변조·발급표식 확인 필요: ${llm.tamper.issues.join(', ')}`
        : '발급표식·위변조 확인이 필요합니다.',
    );
  }
  if (llm.productRules && llm.productRules.ok === false) {
    return needsReview(
      llm.productRules.issues?.length
        ? llm.productRules.issues.join(' ')
        : '제품 검증 규칙에 맞지 않습니다.',
    );
  }

  const ex = llm.extract || {};

  switch (documentCode) {
    case 'MARRIAGE_RELATION_DETAIL': {
      const status =
        str(ex.marriageStatus) ||
        (ex.hasMarriageRecord === false ? '초혼' : null);
      if (!status) {
        return needsReview('혼인 이력을 확인하지 못했습니다.');
      }
      const summary = status === '재혼' ? '재혼' : '초혼';
      return ok(summary, [
        {
          key: 'marriage',
          label: '혼인 이력',
          primaryValue: summary,
          evidenceNote: '혼인관계증명서(상세) 기준',
        },
      ]);
    }
    case 'ACCOUNTINFO_LOOKUP': {
      const total = num(ex.depositTotalWon);
      if (total == null || total < 0) {
        return needsReview('예금 합계 금액을 읽지 못했습니다. 추가 확인이 필요합니다.');
      }
      const summary = formatWon(total);
      return {
        ...ok(summary, [
          {
            key: 'deposit',
            label: '예금',
            primaryValue: summary,
            evidenceNote: '어카운트인포 계좌 상세내역 합계',
          },
        ]),
        depositTotal: total,
      };
    }
    case 'CREDIT4U_CREDIT_REPORT': {
      const loan = num(ex.loanTotalCheon) ?? 0;
      const guar = num(ex.guaranteeTotalCheon) ?? 0;
      const won = (loan + guar) * 1000;
      // noLoanOrGuarantee 만 믿고 금액을 버리지 않음 (보증 누락 방지)
      if (won <= 0 && ex.noLoanOrGuarantee === true) {
        const summary = '없음';
        return ok(summary, [
          {
            key: 'debt',
            label: '부채',
            primaryValue: summary,
            evidenceNote: '대출·채무보증 해당 내역 없음',
          },
        ]);
      }
      if (won <= 0) {
        return needsReview('대출·채무보증 금액을 읽지 못했습니다.');
      }
      const summary = formatWon(won);
      return {
        ...ok(summary, [
          {
            key: 'debt',
            label: '부채',
            primaryValue: summary,
            evidenceNote: 'Credit4U 대출·채무보증 합산',
          },
        ]),
        debtTotalCheon: loan + guar,
      };
    }
    case 'INCOME_AMOUNT': {
      const taxYear = num(ex.taxYear);
      const expectedYear = expectedIncomeTaxYear();
      if (taxYear == null) {
        return needsReview(
          `${expectedYear}년 귀속 여부를 확인하지 못했습니다. ${expectedYear}년 귀속 서류를 제출해 주세요.`,
        );
      }
      if (taxYear !== expectedYear) {
        return needsReview(
          `${expectedYear}년 귀속 서류만 인정됩니다. (제출 서류: ${taxYear}년 귀속)`,
        );
      }
      const wage = num(ex.wageAmountWon) ?? 0;
      const business = num(ex.businessAmountWon) ?? 0;
      const other = num(ex.otherAmountWon) ?? 0;
      const employerRaw = cleanEmployer(ex.employer);
      const total = wage + business + other;
      if (!total) {
        return needsReview(
          '소득금액증명에서 근로·사업 소득을 읽지 못했습니다.',
        );
      }
      // OCR field-extract 와 동일한 근무처 표시 규칙
      let employer: string;
      if (employerRaw && wage > 0) {
        employer = employerRaw;
      } else if (business > 0 && wage > 0) {
        employer = '사업과 근로소득이 모두 있습니다';
      } else if (business > 0 && !wage) {
        employer = '개인사업자';
      } else if (wage > 0 && !employerRaw) {
        return needsReview(
          '근로소득은 확인했으나 근무처(소득 발생처)를 읽지 못했습니다. 추가 확인이 필요합니다.',
        );
      } else {
        employer = employerRaw || '—';
      }
      const yearNote = `${taxYear}년 기준`;
      const summary = formatWon(total);
      const facts: ProfileFactOut[] = [
        {
          key: 'income',
          label: '연 소득 합계',
          primaryValue: summary,
          evidenceNote: yearNote,
        },
        {
          key: 'wage_income',
          label: '근로소득',
          primaryValue: wage > 0 ? formatWon(wage) : '없음',
          evidenceNote: yearNote,
        },
        {
          key: 'business_income',
          label: '사업소득',
          primaryValue: business > 0 ? formatWon(business) : '없음',
          evidenceNote: yearNote,
        },
        {
          key: 'other_income',
          label: '그외소득',
          primaryValue: other > 0 ? formatWon(other) : '없음',
          evidenceNote: yearNote,
        },
        {
          key: 'employer',
          label: '근무처',
          primaryValue: employer,
          evidenceNote: yearNote,
        },
      ];
      return ok(summary, facts, {
        taxYear,
        wageAmount: wage,
        businessAmount: business,
        otherAmount: other,
        employer,
        income: summary,
      });
    }
    case 'HEALTH_CHECKUP': {
      const judgment = str(ex.judgment) || '확인됨';
      const suspectedRaw = str(ex.suspectedDiseases);
      // 공단 체크박스 그룹 제목만 읽은 경우 → 실제 「의심 질환:」문장 미확인
      if (
        suspectedRaw &&
        /고혈압\s*[·ㆍ.]\s*당뇨병\s*[·ㆍ.]\s*이상지질혈증\s*질환의심/.test(
          suspectedRaw,
        ) &&
        !/간질환|비만/.test(suspectedRaw)
      ) {
        return needsReview(
          '건강검진 의심질환 문구를 확인하지 못했습니다. 추가 확인이 필요합니다.',
        );
      }
      const suspected = suspectedRaw || '없음';
      const existing = str(ex.existingDiseases) || '없음';
      return ok(judgment, [
        {
          key: 'health_judgment',
          label: '판정',
          primaryValue: judgment,
          evidenceNote: '일반건강검진 결과통보서 종합소견',
        },
        {
          key: 'health_suspected',
          label: '의심질환',
          primaryValue: suspected,
          evidenceNote: '일반건강검진 결과통보서 종합소견',
        },
        {
          key: 'health_existing',
          label: '유질환',
          primaryValue: existing,
          evidenceNote: '일반건강검진 결과통보서 종합소견',
        },
      ]);
    }
    case 'PROPERTY_REGISTRY': {
      const address = str(ex.address);
      const owner = cleanOwner(ex.currentOwner);
      if (!address) {
        return needsReview('부동산 소재지(주소)를 확인하지 못했습니다.');
      }
      if (!owner) {
        return needsReview('갑구의 소유자를 확인하지 못했습니다.');
      }
      // OCR과 동일: 본인≠소유자여도 통과, 결과지에만 안내
      const ownerIsUser = !!(userName && namesMatch(userName, owner));
      const ownerDisplay = ownerIsUser
        ? owner
        : `${owner} (유저 이름과 다름·확인이 필요해요)`;
      const summary = `${address} · 소유자 ${owner}`;
      return ok(
        summary,
        [
          {
            key: 'propertyAddress',
            label: '부동산 주소',
            primaryValue: address,
            evidenceNote: '등기사항전부증명서 표제부',
          },
          {
            key: 'propertyOwner',
            label: '소유자',
            primaryValue: ownerDisplay,
            evidenceNote: ownerIsUser
              ? '등기사항전부증명서 갑구 (본인)'
              : '등기사항전부증명서 갑구 · 관계는 직접 확인해 주세요',
          },
        ],
        {
          propertyAddress: address,
          propertyOwner: owner,
          ownerDisplay,
          ownerIsUser,
        },
      );
    }
    case 'GRADUATION': {
      const school = str(ex.schoolName);
      if (!school) {
        return needsReview('졸업증명서에서 학교명을 확인하지 못했습니다.');
      }
      return ok(school, [
        {
          key: 'education',
          label: '최종 학력',
          primaryValue: school,
          evidenceNote: '졸업증명서 기준 (성명·학교명)',
        },
      ]);
    }
    default:
      return needsReview('이 문서 유형의 LLM 매핑이 없습니다.');
  }
}
