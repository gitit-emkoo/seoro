export type ProfileFact = {
  key: string;
  label: string;
  primaryValue: string | null;
  evidenceNote: string | null;
};

export type ProfileSection = {
  code: string;
  title: string;
  status: string;
  documentReviewStatus: string | null;
  facts: ProfileFact[];
  verifiedAt: string | null;
};

type ResultPayload = {
  primaryValue?: string | null;
  evidenceNote?: string | null;
  facts?: Array<{
    key?: string;
    label?: string;
    primaryValue?: string | null;
    evidenceNote?: string | null;
  }>;
};

type SubmissionLike = {
  status: string;
  submittedAt: Date | null;
  verificationItem: {
    code: string;
    title: string;
    documentLabel: string | null;
    requiredDocumentType: string | null;
  };
  verification: {
    resultSummary: string | null;
    resultPayload: unknown;
    revisionRequest: string | null;
    unverifiableReason: string | null;
    documentReviewStatus?: string | null;
    reviewDecisionNote?: string | null;
    detectedDocumentType?: string | null;
    verifiedAt: Date | null;
  } | null;
};

function defaultEvidence(item: SubmissionLike['verificationItem']) {
  const doc = item.documentLabel || item.requiredDocumentType;
  return doc ? `${doc} 자료 확인` : '공식 증빙 자료 확인';
}

function reviewLabel(reviewStatus: string | null | undefined) {
  switch (reviewStatus) {
    case 'AI_REVIEW_PASSED':
      return '검증 기준 통과';
    case 'DOCUMENT_TYPE_PASSED':
      return '문서 유형 확인';
    case 'NEEDS_REVIEW':
      return '추가 확인 필요';
    case 'REJECTED':
      return '확인 불가';
    case 'PENDING':
      return '검사 대기';
    default:
      return null;
  }
}

function parsePayload(raw: unknown): ResultPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as ResultPayload;
}

