import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TermsPageClient } from './TermsPageClient';

export default function TermsPage() {
  const markdown = readFileSync(
    join(process.cwd(), 'src/content/terms-of-service.txt'),
    'utf8',
  );
  return <TermsPageClient markdown={markdown} />;
}
