export const APP_NAME = '서로';
export const APP_NAME_EN = 'SEORO';

export type CoupleRoomStatus = 'WAITING_PARTNER' | 'ACTIVE' | 'INACTIVE';
export type ProductCode = 'BASIC' | 'EXTENDED';

export type ScopeSelectionStatus = 'DRAFT' | 'SUBMITTED';
export type ScopeAgreementStatus = 'PENDING' | 'AGREED' | 'INVALIDATED';

export type OrderStatus =
  | 'AWAITING_PAYMENT'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'CANCELLED'
  | 'REFUNDED';

export type PaymentStatus = 'UNPAID' | 'PAID' | 'CANCELLED' | 'REFUNDED';

export type SubmissionStatus =
  | 'NOT_SUBMITTED'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'NEEDS_REVISION'
  | 'RESUBMITTED'
  | 'VERIFIED'
  | 'UNVERIFIABLE';

export type AcquisitionMethod = 'MANUAL_UPLOAD' | 'API_IMPORT';

export type AcquisitionStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'FAILED';

/** 문서 검증 상태 — 확보 SUBMITTED 와 별개 */
export type DocumentReviewStatus =
  | 'PENDING'
  | 'DOCUMENT_TYPE_PASSED'
  | 'AI_REVIEW_PASSED'
  | 'NEEDS_REVIEW'
  | 'REJECTED';

export type DisclosureStatus = 'PENDING' | 'CONSENTED' | 'REVOKED';

export type VerificationAvailability = 'AVAILABLE' | 'LIMITED' | 'UNAVAILABLE';

export const API_PATHS = {
  health: '/api/health',
  register: '/api/auth/register',
  login: '/api/auth/login',
  me: '/api/auth/me',
  onboardingCards: '/api/onboarding/cards',
  onboardingComplete: '/api/onboarding/complete',
  onboardingNext: '/api/onboarding/next',
  coupleMe: '/api/couples/me',
  coupleCreate: '/api/couples',
  coupleJoin: '/api/couples/join',
  coupleRegenerateInvite: '/api/couples/invites/regenerate',
  verificationItems: '/api/verification-items',
  productPlans: '/api/product-plans',
  productPlansEligible: '/api/product-plans/eligible',
  scopeMe: '/api/scope/me',
  scopeSave: '/api/scope',
  scopeReset: '/api/scope/reset',
  scopeCompare: '/api/scope/compare',
  scopeApprove: '/api/scope/approve',
  ordersCurrent: '/api/orders/current',
  ordersCreate: '/api/orders',
  paymentsMockPay: '/api/payments/mock-pay',
  submissionsMe: '/api/submissions/me',
  submissionsMeItem: '/api/submissions/me/item',
  submissionsUpload: '/api/submissions/upload',
  reportsMe: '/api/reports/me',
  reportsMutual: '/api/reports/mutual',
  disclosureConsent: '/api/disclosure/consent',
  disclosureMe: '/api/disclosure/me',
  promises: '/api/promises',
  promisesVerify: '/api/promises/verify',
  diaries: '/api/diaries',
} as const;

export const SUBMISSION_STATUS_LABEL: Record<SubmissionStatus, string> = {
  NOT_SUBMITTED: '미제출',
  SUBMITTED: '제출 완료',
  UNDER_REVIEW: '검토 대기',
  NEEDS_REVISION: '보완 요청',
  RESUBMITTED: '재제출 완료',
  VERIFIED: '확인 완료',
  UNVERIFIABLE: '확인 불가',
};

export const ACQUISITION_STATUS_LABEL: Record<AcquisitionStatus, string> = {
  NOT_STARTED: '미시작',
  IN_PROGRESS: '확보 중',
  SUBMITTED: '제출 완료',
  FAILED: '확보 실패',
};

export const DOCUMENT_REVIEW_STATUS_LABEL: Record<DocumentReviewStatus, string> =
  {
    PENDING: '검사 대기',
    DOCUMENT_TYPE_PASSED: '문서 유형 확인',
    AI_REVIEW_PASSED: '검증 기준 통과',
    NEEDS_REVIEW: '추가 확인 필요',
    REJECTED: '제출 거부',
  };