function factsFromPayload(
  item: SubmissionLike['verificationItem'],
  payload: ResultPayload | null,
  fallbackPrimary: string | null,
  fallbackEvidence: string | null,
): ProfileFact[] {
  if (payload?.facts?.length) {
    const taxYear = (payload as ResultPayload & { taxYear?: number }).taxYear;
    return payload.facts.map((f, i) => {
      let primary = f.primaryValue ?? null;
      let evidence = (f.evidenceNote || '').trim() || null;

      // 레거시: 값에 붙인 (2025년 기준)/(대출 N건) → 서브 메시지로 분리
      if (primary) {
        const inline = primary.match(
          /^(.*?)\s*\(([^)]*(?:년 기준|대출|채무보증)[^)]*)\)\s*$/,
        );
        if (inline) {
          primary = inline[1].trim();
          evidence = evidence || inline[2].trim();
        }
      }

      if (
        item.code === 'INCOME_JOB' &&
        (f.key === 'income' ||
          f.key === 'employer' ||
          f.key === 'wage_income' ||
          f.key === 'business_income' ||
          f.key === 'other_income')
      ) {
        let label = f.label || item.title;
        if (f.key === 'employer' && (!f.label || f.label === '직장')) {
          label = '근무처';
        }
        // 근무처는 영역 분리·연도 없이 값만. 소득 칸은 라벨에 연도 인라인.
        if (f.key === 'employer') {
          return {
            key: f.key,
            label: '근무처',
            primaryValue: primary,
            evidenceNote: null,
          };
        }
        const yearNum =
          evidence?.match(/(20\d{2})\s*년/)?.[1] ||
          (taxYear != null ? String(taxYear) : null);
        // 근로=총지급액, 사업=매출 — '기준' 한 번만. 연 소득은 합계임을 명시
        let paren: string | null = null;
        if (f.key === 'income') {
          label = '연 소득 합계';
          paren = yearNum ? `${yearNum}년 기준` : null;
        } else if (f.key === 'wage_income') {
          paren = yearNum ? `${yearNum}년 총 지급액 기준` : '총 지급액 기준';
        } else if (f.key === 'business_income') {
          paren = yearNum ? `${yearNum}년 매출 기준` : '매출 기준';
        } else if (yearNum) {
          paren = `${yearNum}년 기준`;
        }
        if (paren && !/\(\s*\d{4}\s*년/.test(label) && !label.includes(paren)) {
          label = `${label} (${paren})`;
        }
        return {
          key: f.key || `${item.code}_${i}`,
          label,
          primaryValue: primary,
          evidenceNote: null,
        };
      }

      if (item.code === 'ASSETS_DEBT' && f.key === 'debt') {
        const loanCount = (payload as ResultPayload & { loanCount?: number })
          .loanCount;
        if (!evidence && loanCount != null && loanCount > 0) {
          evidence = `대출 ${loanCount}건`;
        }
      }

      let label = f.label || item.title;
      if (item.code === 'HEALTH') {
        if (f.key === 'healthSuspected') {
          label = '건강검진 결과 (의심질환)';
        } else if (f.key === 'healthExisting') {
          label = '건강검진 결과 (유질환)';
        }
      }

      if (item.code === 'REAL_ESTATE') {
        if (f.key === 'propertyAddress') {
          label = '부동산 주소';
          // 주소는 값만 — 증거 문구로 지저분하지 않게
          return {
            key: f.key,
            label,
            primaryValue: primary,
            evidenceNote: null,
          };
        }
        if (f.key === 'propertyOwner') {
          label = '소유자';
          // "이름과 다름·확인이 필요해요"는 primaryValue에 포함
          return {
            key: f.key,
            label,
            primaryValue: primary,
            evidenceNote: null,
          };
        }
        if (f.key === 'realEstate') {
          label = '부동산';
        }
      }

      return {
        key: f.key || `${item.code}_${i}`,
        label,
        primaryValue: primary,
        evidenceNote: evidence || fallbackEvidence,
      };
    });
  }

  if (item.code === 'INCOME_JOB' && payload) {
    const income = (payload as ResultPayload & {
      income?: string;
      employer?: string;
      taxYear?: number;
    }).income;
    const employer = (payload as ResultPayload & {
      income?: string;
      employer?: string;
      taxYear?: number;
    }).employer;
    const taxYear = (payload as ResultPayload & { taxYear?: number }).taxYear;
    const yearNote = taxYear != null ? `${taxYear}년 기준` : null;
    const stripInline = (v: string) =>
      v.replace(/\s*\((?:[^)]*년 기준|대출[^)]*|채무보증[^)]*)\)\s*$/, '').trim();
    if (income || employer) {
      const rows: ProfileFact[] = [];
      if (income) {
        rows.push({
          key: 'income',
          label: yearNote ? `연 소득 합계 (${yearNote})` : '연 소득 합계',
          primaryValue: stripInline(income),
          evidenceNote: null,
        });
      }
      if (employer) {
        rows.push({
          key: 'employer',
          label: '근무처',
          primaryValue: stripInline(employer),
          evidenceNote: null,
        });
      }
      return rows;
    }
  }

  return [
    {
      key: item.code.toLowerCase(),
      label: item.title,
      primaryValue: payload?.primaryValue ?? fallbackPrimary,
      evidenceNote: payload?.evidenceNote ?? fallbackEvidence,
    },
  ];
}

