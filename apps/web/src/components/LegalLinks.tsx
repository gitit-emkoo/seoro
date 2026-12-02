import Link from 'next/link';

/** Compact terms / privacy links for auth and account surfaces. */
export function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <p className={`legal-links${className ? ` ${className}` : ''}`}>
      <Link href="/my/terms">이용약관</Link>
      <span aria-hidden>·</span>
      <Link href="/my/privacy">개인정보 처리방침</Link>
    </p>
  );
}
