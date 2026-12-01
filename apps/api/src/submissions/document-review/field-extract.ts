/**
 * 2차 내용 추출 — 1차 통과 문서 OCR에서 합의 칸 값을 읽는다 (LLM 없음).
 * 성명 대조는 name-match.ts.
 */

import { normalizeOcrText } from './form-ocr';
import {
  documentHasMaskedPersonName,
  findConflictingPersonNames,
  findNameCandidates,
  isMaskedPersonName,
  namesMatch,
  userNameAppearsInOcr,
} from './name-match';

const MASKED_NAME_REJECT =
  '성명이 마스킹되어 있습니다. 성명·직장(소득 발생처)을 공개(마스킹 해제)로 다시 발급해 제출해 주세요.';

export type ProfileFactOut = {
  key: string;
  label: string;
  primaryValue: string;
  evidenceNote: string;
};

export type FieldExtractResult = {
  ok: boolean;
  /** 성명 불일치 */
  nameMismatch: boolean;
  /** 핵심 값 미추출 → 추가 확인 */
  needsReview: boolean;
  note: string;
  resultSummary: string | null;
  resultPayload: Record<string, unknown> | null;
  /** 예금 합산용 */
  depositTotal?: number;
  debtTotalCheon?: number;
};

function formatWon(n: number) {
  return `${n.toLocaleString('ko-KR')}원`;
}