export function buildProfileSections(
  submissions: SubmissionLike[],
): ProfileSection[] {
  return submissions.map((s) => {
    const item = s.verificationItem;
    const payload = parsePayload(s.verification?.resultPayload);
    const evidence = defaultEvidence(item);
    const reviewStatus = s.verification?.documentReviewStatus ?? null;
    const reviewPassed = reviewStatus === 'AI_REVIEW_PASSED';
    const doc = item.documentLabel || item.requiredDocumentType || '공식 증빙';

    let fallbackPrimary: string | null = null;
    let fallbackEvidence: string | null = evidence;

    if (reviewPassed) {
      fallbackPrimary =
        s.verification?.resultSummary ?? reviewLabel(reviewStatus);
      fallbackEvidence = evidence;
    } else if (reviewStatus === 'NEEDS_REVIEW') {
      fallbackPrimary = '추가 확인 필요';
      fallbackEvidence =
        s.verification?.reviewDecisionNote ||
        s.verification?.revisionRequest ||
        `${doc} 기준으로 추가 확인 중`;
    } else if (reviewStatus === 'REJECTED') {
      fallbackPrimary = '확인 불가';
      fallbackEvidence =
        s.verification?.reviewDecisionNote ||
        s.verification?.unverifiableReason ||
        evidence;
    } else if (s.status === 'NEEDS_REVISION') {
      fallbackPrimary = '보완 필요';
      fallbackEvidence = s.verification?.revisionRequest || evidence;
    } else if (s.status === 'UNVERIFIABLE') {
      fallbackPrimary = '확인 불가';
      fallbackEvidence = s.verification?.unverifiableReason || evidence;
    } else if (
      s.status === 'SUBMITTED' ||
      s.status === 'RESUBMITTED' ||
      s.status === 'UNDER_REVIEW'
    ) {
      // 확보만 된 상태 — 검증 통과로 표시하지 않음
      fallbackPrimary = reviewLabel(reviewStatus) || '확인 중';
      fallbackEvidence = `${doc} 기준으로 확인 예정`;
    } else if (s.status === 'NOT_SUBMITTED') {
      fallbackPrimary = '미제출';
      fallbackEvidence = `${doc} 기준으로 확인 예정`;
    } else if (s.status === 'VERIFIED' && !reviewStatus) {
      // 레거시 admin VERIFIED
      fallbackPrimary = s.verification?.resultSummary ?? '확인 완료';
    }

    const facts = factsFromPayload(
      item,
      payload,
      fallbackPrimary,
      fallbackEvidence,
    );
    const verifiedAt = s.verification?.verifiedAt?.toISOString() ?? null;

    // 업로드는 소득/근무처 하나지만 보고서에서는 소득·근무처 영역 분리
    if (item.code === 'INCOME_JOB') {
      const incomeFacts = facts.filter((f) => f.key !== 'employer');
      const workFacts = facts.filter((f) => f.key === 'employer');
      const out: ProfileSection[] = [
        {
          code: 'INCOME_JOB',
          title: '소득',
          status: s.status,
          documentReviewStatus: reviewStatus,
          facts: incomeFacts.length ? incomeFacts : facts,
          verifiedAt,
        },
      ];
      if (workFacts.length) {
        out.push({
          code: 'INCOME_JOB_WORKPLACE',
          title: '근무처',
          status: s.status,
          documentReviewStatus: reviewStatus,
          facts: workFacts,
          verifiedAt,
        });
      }
      return out;
    }

    return {
      code: item.code,
      title: item.title,
      status: s.status,
      documentReviewStatus: reviewStatus,
      facts,
      verifiedAt,
    };
  }).flat();
}

/** 뱃지 집계에서 제외 — 중복 집계 */
const DEFERRED_PROFILE_CODES = new Set([
  'INCOME_JOB_WORKPLACE', // 소득과 동일 제출 — 뱃지는 INCOME_JOB만 집계
]);

export function profileBadge(sections: ProfileSection[]) {
  const active = sections.filter((s) => !DEFERRED_PROFILE_CODES.has(s.code));
  if (!active.length) return '미완료';
  if (active.every((s) => s.documentReviewStatus === 'AI_REVIEW_PASSED')) {
    return '검증 완료';
  }
  if (active.some((s) => s.documentReviewStatus === 'NEEDS_REVIEW')) {
    return '추가 확인';
  }
  if (active.every((s) => s.status !== 'NOT_SUBMITTED')) return '검토 중';
  return '진행 중';
}

export function profileAsOf(submissions: SubmissionLike[]) {
  const dates = submissions
    .map((s) => s.verification?.verifiedAt || s.submittedAt)
    .filter((d): d is Date => Boolean(d))
    .map((d) => d.getTime());
  if (!dates.length) return null;
  return new Date(Math.max(...dates)).toISOString();
}
