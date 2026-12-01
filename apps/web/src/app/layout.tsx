import type { Metadata } from 'next';
import { Manrope, Noto_Sans_KR } from 'next/font/google';
import { APP_NAME } from '@seoro/shared';
import './globals.css';

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-latin',
  display: 'swap',
});

const notoSansKr = Noto_Sans_KR({
  subsets: ['latin'],
  weight: ['500', '600', '700', '900'],
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: APP_NAME,
  description: '중요한 관계일수록 분명하게 확인하고, 합의한 내용을 기록·인증해 보관합니다.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className={`${notoSansKr.variable} ${manrope.variable}`}>{children}</body>
    </html>
  );
}
