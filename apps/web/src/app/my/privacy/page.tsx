import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TermsPageClient } from '../terms/TermsPageClient';

export default function PrivacyPage() {
  const markdown = readFileSync(
    join(process.cwd(), 'src/content/privacy-policy.txt'),
    'utf8',
  );
  return <TermsPageClient markdown={markdown} />;
}