/** 소득 서류 귀속연도 (예: 2025년 귀속 → 2025) */
function extractTaxYear(ocrText: string): number | null {
  const patterns = [
    /(20\d{2})\s*년\s*귀속/g,
    /귀속\s*연도[^0-9]{0,24}(20\d{2})/g,
    /\(\s*(20\d{2})\s*년\s*귀속\s*\)/g,
    // OCR: (20254 귀속) / (202510 귀속) — 연도 뒤 잡음 숫자 0~2개
    /\(?\s*(20\d{2})\d{0,2}\s*년?\s*귀속/g,
    /귀속연도\s*[:：]?\s*(20\d{2})\s*[.~～\-]/g,
    // 제목 옆 (2025년…) — 귀속 글자가 깨진 경우
    /\((20\d{2})\s*년/g,
  ];
  const found: number[] = [];
  for (const re of patterns) {
    for (const m of ocrText.matchAll(re)) {
      const y = Number(m[1]);
      if (y >= 2000 && y <= 2100) found.push(y);
    }
  }
  if (!found.length) return null;
  // 스캔 OCR이 2025→2035로 깨지는 경우가 있어, 기대 연도가 후보에 있으면 우선
  const expected = expectedIncomeTaxYear();
  if (found.includes(expected)) return expected;
  // 동일 연도 최다 득표
  const counts = new Map<number, number>();
  for (const y of found) counts.set(y, (counts.get(y) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** 귀속연도 서브 메시지 (값과 분리 — 보고서 fact-note 스타일) */
function taxYearNote(year: number | null) {
  return year ? `${year}년 기준` : '';
}

/** 소득 서류 인정 귀속연도 = 직전 연도 (2026년 → 2025) */
export function expectedIncomeTaxYear(now = new Date()) {
  return now.getFullYear() - 1;
}

/** 소득금액증명·원천: 직전 연도만 통과 */
function assertIncomeTaxYear(
  ocrText: string,
): { ok: true; year: number } | { ok: false; result: FieldExtractResult } {
  const expected = expectedIncomeTaxYear();
  const year = extractTaxYear(ocrText);
  if (year == null) {
    return {
      ok: false,
      result: needsReview(
        `${expected}년 귀속 여부를 확인하지 못했습니다. ${expected}년 귀속 서류를 제출해 주세요.`,
      ),
    };
  }
  if (year !== expected) {
    return {
      ok: false,
      result: needsReview(
        `${expected}년 귀속 서류만 인정됩니다. (제출 서류: ${year}년 귀속)`,
      ),
    };
  }
  return { ok: true, year };
}

/** 6,926,400 / 6.926.400 / 6926400 */
function parseKoreanAmount(raw: string | undefined | null): number | null {
  if (raw == null) return null;
  const t = String(raw).trim();
  if (!t) return null;
  // 유럽식 천단위 점: 6.926.400
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    const n = Number(t.replace(/\./g, ''));
    return Number.isFinite(n) ? n : null;
  }
  const cleaned = t.replace(/[^\d]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** 본문에서 급여·소득 규모 금액 후보 */
function findLikelyPayAmounts(text: string): number[] {
  const out: number[] = [];
  const patterns = [
    /\b(\d{1,3}(?:[.,]\d{3}){1,3})\b/g,
    /(\d{1,3}(?:\.\d{3}){2,})/g,
  ];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const v = parseKoreanAmount(m[1]);
      // 원천 총급여 합리 구간 (연 100만~5억)
      if (v != null && v >= 1_000_000 && v <= 500_000_000) out.push(v);
    }
  }
  return [...new Set(out)];
}

/** 합계 / 금액 라인에서 숫자 추출 */
function findAmountsNear(text: string, labelRe: RegExp): number[] {
  const lines = text.split(/\n+/);
  const out: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!labelRe.test(line) && !labelRe.test(lines[i - 1] || '')) continue;
    const nums = line.match(/\d{1,3}(?:,\d{3})+|\d{4,}/g) || [];
    for (const n of nums) {
      const v = parseKoreanAmount(n);
      if (v != null && v > 0) out.push(v);
    }
  }
  return out;
}

function extractSumLabel(text: string): number | null {
  const patterns = [
    /합\s*계\s*[:：]?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{4,})/,
    /합\s*계[^\d\n]{0,24}([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{4,})/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const v = parseKoreanAmount(m[1]);
      if (v != null && v > 0) return v;
    }
  }
  const norm = normalizeOcrText(text);
  const m2 = norm.match(/합계([0-9,]{3,})/);
  if (m2) {
    const v = parseKoreanAmount(m2[1]);
    if (v != null && v > 0) return v;
  }
  return null;
}

/** 합계 라벨 실패 시 — 계좌 잔액처럼 보이는 금액들을 합산 (어카운트인포) */
function fallbackDepositTotal(text: string): number | null {
  const labeled = extractSumLabel(text);
  if (labeled != null) return labeled;

  // "합계" 근처 줄에서 가장 큰 금액
  const lines = text.split(/\n+/);
  for (let i = 0; i < lines.length; i++) {
    if (!/합\s*계/.test(lines[i]) && !/합\s*계/.test(lines[i - 1] || '')) {
      continue;
    }
    const chunk = `${lines[i]} ${lines[i + 1] || ''}`;
    const nums = [...chunk.matchAll(/[0-9]{1,3}(?:,[0-9]{3})+|[0-9]{4,}/g)]
      .map((m) => parseKoreanAmount(m[0]))
      .filter((n): n is number => n != null && n > 0);
    if (nums.length) return Math.max(...nums);
  }

  // 잔액 칸으로 보이는 천단위 금액 합 (합계 줄이 완전히 깨진 경우)
  const balances = [...text.matchAll(/(?:^|\s)([0-9]{1,3}(?:,[0-9]{3})+)(?:\s|$)/gm)]
    .map((m) => parseKoreanAmount(m[1]))
    .filter((n): n is number => n != null && n >= 100 && n <= 5_000_000_000);
  if (balances.length >= 2) {
    const sum = balances.reduce((a, b) => a + b, 0);
    // 합계가 별도로 포함돼 중복되면 합 ≈ 2×부분합 — 가장 큰 값이 합계인 경우 우선
    const max = Math.max(...balances);
    if (max >= sum - max && max > 0) return max;
    return sum;
  }
  if (balances.length === 1) return balances[0];
  return null;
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

function needsReview(note: string, partial?: Partial<FieldExtractResult>): FieldExtractResult {
  return {
    ok: false,
    nameMismatch: false,
    needsReview: true,
    note,
    resultSummary: partial?.resultSummary ?? null,
    resultPayload: partial?.resultPayload ?? null,
    depositTotal: partial?.depositTotal,
    debtTotalCheon: partial?.debtTotalCheon,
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

function assertName(
  userName: string | null | undefined,
  ocrText: string,
  hints: RegExp[] = [],
  opts?: { allowMaskedMatch?: boolean; rejectIfMasked?: boolean },
): { ok: true; docName: string } | { ok: false; result: FieldExtractResult } {
  const allowMasked = opts?.allowMaskedMatch !== false;
  if (!userName?.trim()) {
    return {
      ok: false,
      result: needsReview('가입자 이름이 없어 성명을 대조할 수 없습니다.'),
    };
  }

  if (opts?.rejectIfMasked && documentHasMaskedPersonName(ocrText)) {
    return { ok: false, result: failName(MASKED_NAME_REJECT) };
  }

  const matchOpts = { allowMasked };
  const candidates = findNameCandidates(ocrText, hints);
  const matched = candidates.find(
    (c) => !isMaskedPersonName(c) && namesMatch(userName, c, matchOpts),
  );
  if (matched) {
    return { ok: true, docName: matched };
  }
  if (allowMasked) {
    const maskedHit = candidates.find((c) =>
      namesMatch(userName, c, matchOpts),
    );
    if (maskedHit) return { ok: true, docName: maskedHit };
  }
  if (userNameAppearsInOcr(userName, ocrText, matchOpts)) {
    return { ok: true, docName: userName.trim() };
  }

  // 힌트·호칭(님은) 등으로 뽑힌 타명이 보이면 불일치로 명확히 안내
  const conflicts = findConflictingPersonNames(userName, ocrText, {
    ...matchOpts,
    hints,
  });
  if (conflicts.length) {
    return {
      ok: false,
      result: failName('서류의 성명이 가입자 이름과 다릅니다.'),
    };
  }

  return {
    ok: false,
    result: needsReview('서류에서 성명을 확인하지 못했습니다.'),
  };
}

function extractMarriage(ocrText: string, userName?: string | null): FieldExtractResult {
  const name = assertName(userName, ocrText, [
    /신\s*청\s*인\s*[:：]?\s*([\uac00-\ud7a3]{2,4})/,
    /([\uac00-\ud7a3]{2,4})\s*\(\s*%?\s*\d{0,4}\s*\)?\s*\d{4}\s*년/,
    /([\uac00-\ud7a3]{2,4})\s*[(\uff08]?\s*\d{6}\s*[-－]/,
  ]);
  if (!name.ok) return name.result;

  const norm = normalizeOcrText(ocrText);
  const empty =
    norm.includes('기록할사항이없습니다') ||
    norm.includes('기록사항이없습니다') ||
    (norm.includes('사항이없습니다') && !norm.includes('혼인신고'));

  const value = empty ? '초혼' : '재혼';
  return ok(value, [
    {
      key: 'marriage',
      label: '혼인 이력',
      primaryValue: value,
      evidenceNote: '혼인관계증명서(상세) 기준',
    },
  ]);
}

function extractAccount(ocrText: string, userName?: string | null): FieldExtractResult {
  const name = assertName(userName, ocrText, [
    /([\uac00-\ud7a3]{2,4})\s*[\(@（]\s*\d{6}/,
    /([\uac00-\ud7a3]{2,4})\s*님/,
  ]);
  if (!name.ok) return name.result;

  const total = fallbackDepositTotal(ocrText);
  if (total == null) {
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

/** Credit4U 구간: 「해당 내역이 없습니다」 = 빈 칸 확정 (미인식과 구분) */
function creditSectionEmpty(part: string): boolean {
  const n = normalizeOcrText(part);
  return (
    n.includes('해당내역이없습니다') ||
    n.includes('해당사항이없습니다') ||
    n.includes('조회된내역이없습니다')
  );
}

/** 대출·채무보증 합(천원) — LLM 교차검증용 */
export function parseCreditDebtTotals(ocrText: string): {
  loanSumCheon: number;
  guaranteeSumCheon: number;
  loanCount: number;
  guaranteeCount: number;
  noLoan: boolean;
  noGuarantee: boolean;
} {
  const loanSectionMatch = ocrText.match(
    /대\s*출\s*정\s*보[\s\S]*?(?=채\s*무\s*보\s*증|$)/i,
  );
  const loanBlock =
    loanSectionMatch?.[0] || ocrText.split(/채무\s*보증/)[0] || ocrText;

  const guaranteePart = /채무\s*보증/.test(ocrText)
    ? ocrText.slice(ocrText.search(/채무\s*보증/))
    : '';

  const noLoan = creditSectionEmpty(loanBlock);
  const noGuarantee = creditSectionEmpty(guaranteePart) || !guaranteePart;

  // 천원 표 금액만 (10,000). 날짜 2020.01.01 등은 콤마 형식이 아니라 제외됨
  const tableAmountCheon = (block: string) =>
    [...block.matchAll(/\b(\d{1,3}(?:,\d{3})+)\b/g)]
      .map((m) => parseKoreanAmount(m[1]))
      .filter((n): n is number => n != null && n >= 1_000 && n <= 10_000_000);

  const tableNums = noLoan ? [] : tableAmountCheon(loanBlock);
  const loanSum = tableNums.reduce((a, b) => a + b, 0);
  const guaranteeAmounts = noGuarantee ? [] : tableAmountCheon(guaranteePart);
  const guaranteeSum = guaranteeAmounts.reduce((a, b) => a + b, 0);

  return {
    loanSumCheon: loanSum,
    guaranteeSumCheon: guaranteeSum,
    loanCount: tableNums.length,
    guaranteeCount: guaranteeAmounts.length,
    noLoan,
    noGuarantee,
  };
}

function extractCredit4u(ocrText: string, userName?: string | null): FieldExtractResult {
  const name = assertName(userName, ocrText);
  if (!name.ok && name.result.nameMismatch) return name.result;

  const {
    loanSumCheon: loanSum,
    guaranteeSumCheon: guaranteeSum,
    loanCount,
    guaranteeCount,
    noLoan,
    noGuarantee,
  } = parseCreditDebtTotals(ocrText);

  // 둘 다 비어 있음이 문서에 명시 → 부채 없음 (추가확인 아님)
  if (!loanSum && !guaranteeSum) {
    if (noLoan && noGuarantee) {
      const summary = '없음';
      return {
        ...ok(
          summary,
          [
            {
              key: 'debt',
              label: '부채',
              primaryValue: summary,
              evidenceNote: '대출·채무보증 해당 내역 없음',
            },
          ],
          { loanCount: 0, guaranteeCount: 0 },
        ),
        debtTotalCheon: 0,
      };
    }
    if (noLoan && !noGuarantee) {
      return needsReview(
        '채무보증 금액을 읽지 못했습니다. 추가 확인이 필요합니다.',
      );
    }
    if (!noLoan && noGuarantee) {
      return needsReview(
        '대출 금액을 읽지 못했습니다. 추가 확인이 필요합니다.',
      );
    }
    return needsReview(
      '대출·채무보증 금액을 읽지 못했습니다. 추가 확인이 필요합니다.',
    );
  }

  const totalCheon = loanSum + guaranteeSum;
  const won = totalCheon * 1000;
  const countBits: string[] = [];
  if (loanCount > 0) countBits.push(`대출 ${loanCount}건`);
  else if (noLoan) countBits.push('대출 없음');
  if (guaranteeCount > 0) countBits.push(`채무보증 ${guaranteeCount}건`);
  else if (noGuarantee) countBits.push('채무보증 없음');
  const summary = formatWon(won);
  const facts: ProfileFactOut[] = [
    {
      key: 'debt',
      label: '부채',
      primaryValue: summary,
      evidenceNote: countBits.join(' · ') || 'Credit4U 대출·채무보증 합산',
    },
  ];

  // Credit4U 헤더 성명 OCR이 약함. 타명 충돌 없고 금액 확보면 통과.
  if (!name.ok && name.result.nameMismatch) {
    return name.result;
  }
  return {
    ...ok(summary, facts, { loanCount, guaranteeCount }),
    debtTotalCheon: totalCheon,
  };
}

/** OCR 잡음 정리: | ] 등을 공백으로, 유럽식 점은 유지 */
function softenIncomeOcr(text: string) {
  return text
    .replace(/[|｜\[\]【】]/g, ' ')
    .replace(/[，]/g, ',')
    .replace(/[．]/g, '.');
}

const AMOUNT_TOKEN = String.raw`(\d{1,3}(?:[.,]\d{3}){1,3}|\d{6,9})`;

/** 종합소득세 표 행: 라벨 뒤 수입·소득 금액 쌍 (OCR 간격 넉넉히) */
function parseCategoryRevenueIncome(
  ocrText: string,
  label: RegExp,
): { revenue: number; income: number } | null {
  const text = softenIncomeOcr(ocrText);
  const re = new RegExp(
    `(?:${label.source})[^\\d]{0,80}${AMOUNT_TOKEN}[^\\d]{0,40}${AMOUNT_TOKEN}`,
    'i',
  );
  const m = text.match(re);
  if (!m?.[1] || !m?.[2]) return null;
  const revenue = parseKoreanAmount(m[1]);
  const income = parseKoreanAmount(m[2]);
  if (revenue == null || income == null) return null;
  if (revenue < 100_000 || income < 0) return null;
  if (income > revenue * 1.05) return null;
  return { revenue, income };
}

/** 법인명 꼬리 (주식회사 등) — 상호와 사이 공백 허용 */
const CORP_SUFFIX = String.raw`(?:주식회사|㈜|\(주\)|유한회사|유한책임회사)`;
const CORP_NAME = String.raw`((?:[\uac00-\ud7a3]+\s*){1,12}${CORP_SUFFIX})`;

/**
 * 연말정산(지급명세서) 근로 행 — 법인명 + 사업자번호 + 지급총액(+소득금액).
 * 임베디드: `근로소득\n케이더블유씨씨주식회사849-81-02606\n6,926,400\n2,655,840`
 * OCR: `케이더블유씨씨 주식회사 |849-81-02606  6,926,400| 2,655,840`
 */
/** 연말정산 근로 행 — 법인명·지급총액 (LLM 근무처 교차검증용 export) */
export function parseYearEndWageRow(ocrText: string): {
  employer: string | null;
  paid: number | null;
  income: number | null;
} {
  const text = softenIncomeOcr(ocrText);

  // 홈택스 임베디드: 근로소득 + 상호+사업자번호(붙여쓰기) + 금액 2개
  const embedded = text.match(
    new RegExp(
      `근\\s*로\\s*소\\s*득\\s*${CORP_NAME}\\s*(\\d{3}-\\d{2}-\\d{5})\\s*${AMOUNT_TOKEN}\\s*${AMOUNT_TOKEN}`,
    ),
  );
  if (embedded) {
    const paid = parseKoreanAmount(embedded[3]);
    const income = parseKoreanAmount(embedded[4]);
    if (paid != null && paid >= 100_000) {
      return {
        employer: embedded[1].replace(/\s+/g, ''),
        paid,
        income,
      };
    }
  }

  // 상호+사업자번호 붙여쓰기 (근로소득 라벨 없이도)
  const glued = text.match(
    new RegExp(
      `${CORP_NAME}\\s*(\\d{3}-\\d{2}-\\d{5})\\s*${AMOUNT_TOKEN}\\s*${AMOUNT_TOKEN}`,
    ),
  );
  if (glued) {
    const paid = parseKoreanAmount(glued[3]);
    const income = parseKoreanAmount(glued[4]);
    if (paid != null && paid >= 100_000) {
      return {
        employer: glued[1].replace(/\s+/g, ''),
        paid,
        income,
      };
    }
  }

  const blockMatch = text.match(/연\s*말\s*정\s*산[\s\S]{0,2800}/i);
  const block = blockMatch?.[0] || text;

  // 법인명(공백 허용) … 123-45-67890 … 지급총액 … 소득금액
  const row = block.match(
    new RegExp(
      `${CORP_NAME}[^\\uac00-\\ud7a3\\d]{0,16}(\\d{3}-\\d{2}-\\d{3,5})[^\\d]{0,24}${AMOUNT_TOKEN}[^\\d]{0,24}${AMOUNT_TOKEN}`,
    ),
  );
  if (row) {
    const employer = row[1].replace(/\s+/g, '');
    const paid = parseKoreanAmount(row[3]);
    const income = parseKoreanAmount(row[4]);
    if (paid != null && paid >= 100_000) {
      return { employer, paid, income };
    }
  }

  // 사업자번호 + 두 금액, 앞쪽에 상호
  const bizRow = block.match(
    new RegExp(
      `(\\d{3}-\\d{2}-\\d{5})[^\\d]{0,24}${AMOUNT_TOKEN}[^\\d]{0,24}${AMOUNT_TOKEN}`,
    ),
  );
  if (bizRow) {
    const idx = block.indexOf(bizRow[0]);
    const ahead = block.slice(Math.max(0, idx - 80), idx);
    const corp = ahead.match(new RegExp(`${CORP_NAME}\\s*$`));
    const paid = parseKoreanAmount(bizRow[2]);
    const income = parseKoreanAmount(bizRow[3]);
    if (paid != null && paid >= 100_000) {
      return {
        employer: corp?.[1]?.replace(/\s+/g, '') || null,
        paid,
        income,
      };
    }
  }

  // 상호(주식회사) + 큰 금액
  const soft = block.match(
    new RegExp(`${CORP_NAME}[\\s\\S]{0,48}?${AMOUNT_TOKEN}`),
  );
  if (soft) {
    const paid = parseKoreanAmount(soft[2]);
    if (paid != null && paid >= 1_000_000) {
      return { employer: soft[1].replace(/\s+/g, ''), paid, income: null };
    }
  }
  return { employer: null, paid: null, income: null };
}

/** 종합소득세 표에서 사업·근로 수입금액(열) 추정 */
function parseCombinedIncomeTable(ocrText: string): {
  business: number | null;
  wage: number | null;
} {
  const text = softenIncomeOcr(ocrText);
  // 종합소득세 신고 현황 블록 우선
  const blockMatch = text.match(
    /종합\s*소득\s*세[\s\S]{0,80}?현황[\s\S]{0,1200}/i,
  );
  const block = blockMatch?.[0] || text;

  let business =
    parseCategoryRevenueIncome(block, /사\s*업(?:소득)?/)?.revenue ?? null;
  let wage =
    parseCategoryRevenueIncome(block, /근\s*로(?:소득)?/)?.revenue ?? null;

  // 라벨 OCR 실패: 블록 안 큰 금액 쌍들 중 합계 제외하고 상위 값
  if (business == null && wage == null) {
    const pairs: number[] = [];
    const re = new RegExp(`${AMOUNT_TOKEN}`, 'g');
    for (const m of block.matchAll(re)) {
      const v = parseKoreanAmount(m[1]);
      if (v != null && v >= 500_000 && v <= 500_000_000) pairs.push(v);
    }
    const uniq = [...new Set(pairs)].sort((a, b) => b - a);
    // 합계가 있으면 보통 가장 큼 — 그다음이 사업/근로 후보
    if (uniq.length >= 3) {
      // e.g. 17M 합계, 10M 사업, 6.9M 근로
      const maybeTotal = uniq[0];
      const a = uniq[1];
      const b = uniq[2];
      if (a + b >= maybeTotal * 0.85 && a + b <= maybeTotal * 1.15) {
        business = a;
        wage = b;
      }
    }
  }

  return { business, wage };
}

function displayOrNone(n: number | null | undefined) {
  if (n == null || n <= 0) return '없음';
  return formatWon(n);
}

function extractIncomeAmount(ocrText: string, userName?: string | null): FieldExtractResult {
  const name = assertName(
    userName,
    ocrText,
    [/성\s*명[^\n]{0,8}([\uac00-\ud7a3*＊]{2,4})/],
    { allowMaskedMatch: false, rejectIfMasked: true },
  );
  if (!name.ok && name.result.nameMismatch) return name.result;

  const yearCheck = assertIncomeTaxYear(ocrText);
  if (!yearCheck.ok) return yearCheck.result;

  const yearEnd = parseYearEndWageRow(ocrText);
  const combined = parseCombinedIncomeTable(ocrText);
  const biz =
    parseCategoryRevenueIncome(ocrText, /사\s*업(?:소득)?/) ||
    (combined.business != null
      ? { revenue: combined.business, income: combined.business }
      : null);
  const wageCombined =
    parseCategoryRevenueIncome(ocrText, /근\s*로(?:소득)?/) ||
    (combined.wage != null
      ? { revenue: combined.wage, income: combined.wage }
      : null);
  const interest = parseCategoryRevenueIncome(ocrText, /이\s*자/);
  const dividend = parseCategoryRevenueIncome(ocrText, /배\s*당/);
  const pension = parseCategoryRevenueIncome(ocrText, /연\s*금/);
  const otherMisc = parseCategoryRevenueIncome(ocrText, /기\s*타/);

  const otherTotal =
    (interest?.revenue || 0) +
    (dividend?.revenue || 0) +
    (pension?.revenue || 0) +
    (otherMisc?.revenue || 0);

  // 연말정산 지급총액 우선(근로만), 없으면 종합표 근로 수입
  const wageAmount = yearEnd.paid ?? wageCombined?.revenue ?? null;
  const businessAmount = biz?.revenue ?? null;

  const hasEmployer = Boolean(yearEnd.employer);
  const hasWage = (wageAmount ?? 0) > 0;
  const hasBusiness = (businessAmount ?? 0) > 0;
  const hasOther = otherTotal > 0;
  let employer: string;
  let layout: string;
  if (hasEmployer && hasWage && !hasBusiness) {
    employer = yearEnd.employer!;
    layout = 'wage_only';
  } else if (hasEmployer && hasWage && hasBusiness) {
    // 드묾: 연말정산 직장명 + 종합 사업도 있음
    employer = yearEnd.employer!;
    layout = 'combined_with_employer';
  } else if (hasBusiness && hasWage) {
    employer = '사업과 근로소득이 모두 있습니다';
    layout = 'combined';
  } else if (hasBusiness && !hasWage) {
    employer = '개인사업자';
    layout = 'business_only';
  } else if (hasWage && hasEmployer) {
    employer = yearEnd.employer!;
    layout = 'wage_only';
  } else if (hasWage && !hasEmployer) {
    // 근로 금액은 있는데 법인명을 못 읽음 → 추가 확인 (혼합 문구로 위장하지 않음)
    return needsReview(
      '근로소득은 확인했으나 근무처(소득 발생처)를 읽지 못했습니다. 추가 확인이 필요합니다.',
    );
  } else {
    return needsReview(
      '소득금액증명에서 근로·사업 소득을 읽지 못했습니다. 추가 확인이 필요합니다.',
    );
  }

  const total =
    (wageAmount && wageAmount > 0 ? wageAmount : 0) +
    (businessAmount && businessAmount > 0 ? businessAmount : 0) +
    (hasOther ? otherTotal : 0);

  if (total <= 0) {
    return needsReview(
      '소득금액증명에서 소득 금액을 읽지 못했습니다. 추가 확인이 필요합니다.',
    );
  }

  const taxYear = yearCheck.year;
  const yearNote = taxYearNote(taxYear);
  const wageBasis = taxYear
    ? `${taxYear}년 총 지급액 기준`
    : '총 지급액 기준';
  const businessBasis = taxYear ? `${taxYear}년 매출 기준` : '매출 기준';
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
      primaryValue: displayOrNone(wageAmount),
      evidenceNote: wageBasis,
    },
    {
      key: 'business_income',
      label: '사업소득',
      primaryValue: displayOrNone(businessAmount),
      evidenceNote: businessBasis,
    },
    {
      key: 'other_income',
      label: '그외소득',
      primaryValue: displayOrNone(hasOther ? otherTotal : 0),
      evidenceNote: yearNote,
    },
    {
      key: 'employer',
      label: '근무처',
      primaryValue: employer,
      evidenceNote: yearNote,
    },
  ];

  if (!name.ok && name.result.nameMismatch) return name.result;

  return ok(summary, facts, {
    income: summary,
    employer,
    wageAmount: wageAmount ?? 0,
    businessAmount: businessAmount ?? 0,
    otherAmount: hasOther ? otherTotal : 0,
    taxYear,
    layout,
  });
}

function extractWithholding(ocrText: string, userName?: string | null): FieldExtractResult {
  // 성명 마스킹(손**)은 제출 거절 — 직장 마스킹(삼성**)은 그대로 허용
  // 대표자 성명 구간은 본인 대조에서 제외
  const nameProbe = ocrText.replace(
    /대\s*표\s*자\s*\(?\s*성\s*명\s*\)?[^\n]{0,48}/gi,
    ' ',
  );
  const name = assertName(
    userName,
    nameProbe,
    [
      /(?:⑥|6\)|소득자)[^\n]{0,48}?성\s*명[^\n]{0,16}?([\uac00-\ud7a3*＊]{2,8})/,
      /(?:⑥|6\))[^\n]{0,24}?([\uac00-\ud7a3]{2,4})/,
      /성\s*명[^\n]{0,16}?([\uac00-\ud7a3*＊]{2,8})/,
      /성\s*명[^\n]{0,8}\n?\s*([\uac00-\ud7a3]{2,4})/,
    ],
    { allowMaskedMatch: false, rejectIfMasked: true },
  );
  if (!name.ok) return name.result;

  const yearCheck = assertIncomeTaxYear(ocrText);
  if (!yearCheck.ok) return yearCheck.result;

  // ⑨ 근무처 ≈ 법인명/징수의무자 그대로 (마스킹 허용). OCR 깨진 영문 잡음은 제외
  const workplaceCandidates: string[] = [];
  const pushWp = (raw: string | undefined) => {
    if (!raw) return;
    let w = raw.replace(/\s+/g, '').replace(/[@｜|].*$/, '').replace(/\(.*$/, '');
    w = w.replace(/[^\uac00-\ud7a3A-Za-z0-9*＊()·\.]/g, '').slice(0, 40);
    if (w.length < 2) return;
    const hasKo = /[\uac00-\ud7a3]/.test(w);
    const hasMask = /[*＊]/.test(w);
    if (!hasKo && !hasMask) return;
    workplaceCandidates.push(w);
  };
  const mDuty = ocrText.match(/징수\(?보고\)?의무자\s*([^\n(]{2,40})/);
  pushWp(mDuty?.[1]);
  const corp = ocrText.match(
    /법인명\s*\(?\s*상\s*호\s*\)?\s*[:：]?\s*([^\n(]{2,40})/,
  );
  pushWp(corp?.[1]);
  const mWork = ocrText.match(
    /주\s*\(?\s*현\s*\)?\s*근무지[^\n]{0,40}?([\uac00-\ud7a3A-Za-z0-9*＊]{2,20})/,
  );
  pushWp(mWork?.[1]);
  // 마스킹 법인명 우선 (케01***** / 케이*****)
  const maskedCorp = ocrText.match(
    /([\uac00-\ud7a3]{1,4}[0-9lI|]*[*＊]{2,})/,
  );
  if (maskedCorp) pushWp(maskedCorp[1].replace(/[lI|]/g, ''));
  const workplace =
    workplaceCandidates
      .filter((w) => /[*＊]/.test(w) || /[\uac00-\ud7a3]{2,}/.test(w))
      .sort((a, b) => b.length - a.length)[0] ||
    workplaceCandidates[0] ||
    null;

  // ⑯·⑳ — 영역 OCR에서 6.926.400 형태가 자주 나옴
  const payAmounts = findLikelyPayAmounts(ocrText);
  const income16 =
    findAmountsNear(ocrText, /소득\s*계|⑯|\(16\)|총급여|급여/).find(
      (n) => n >= 1_000_000,
    ) ??
    payAmounts.sort((a, b) => b - a)[0] ??
    null;
  const nontax20 =
    findAmountsNear(ocrText, /비과세소득\s*계|⑳|비과세소/).find(
      (n) => n >= 0 && n < 50_000_000,
    ) ?? 0;

  const taxYear = extractTaxYear(ocrText);
  const yearNote = taxYearNote(taxYear);
  const facts: ProfileFactOut[] = [];
  if (workplace) {
    facts.push({
      key: 'employer',
      label: '직장',
      primaryValue: workplace,
      evidenceNote: yearNote,
    });
  }

  if (income16 != null) {
    const total = income16 + (nontax20 || 0);
    const incomeStr = formatWon(total);
    facts.unshift({
      key: 'income',
      label: '연 소득',
      primaryValue: incomeStr,
      evidenceNote: yearNote,
    });
    return ok(incomeStr, facts, {
      income: incomeStr,
      employer: workplace,
      taxYear,
    });
  }

  if (workplace) {
    return needsReview(
      '근무처는 확인했으나 소득 금액을 읽지 못했습니다. 추가 확인이 필요합니다.',
      {
        resultSummary: workplace,
        resultPayload: {
          employer: workplace,
          primaryValue: workplace,
          taxYear,
          facts,
        },
      },
    );
  }

  return needsReview(
    '원천징수영수증에서 근무처·소득 금액을 읽지 못했습니다. 추가 확인이 필요합니다.',
  );
}

/** 졸업증명서에서 학교명 — 라벨·고등교육 우선 */
function pickSchoolName(ocrText: string): string | null {
  const clean = (raw: string) => {
    const s = raw
      .replace(/\s+/g, '')
      .replace(/[^\uac00-\ud7a3A-Za-z0-9]/g, '');
    return s.length >= 2 ? s : null;
  };

  const labeled = [
    /학교\s*명\s*[:：]?\s*([^\n]{2,40})/i,
    /졸업\s*학교\s*[:：]?\s*([^\n]{2,40})/i,
    /소\s*속\s*(?:기\s*관)?\s*[:：]?\s*([^\n]{2,40})/i,
    /발급\s*기관\s*[:：]?\s*([^\n]{2,40})/i,
  ];
  for (const re of labeled) {
    const m = ocrText.match(re);
    if (!m) continue;
    const hit = m[1].match(
      /([\uac00-\ud7a3A-Za-z0-9]{2,30}(?:대학교|대학|고등학교|중학교|초등학교|학교))/,
    );
    if (hit) {
      const s = clean(hit[1]);
      if (s) return s;
    }
  }

  const tiers = [
    /([\uac00-\ud7a3A-Za-z0-9]{2,24}대학교)/g,
    /([\uac00-\ud7a3A-Za-z0-9]{2,24}대학)(?!교)/g,
    /([\uac00-\ud7a3A-Za-z0-9]{2,20}고등학교)/g,
    /([\uac00-\ud7a3A-Za-z0-9]{2,20}(?:중학교|초등학교|학교))/g,
  ];
  for (const re of tiers) {
    const matches = [...ocrText.matchAll(re)]
      .map((m) => clean(m[1]))
      .filter((s): s is string => Boolean(s))
      // 주소·문구 잡음 완화
      .filter((s) => !/증명|발급|확인|졸업장|학위/.test(s));
    if (matches.length) return matches[0];
  }
  return null;
}

function extractGraduation(ocrText: string, userName?: string | null): FieldExtractResult {
  const name = assertName(
    userName,
    ocrText,
    [
      /성\s*명\s*[:：]?\s*([\uac00-\ud7a3]{2,4})/,
      /이\s*름\s*[:：]?\s*([\uac00-\ud7a3]{2,4})/,
      /졸업생\s*[:：]?\s*([\uac00-\ud7a3]{2,4})/,
      /성\s*명\s+([\uac00-\ud7a3]{2,4})/,
    ],
    { rejectIfMasked: true, allowMaskedMatch: false },
  );
  if (!name.ok) return name.result;

  const school = pickSchoolName(ocrText);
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

/** 공단 일반건강검진 — 의심/유질환 키워드만 (수치·장문 버림) */
const HEALTH_DISEASE_TOKENS = [
  '이상지질혈증',
  '간질환',
  '고혈압',
  '당뇨병',
  '고지혈증',
  '폐결핵',
  '신장질환',
  '비만',
  '빈혈',
  '통풍',
  '갑상선',
  '우울증',
  '조기정신증',
  'B형간염',
  '요단백',
];

function cleanHealthDiseaseValue(raw: string): string | null {
  const t = raw
    .replace(/[|_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;
  if (/해당\s*사항\s*없|해당없음|없음/.test(t.replace(/\s/g, ''))) {
    return '해당없음';
  }
  const compact = t.replace(/\s/g, '');
  const hits = HEALTH_DISEASE_TOKENS.filter((k) => compact.includes(k));
  if (hits.length) return hits.join(', ');
  // 라벨 뒤 짧은 한글만 (장문 상담문 컷)
  const short = t
    .split(/[*※·]|진료|요함|관리|저하|수치/)[0]
    .replace(/[^가-힣A-Za-z0-9,\s]/g, '')
    .trim();
  if (short.length >= 2 && short.length <= 40) return short;
  return null;
}

function pickSuspectedDiseases(ocrText: string): string | null {
  const m = ocrText.match(
    /의\s*심\s*질\s*환\s*[:：]?\s*([^\n]{1,80})/,
  );
  if (!m) return null;
  return cleanHealthDiseaseValue(m[1]);
}

function pickExistingDiseases(ocrText: string): string | null {
  // '유질환자'(판정 칸)와 구분 — 유질환 박스만
  const m = ocrText.match(
    /유\s*질\s*환(?!\s*자)\s*[:：]?\s*([^\n]*)\n?\s*([^\n*]{0,40})/,
  );
  if (m) {
    const combined = `${m[1] || ''} ${m[2] || ''}`.trim();
    const v = cleanHealthDiseaseValue(combined || '해당없음');
    if (v) return v;
  }
  // OCR이 '유질환' 라벨을 깨뜨린 경우: 의심질환 이후 '해당사항없음'
  const after = (ocrText.split(/의\s*심\s*질\s*환/)[1] || '').slice(0, 500);
  if (/해당\s*사항\s*없|해당없음/.test(after)) return '해당없음';
  return null;
}

/**
 * 소프트 진위 — 공단 결과통보서 최소 골격.
 * (유질환자 문자열에 '유질환'이 포함되므로 판정 칸과 혼동하지 않음)
 */
function healthAuthenticityOk(ocrText: string): boolean {
  const n = normalizeOcrText(ocrText);
  if (n.length < 60) return false;
  const hasTitle =
    n.includes(normalizeOcrText('결과통보서')) ||
    n.includes(normalizeOcrText('일반건강검진'));
  const hasSuspected = n.includes(normalizeOcrText('의심질환'));
  const hasExistingBox =
    /유질환(?!자)/.test(n) ||
    n.includes(normalizeOcrText('해당사항없음')) ||
    n.includes(normalizeOcrText('생활습관관리'));
  const hasFooter =
    n.includes(normalizeOcrText('채용신체검사서')) ||
    n.includes(normalizeOcrText('결과통보서'));
  return hasTitle && hasSuspected && hasExistingBox && hasFooter;
}

function extractHealthCheckup(
  ocrText: string,
  userName?: string | null,
): FieldExtractResult {
  // 1차 양식 통과 후이므로 성명·소견 추출을 우선. 소프트 진위는 막지 않음.
  const name = assertName(
    userName,
    ocrText,
    [
      /수\s*검\s*자\s*성\s*명\s*[:：]?\s*([\uac00-\ud7a3]{2,4})/,
      /성\s*명\s*[:：]?\s*([\uac00-\ud7a3]{2,4})/,
      /([\uac00-\ud7a3]{2,4})\s*님(?:은|께서는|의)/,
    ],
    { rejectIfMasked: true, allowMaskedMatch: false },
  );
  if (!name.ok) return name.result;

  const suspected = pickSuspectedDiseases(ocrText);
  const existing = pickExistingDiseases(ocrText);
  if (!suspected) {
    return needsReview(
      healthAuthenticityOk(ocrText)
        ? '종합소견의 의심질환을 확인하지 못했습니다.'
        : '종합소견(의심질환)을 읽지 못했습니다. 공단(건강모아) PDF 원본인지 확인해 주세요.',
    );
  }
  if (!existing) {
    return needsReview(
      healthAuthenticityOk(ocrText)
        ? '종합소견의 유질환을 확인하지 못했습니다.'
        : '종합소견(유질환)을 읽지 못했습니다. 공단(건강모아) PDF 원본인지 확인해 주세요.',
    );
  }

  const summary = `의심질환 ${suspected} · 유질환 ${existing}`;
  return ok(
    summary,
    [
      {
        key: 'healthSuspected',
        label: '건강검진 결과 (의심질환)',
        primaryValue: suspected,
        evidenceNote: '일반건강검진 결과통보서 종합소견',
      },
      {
        key: 'healthExisting',
        label: '건강검진 결과 (유질환)',
        primaryValue: existing,
        evidenceNote: '일반건강검진 결과통보서 종합소견',
      },
    ],
    { suspectedDisease: suspected, existingDisease: existing },
  );
}

/** 등기 소프트 진위 — 추출 실패 시에만 보조 안내로 사용 */
function registryAuthenticityOk(ocrText: string): boolean {
  const n = normalizeOcrText(ocrText);
  if (n.length < 40) return false;
  const hasTitle =
    n.includes(normalizeOcrText('등기사항전부')) ||
    n.includes(normalizeOcrText('집합건물')) ||
    n.includes(normalizeOcrText('고유번호'));
  const hasGapgu =
    n.includes(normalizeOcrText('소유자')) ||
    n.includes(normalizeOcrText('갑구')) ||
    n.includes(normalizeOcrText('소유권'));
  return hasTitle || hasGapgu;
}

function cleanRegistryAddress(raw: string): string {
  return raw
    .replace(/[|_【】\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*1필지\s*/g, ' ')
    .replace(/제(\d+)충/g, '제$1층')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 표제 헤더·도로명 중 읽히는 주소 */
export function pickRegistryAddress(ocrText: string): string | null {
  // 여러 OCR 패스 중 가장 자연스러운 표제 주소 선택
  const headers = [...ocrText.matchAll(/\[\s*집합건물\s*\]\s*([^\n]{12,160})/g)]
    .map((m) => cleanRegistryAddress(m[1]))
    .filter((s) => s.length >= 12);
  if (headers.length) {
    const scored = headers
      .map((s) => ({
        s,
        score:
          (/외\s*\d*필지/.test(s) ? 4 : 0) +
          (/제\d+층|제\d+호/.test(s) ? 2 : 0) +
          (/리\s+\d/.test(s) ? 1 : 0),
      }))
      .sort((a, b) => b.score - a.score || a.s.length - b.s.length);
    return scored[0].s;
  }

  // [도로명주소] 다음 줄들에 시·군·구 + 도로명
  const roadBlock = ocrText.match(
    /\[\s*도로명주소\s*\]\s*([\s\S]{0,220}?)(?=\(|\[\s*표|대지권|전유|발행|$)/,
  );
  if (roadBlock) {
    const lines = roadBlock[1]
      .split(/\n/)
      .map((l) => cleanRegistryAddress(l))
      .filter((l) => l.length >= 4 && !/다세대|공동주택|철근|슬래브|m['′]?$/i.test(l));
    const sido = lines.find((l) =>
      /(특별시|광역시|특별자치|도)\s*[가-힣]/.test(l) ||
      /[가-힣]+(시|군|구)\s+[가-힣]/.test(l),
    );
    const road = lines.find((l) => /로|길|번길/.test(l) && l.length <= 48);
    if (sido && road) return `${sido} ${road}`.replace(/\s+/g, ' ').trim();
    if (sido) return sido;
    if (road) return road;
  }

  // 흑천로8번길 27, 에이동 302호 형태
  const roadLine = ocrText.match(
    /((?:충청|경기|강원|전라|경상|제주)?[가-힣]{1,4}(?:특별시|광역시|특별자치시|특별자치도|도)?\s*[가-힣0-9\-]+(?:시|군|구)\s+[가-힣0-9\-]*\s*[가-힣0-9]+(?:로|길|번길)\s*\d+[^\n]{0,40})/,
  );
  if (roadLine) {
    const cleaned = cleanRegistryAddress(roadLine[1]);
    if (cleaned.length >= 12) return cleaned;
  }

  // 집합건물 없이 시·군 + 동·호만 잡힌 경우
  const loose = ocrText.match(
    /((?:충청|경기|강원|전라|경상|제주)?[가-힣]{1,3}(?:특별시|광역시|특별자치시|특별자치도|도)\s+[가-힣0-9\-]+(?:시|군|구)\s+[^\n]{8,80})/,
  );
  if (loose) {
    const cleaned = cleanRegistryAddress(loose[1]);
    if (cleaned.length >= 12) return cleaned;
  }
  return null;
}

const REGISTRY_OWNER_NOISE =
  /대지|보존|이전|지분|명의|표시|변경|주소|채무|채권|갑구|을구|권리|중앙|조합|은행|근저|농업|협동|최고|설정|매매|거래|전거|공동/;

function pushRegistryOwner(out: string[], name: string | undefined | null) {
  if (!name || name.length < 2 || name.length > 4) return;
  if (REGISTRY_OWNER_NOISE.test(name)) return;
  // 기관명 조각 (합중앙회 등)
  if (/회$|사$|단$|부$/.test(name)) return;
  out.push(name);
}

function pickPreferredOwner(names: string[]): string | null {
  if (!names.length) return null;
  // 한글 성명은 보통 3글자 — 2글자(본율)보다 3~4글자(구본율) 우선
  const preferred = [...names].reverse().find((n) => n.length >= 3);
  return preferred || names[names.length - 1];
}

/**
 * 갑구 소유자 — 위(최초) → 아래(최신). 마지막 소유권 이전 성명.
 * 표시변경의 "OO의 주소"도 현 소유자 힌트.
 * 본인 성명과 달라도 통과 (주장 부동산 확인용).
 */
/** 갑구 OCR 텍스트에서 현행 소유자 성명 (LLM 교차검증용으로 export) */
export function pickLastRegistryOwner(ocrText: string): string | null {
  // 명의인표시변경: "구본율의 주소" → 최신 소유자 최우선
  const addrHints: string[] = [];
  for (const m of ocrText.matchAll(
    /([\uac00-\ud7a3]{2,4})의\s*주소/g,
  )) {
    pushRegistryOwner(addrHints, m[1]);
  }
  // OCR이 '구 본율의 주소'처럼 띄운 경우
  for (const m of ocrText.matchAll(
    /([\uac00-\ud7a3])\s+([\uac00-\ud7a3]{2})의\s*주소/g,
  )) {
    pushRegistryOwner(addrHints, `${m[1]}${m[2]}`);
  }
  const fromAddr = pickPreferredOwner(addrHints);
  if (fromAddr) return fromAddr;

  const labeled: string[] = [];
  for (const m of ocrText.matchAll(
    /소\s*유\s*자\s*[:：]?\s*([\uac00-\ud7a3]{2,4})(?=\s|[0-9(*＊]|$)/g,
  )) {
    pushRegistryOwner(labeled, m[1]);
  }
  const fromLabeled = pickPreferredOwner(labeled);
  if (fromLabeled) return fromLabeled;

  // 권리자 열: 성명 + 주민번호 (갑구만 — 을구 근저당권자 제외 위해 갑구 구간 우선)
  const gapguSlice = (() => {
    const start = ocrText.search(/갑\s*구|소유권에\s*관한/);
    const end = ocrText.search(/을\s*구|소유권\s*이외/);
    if (start >= 0) {
      return ocrText.slice(start, end > start ? end : undefined);
    }
    return ocrText;
  })();

  const withRrn: string[] = [];
  for (const m of gapguSlice.matchAll(
    /([\uac00-\ud7a3]{2,4})\s*\d{6}\s*[-－—][*＊xX×\d#※]/g,
  )) {
    pushRegistryOwner(withRrn, m[1]);
  }
  return pickPreferredOwner(withRrn);
}

function extractPropertyRegistry(
  ocrText: string,
  userName?: string | null,
): FieldExtractResult {
  // 1차 통과 후이므로 소유자·주소 추출을 우선. 소프트 진위로 먼저 끊지 않음.
  const owner = pickLastRegistryOwner(ocrText);
  const address = pickRegistryAddress(ocrText);

  if (!owner && !address) {
    return needsReview(
      registryAuthenticityOk(ocrText)
        ? '갑구 소유자·소재지를 확인하지 못했습니다.'
        : '등기 내용을 읽지 못했습니다. 인터넷등기소 발급 PDF인지 확인해 주세요.',
    );
  }
  if (!owner) {
    return needsReview('갑구의 소유자를 확인하지 못했습니다.');
  }
  if (!address) {
    return needsReview('부동산 소재지(주소)를 확인하지 못했습니다.');
  }

  // 본인 ≠ 소유자여도 검증기준 통과 — 결과지에만 확인 안내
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

export function extractFields(params: {
  documentCode: string;
  ocrText: string;
  userName?: string | null;
}): FieldExtractResult {
  const { documentCode, ocrText, userName } = params;
  switch (documentCode) {
    case 'MARRIAGE_RELATION_DETAIL':
      return extractMarriage(ocrText, userName);
    case 'ACCOUNTINFO_LOOKUP':
      return extractAccount(ocrText, userName);
    case 'CREDIT4U_CREDIT_REPORT':
      return extractCredit4u(ocrText, userName);
    case 'INCOME_AMOUNT':
      return extractIncomeAmount(ocrText, userName);
    case 'WITHHOLDING_TAX':
      return extractWithholding(ocrText, userName);
    case 'GRADUATION':
      return extractGraduation(ocrText, userName);
    case 'HEALTH_CHECKUP':
      return extractHealthCheckup(ocrText, userName);
    case 'PROPERTY_REGISTRY':
      return extractPropertyRegistry(ocrText, userName);
    default:
      return needsReview('이 문서 유형의 내용 추출 규칙이 아직 없습니다.');
  }
}

/** 예금 여러 장 합산 */
export function mergeDepositExtractions(
  parts: FieldExtractResult[],
): FieldExtractResult {
  if (parts.some((p) => p.nameMismatch)) {
    return failName('서류의 성명이 가입자 이름과 다릅니다.');
  }
  if (parts.some((p) => !p.ok && p.needsReview && p.depositTotal == null)) {
    return needsReview('예금 합계를 모두 읽지 못했습니다. 추가 확인이 필요합니다.');
  }
  const total = parts.reduce((a, p) => a + (p.depositTotal || 0), 0);
  if (!total) return needsReview('예금 합계를 읽지 못했습니다. 추가 확인이 필요합니다.');
  const summary = formatWon(total);
  return {
    ...ok(summary, [
      {
        key: 'deposit',
        label: '예금',
        primaryValue: summary,
        evidenceNote: `어카운트인포 계좌 상세내역 합계 (${parts.length}건 합산)`,
      },
    ]),
    depositTotal: total,
  };
}
