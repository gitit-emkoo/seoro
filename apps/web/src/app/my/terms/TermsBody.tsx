'use client';

type Block =
  | { type: 'h1'; text: string }
  | { type: 'meta'; text: string }
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'p'; text: string }
  | { type: 'ol'; items: string[] }
  | { type: 'ul'; items: string[] }
  | { type: 'hr' };

function stripMdBold(s: string) {
  return s.replace(/\*\*/g, '').trim();
}

function cleanPlaceholders(s: string) {
  return s.replace(/\[([^\]]+)\]/g, '$1');
}

/** 가벼운 마크다운(제목·목록·문단)만 렌더 */
export function parseTermsMarkdown(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed === '---') {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('# ')) {
      blocks.push({ type: 'h1', text: stripMdBold(trimmed.slice(2)) });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      blocks.push({ type: 'h3', text: stripMdBold(trimmed.slice(4)) });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      blocks.push({ type: 'h2', text: stripMdBold(trimmed.slice(3)) });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('**') || trimmed.startsWith('시행일')) {
      blocks.push({
        type: 'meta',
        text: cleanPlaceholders(stripMdBold(trimmed)),
      });
      i += 1;
      continue;
    }

    if (/^\d+\.\s/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const t = lines[i].trim();
        if (!t) {
          i += 1;
          break;
        }
        if (!/^\d+\.\s/.test(t)) break;
        items.push(cleanPlaceholders(stripMdBold(t.replace(/^\d+\.\s/, ''))));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    if (trimmed.startsWith('- ')) {
      const items: string[] = [];
      while (i < lines.length) {
        const t = lines[i].trim();
        if (!t) {
          i += 1;
          break;
        }
        if (!t.startsWith('- ')) break;
        items.push(cleanPlaceholders(stripMdBold(t.slice(2))));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    const para: string[] = [];
    while (i < lines.length) {
      const t = lines[i].trim();
      if (!t) {
        i += 1;
        break;
      }
      if (
        t.startsWith('#') ||
        t === '---' ||
        t.startsWith('- ') ||
        /^\d+\.\s/.test(t) ||
        t.startsWith('**')
      ) {
        break;
      }
      para.push(cleanPlaceholders(stripMdBold(t)));
      i += 1;
    }
    if (para.length) {
      blocks.push({ type: 'p', text: para.join(' ') });
    }
  }

  return blocks;
}

export function TermsBody({ markdown }: { markdown: string }) {
  const blocks = parseTermsMarkdown(markdown);

  return (
    <article className="legal-doc">
      {blocks.map((b, idx) => {
        switch (b.type) {
          case 'h1':
            return (
              <h1 className="legal-doc__title" key={idx}>
                {b.text}
              </h1>
            );
          case 'meta':
            return (
              <p className="muted legal-doc__meta" key={idx}>
                {b.text}
              </p>
            );
          case 'h2':
            return (
              <h2 className="legal-doc__heading" key={idx}>
                {b.text}
              </h2>
            );
          case 'h3':
            return (
              <h3 className="legal-doc__subheading" key={idx}>
                {b.text}
              </h3>
            );
          case 'p':
            return (
              <p className="legal-doc__p" key={idx}>
                {b.text}
              </p>
            );
          case 'ol':
            return (
              <ol className="legal-doc__ol" key={idx}>
                {b.items.map((item, j) => (
                  <li key={j}>{item}</li>
                ))}
              </ol>
            );
          case 'ul':
            return (
              <ul className="legal-doc__ul" key={idx}>
                {b.items.map((item, j) => (
                  <li key={j}>{item}</li>
                ))}
              </ul>
            );
          case 'hr':
            return <hr className="legal-doc__hr" key={idx} />;
          default:
            return null;
        }
      })}
    </article>
  );
}
