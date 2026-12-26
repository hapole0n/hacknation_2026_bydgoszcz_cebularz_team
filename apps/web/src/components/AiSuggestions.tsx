import { useTranslation } from 'react-i18next';
import type { EvidenceDto } from '@/api/types';
import { shortAddress } from '@/lib/format';

/** What the optional language model thinks the context of an address is. Marked, dashed, and never part of the score. */
export function AiSuggestions({ evidence }: { evidence: EvidenceDto }) {
  const { t } = useTranslation();
  const list = evidence.metaJson.aiSuggestions ?? [];
  if (list.length === 0) return null;
  return (
    <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0 text-[12px]">
      {list.map((s) => (
        <li key={`${s.address}:${s.contextType}`}>
          <span className="border border-dashed border-shadow px-1.5 py-0.5 font-semibold">{t('evidence.aiSuggestion', { type: t(`contextTypes.${s.contextType}`, { defaultValue: s.contextType }) })}</span>{' '}
          <span className="text-sub">
            {shortAddress(s.address)}, {s.model}; {t('evidence.aiHint')}
          </span>
        </li>
      ))}
    </ul>
  );
}
