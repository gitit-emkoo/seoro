import { BUSINESS_INFO } from '@/lib/business-info';

export function BusinessInfo({ className = '' }: { className?: string }) {
  return (
    <section className={`biz-info${className ? ` ${className}` : ''}`} aria-label="사업자 정보">
      <p className="biz-info__label">사업자 정보</p>
      <ul className="biz-info__list">
        <li>상호 {BUSINESS_INFO.tradeName}</li>
        <li>대표 {BUSINESS_INFO.representative}</li>
        <li>{BUSINESS_INFO.address}</li>
        <li>
          이메일{' '}
          <a href={`mailto:${BUSINESS_INFO.email}`}>{BUSINESS_INFO.email}</a>
        </li>
        <li>
          전화{' '}
          <a href={`tel:${BUSINESS_INFO.phoneTel}`}>{BUSINESS_INFO.phone}</a>
        </li>
        <li>사업자등록번호 {BUSINESS_INFO.businessNumber}</li>
        <li>통신판매업 신고번호 {BUSINESS_INFO.mailOrderNumber}</li>
        <li>
          개인정보보호책임자 {BUSINESS_INFO.privacyOfficer} (
          <a href={`mailto:${BUSINESS_INFO.email}`}>{BUSINESS_INFO.email}</a>)
        </li>
      </ul>
      <p className="biz-info__copy">
        © {new Date().getFullYear()} SEORO. All rights reserved.
      </p>
    </section>
  );
}
