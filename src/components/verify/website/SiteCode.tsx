import { CopyButton } from '@/components/ui/CopyButton';
import { fillCopy, type VerifyWebsiteCopy } from '@/i18n/verifyWebsite';

/** Where this account's code goes, and the code. */
export function SiteCode({ t, website, code }: { t: VerifyWebsiteCopy; website: string; code: string }) {
  return (
    <>
      <p className="vwg__body">{fillCopy(t.codeBody, { site: website })}</p>
      <div className="vwg__code-row">
        <code className="vwg__code" aria-label={t.codeValue}>{code}</code>
        <CopyButton value={code} kind="value" className="vwg__btn" lang={t.lang} />
      </div>
    </>
  );
}
