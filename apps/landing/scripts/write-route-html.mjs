import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const distDir = join(root, 'dist')
const siteUrl = (process.env.VITE_SITE_URL || 'https://seoro.pages.dev').replace(/\/$/, '')

const routes = [
  {
    file: 'contact/index.html',
    title: '고객문의 | SEORO',
    description:
      'SEORO 이용 중 궁금한 점이나 요청 사항을 남겨 주세요. 영업일 기준 순차적으로 답변드립니다.',
    path: '/contact',
    image: '/images/og-contact.png',
    width: '1200',
    height: '630',
    alt: 'SEORO 고객문의',
  },
  {
    file: 'terms/index.html',
    title: '이용약관 | SEORO',
    description: '서로(SEORO) 서비스 이용약관을 확인하세요.',
    path: '/terms',
    image: '/images/og.png',
    width: '880',
    height: '503',
    alt: 'SEORO 이용약관',
  },
  {
    file: 'privacy/index.html',
    title: '개인정보처리방침 | SEORO',
    description: '서로(SEORO) 개인정보 처리방침을 확인하세요.',
    path: '/privacy',
    image: '/images/og.png',
    width: '880',
    height: '503',
    alt: 'SEORO 개인정보처리방침',
  },
  {
    file: '404.html',
    title: '페이지를 찾을 수 없습니다 | SEORO',
    description: '요청하신 페이지를 찾을 수 없습니다.',
    path: '/',
    image: '/images/og.png',
    width: '880',
    height: '503',
    alt: 'SEORO',
  },
]

function replaceTag(html, attr, value, { name = false } = {}) {
  const prop = name ? 'name' : 'property'
  const re = new RegExp(
    `<meta\\s+${prop}="${attr}"\\s+content="[^"]*"\\s*/?>`,
    'i',
  )
  return html.replace(re, `<meta ${prop}="${attr}" content="${value}" />`)
}

function applySeo(html, route) {
  const url = `${siteUrl}${route.path}`
  const image = `${siteUrl}${route.image}`

  let next = html
  next = next.replace(/<title>[^<]*<\/title>/i, `<title>${route.title}</title>`)
  next = next.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${url}" />`,
  )
  next = replaceTag(next, 'description', route.description, { name: true })
  next = replaceTag(next, 'og:title', route.title)
  next = replaceTag(next, 'og:description', route.description)
  next = replaceTag(next, 'og:url', url)
  next = replaceTag(next, 'og:image', image)
  next = replaceTag(next, 'og:image:secure_url', image)
  next = replaceTag(next, 'og:image:width', route.width)
  next = replaceTag(next, 'og:image:height', route.height)
  next = replaceTag(next, 'og:image:alt', route.alt)
  next = replaceTag(next, 'twitter:title', route.title, { name: true })
  next = replaceTag(next, 'twitter:description', route.description, { name: true })
  next = replaceTag(next, 'twitter:image', image, { name: true })
  next = replaceTag(next, 'twitter:image:alt', route.alt, { name: true })
  return next
}

const indexHtml = readFileSync(join(distDir, 'index.html'), 'utf8')

for (const route of routes) {
  const out = join(distDir, route.file)
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, applySeo(indexHtml, route), 'utf8')
  console.log(`wrote ${route.file}`)
}

// Ensure contact OG image exists in dist (copied from public by Vite already if present).
const contactOg = join(distDir, 'images', 'og-contact.png')
try {
  readFileSync(contactOg)
} catch {
  copyFileSync(join(distDir, 'images', 'og.png'), contactOg)
  console.log('fallback: copied og.png -> og-contact.png')
}
