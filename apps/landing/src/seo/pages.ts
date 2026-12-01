export type SeoPage = {
  path: string
  title: string
  description: string
  imagePath: string
  imageWidth: number
  imageHeight: number
  imageAlt: string
}

export const HOME_SEO: SeoPage = {
  path: '/',
  title: 'SEORO — 결혼 결심전, 서로를 위해',
  description: '중요한 사실을 공유하고, 더 깊은 관계를 시작하는 방법.',
  imagePath: '/images/og.png',
  imageWidth: 880,
  imageHeight: 503,
  imageAlt: 'SEORO — 결혼 결심전, 서로를 위해',
}

export const ROUTE_SEO = {
  contact: {
    path: '/contact',
    title: '고객문의 | SEORO',
    description:
      'SEORO 이용 중 궁금한 점이나 요청 사항을 남겨 주세요. 영업일 기준 순차적으로 답변드립니다.',
    imagePath: '/images/og-contact.png',
    imageWidth: 1200,
    imageHeight: 630,
    imageAlt: 'SEORO 고객문의',
  },
  terms: {
    path: '/terms',
    title: '이용약관 | SEORO',
    description: '서로(SEORO) 서비스 이용약관을 확인하세요.',
    imagePath: '/images/og.png',
    imageWidth: 880,
    imageHeight: 503,
    imageAlt: 'SEORO 이용약관',
  },
  privacy: {
    path: '/privacy',
    title: '개인정보처리방침 | SEORO',
    description: '서로(SEORO) 개인정보 처리방침을 확인하세요.',
    imagePath: '/images/og.png',
    imageWidth: 880,
    imageHeight: 503,
    imageAlt: 'SEORO 개인정보처리방침',
  },
} as const satisfies Record<string, SeoPage>
