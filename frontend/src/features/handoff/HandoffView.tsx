import React, { useEffect, useRef, useState } from 'react';
import { useParams,useLocation,Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { api, API_BASE } from '../../services/api';
// TODO: Native-speaker review of the new Kannada assisted-filing strings before rollout.
interface HandoffViewProps {
    handoffPackage?: any;
    channel?: any;
    phoneChannel?: any;
    isProduction?: boolean;
}
const safeHttps = (value: unknown) => { try {
    if (typeof value !== 'string' || /\s/.test(value)) return '';
    const u = new URL(String(value));
    return u.protocol === 'https:' && !u.username && !u.password ? value : '';
}
catch {
    return '';
} };
const canSharePhoto = (photo: File) => {
    try { return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [photo] }); } catch { return false; }
};
const safeEndpoint = (pkg: any, text = ''): string => {
    const endpoint = pkg?.channelUrl || pkg?.channelEndpoint || '';
    // One-tap WhatsApp filing: open the official number with the complaint typed in; the citizen presses Send.
    if (pkg?.method === 'whatsapp')
        return /^https:\/\/wa\.me\/[0-9]{10,15}$/.test(endpoint) ? `${endpoint}?text=${encodeURIComponent(text)}` : '';
    if (pkg?.method === 'phone')
        return /^tel:\+?[0-9]{3,15}$/.test(endpoint) ? endpoint : '';
    if (pkg?.method === 'email')
        return /^mailto:[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(endpoint) ? endpoint : '';
    return safeHttps(endpoint);
};
const shareLinkClass = 'inline-flex items-center justify-center font-medium rounded px-4 py-2 text-sm bg-[#E1DFDD] text-[#242424] hover:bg-[#D2D0CE] focus:outline-none focus:ring-2 focus:ring-[#0078D4]';
// X weights most scripts (Latin, Kannada) as 1 and others such as emoji as 2, out of 280.
const xWeight = (ch: string) => { const c = ch.codePointAt(0)!; return c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2; };
// shortcut: when cutting, URLs count at full length (X counts 23), so a short link near the end could slightly overrun; fix if users report it. no official @-tags until verified handles exist in /authority-data.
export const xPostText = (text: string) => {
    const chars = [...text];
    const urls = text.match(/https?:\/\/\S+/g) || []; // X counts every link as 23
    if ([...text.replace(/https?:\/\/\S+/g, '')].reduce((w, c) => w + xWeight(c), 0) + 23 * urls.length <= 280) return text;
    let used = 0, out = '';
    for (const ch of chars) { if (used + xWeight(ch) > 278) break; used += xWeight(ch); out += ch; } // 278 leaves room for '…' (weight 2)
    return out + '…';
};
export const HandoffView: React.FC<HandoffViewProps> = ({ handoffPackage, phoneChannel, isProduction }) => {
    const { id } = useParams<{
        id: string;
    }>();
    const { t, i18n } = useTranslation();
    const search=new URLSearchParams(useLocation().search),followUp=search.get('purpose')==='follow_up',includeSupport=search.get('includeSupport')==='true';
    const lang = i18n.language.startsWith('kn') ? 'kn' : 'en';
    const [data, setData] = useState<any>(null), [selected, setSelected] = useState(''), [retry, setRetry] = useState(0);
    const [loading, setLoading] = useState(Boolean(id)), [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
    const [fallback, setFallback] = useState(false), [copyMessage, setCopyMessage] = useState(''), [blocked, setBlocked] = useState(false), [short, setShort] = useState(false), [reminder, setReminder] = useState(false);
    const [returnPrompt, setReturnPrompt] = useState(false), [filed, setFiled] = useState(false), [reference, setReference] = useState('');
    const [nativeUrl, setNativeUrl] = useState('');
    const [photo, setPhoto] = useState<File | null>(null), [photoError, setPhotoError] = useState(false), [photoRetry, setPhotoRetry] = useState(0);
    const [directoryRegion,setDirectoryRegion]=useState('');
    const context = `${id || ''}:${lang}:${selected}:${directoryRegion}:${followUp}:${includeSupport}`, current = useRef(context);
    current.current = context;
    const opened = useRef(''), left = useRef(false), eventKey = useRef(''), linkProblemKey = useRef(''), loadedContext = useRef(''), textBox = useRef<HTMLTextAreaElement>(null);
    useEffect(() => { eventKey.current = ''; }, [reminder]);
    useEffect(() => { setSelected(''); setDirectoryRegion(''); }, [id]);
    useEffect(() => {
        if (!id)
            return;
        const abort = new AbortController();
        setLoading(true);
        setBusy(false);
        setData(null);
        setError('');
        setMessage('');
        setCopyMessage('');
        setFallback(false);
        setBlocked(false);
        setReturnPrompt(false);
        setFiled(false);
        setPhoto(null);
        setNativeUrl('');
        opened.current = '';
        eventKey.current = '';
        linkProblemKey.current = '';
        left.current = false;
        (followUp ? api.getHandoff(id,selected||undefined,lang,abort.signal,directoryRegion||undefined,'follow_up',includeSupport) : directoryRegion ? api.getHandoff(id, selected || undefined, lang, abort.signal, directoryRegion) : api.getHandoff(id, selected || undefined, lang, abort.signal)).then(res => { if (!abort.signal.aborted && current.current === context) {
            loadedContext.current = context;
            opened.current = res.data?.handoffOpened ? context : '';
            setData(res.data);
            setFiled(res.data?.complaintStatus === 'FILED_BY_CITIZEN');
            setReference(res.data?.officialReference || '');
            setReminder(res.data?.reminderOptIn === true);
            const packageText = res.data?.handoffPackage;
            setShort(Boolean(packageText?.shortText && packageText.shortText !== packageText.fullText));
        } })
            .catch(() => { if (!abort.signal.aborted)
            setError(t('handoff.loadFailed')); }).finally(() => { if (!abort.signal.aborted)
            setLoading(false); });
        return () => abort.abort();
    }, [id, selected, lang, retry, directoryRegion,followUp,includeSupport]);
    // Actual routes accept only server packages; no session-storage verification flags.
    const production = isProduction ?? import.meta.env.PROD;
    const rawPackage = (loadedContext.current === context ? data?.handoffPackage : null) || (!id ? handoffPackage : null);
    const pkg = production && rawPackage?.demoData ? null : rawPackage;
    const channels: any[] = loadedContext.current === context ? (data?.channels || []).filter((item: any) => !production || !item.demoData) : [];
    const text = (!pkg?.formText && short && pkg?.shortText ? pkg.shortText : (pkg?.formText || pkg?.fullText)) || '';
    const url = safeEndpoint(pkg, text);
    const exceedsLimit = Boolean(pkg?.channelId && pkg?.maxChars && pkg?.shortTextFitsLimit === false);
    const identityVerified = pkg?.identityStatus === 'VERIFIED';
    const canOpen = Boolean(url && !loading && identityVerified && pkg?.canOpen === true);
    const phone = !id && phoneChannel?.identityStatus === 'VERIFIED' && phoneChannel?.canOpen === true && (!production || !phoneChannel?.demoData) ? phoneChannel.endpoint_ref?.replace(/^tel:/, '') : '';
    useEffect(() => {
        setPhoto(null);
        setPhotoError(false);
        if (!id || !pkg?.photo?.evidenceId)
            return;
        const abort = new AbortController();
        // Only CivicFlow's authenticated endpoint receives the request for private evidence.
        fetch(`${API_BASE}/evidence/${encodeURIComponent(pkg.photo.evidenceId)}/content`, { credentials: 'include', signal: abort.signal }).then(async (res) => {
            if (!res.ok || !/^image\/(jpeg|png|webp)(;|$)/i.test(res.headers.get('content-type') || ''))
                throw new Error();
            const blob = await res.blob();
            if (!blob.size || blob.size > 10 * 1024 * 1024)
                throw new Error();
            if (!abort.signal.aborted)
                setPhoto(new File([blob], `CivicFlow-photo.${blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg'}`, { type: blob.type }));
        }).catch(() => { if (!abort.signal.aborted)
            setPhotoError(true); });
        return () => abort.abort();
    }, [id, pkg?.photo?.evidenceId, photoRetry]);
    useEffect(() => {
        const visibility = () => { if (document.visibilityState === 'hidden')
            left.current = true; if (document.visibilityState === 'visible' && left.current && opened.current === current.current) {
            setReturnPrompt(true);
            left.current = false;
        } };
        document.addEventListener('visibilitychange', visibility);
        return () => document.removeEventListener('visibilitychange', visibility);
    }, []);
    const copy = async () => { const started = context; try {
        await navigator.clipboard.writeText(text);
        if (current.current === started) {
            setFallback(false);
            setCopyMessage(t(canOpen ? 'handoff.summaryCopied' : exceedsLimit ? 'handoff.textCopied' : 'handoff.draftCopied'));
        }
    }
    catch {
        if (current.current === started) {
            setFallback(true);
            setCopyMessage('');
        }
    } };
    const recordOpen = async () => {
        if (!id || !pkg?.channelId)
            return null;
        const started = context;
        setBusy(true);
        setError('');
        eventKey.current ||= crypto.randomUUID();
        try {
            const res = await api.recordHandoffOpened(id, { channelId: pkg.channelId, lang, consent: true, reminderOptIn: reminder, ...(directoryRegion?{directoryRegion}:{}),...(followUp?{purpose:'follow_up',includeSupport:String(includeSupport)}:{}) }, eventKey.current);
            if (current.current === started) {
                setData((previous: any) => ({ ...previous, ...res.data, complaintStatus: res.data?.complaint?.status || res.data?.complaintStatus || 'READY_TO_FILE' }));
                opened.current = started;
                setMessage(t('handoff.openAttempt'));
                if (left.current && document.visibilityState === 'visible') {
                    setReturnPrompt(true);
                    left.current = false;
                }
                return res.data.handoffPackage;
            }
            return null;
        }
        catch {
            if (current.current === started)
                setError(t('handoff.openRecordFailed'));
            return null;
        }
        finally {
            if (current.current === started)
                setBusy(false);
        }
    };
    const open = (event?: React.MouseEvent<HTMLElement>, sameTab = false) => {
        event?.preventDefault();
        if (!canOpen || busy)
            return;
        // Reserve the tab in the click, but revalidate the channel before external navigation.
        let tab: Window | null = null;
        const nativeMethod = pkg?.method === 'phone' || pkg?.method === 'email';
        try {
            if (!sameTab && !nativeMethod) tab = window.open('about:blank', '_blank');
            if (tab) {
            tab.opener = null;
            const meta = tab.document.createElement('meta');
            meta.name = 'referrer';
            meta.content = 'no-referrer';
            tab.document.head.appendChild(meta);
            }
        } catch {
            tab?.close();
            tab = null;
        }
        if (!tab && !sameTab && !nativeMethod)
            setBlocked(true);
        // A phone call has no complaint box to paste into.
        if (pkg?.method !== 'phone') void copy();
        if (tab || sameTab || nativeMethod) {
            const reserved = tab;
            const started = context;
            void recordOpen().then(confirmedPackage => {
                const confirmedUrl = safeEndpoint(confirmedPackage, text);
                if (current.current === started && confirmedPackage?.canOpen === true && confirmedPackage.identityStatus === 'VERIFIED' && (!production || !confirmedPackage.demoData) && confirmedUrl) {
                    if (nativeMethod) setNativeUrl(confirmedUrl);
                    else if (sameTab) window.location.assign(confirmedUrl);
                    else reserved?.location.replace(confirmedUrl);
                } else {
                    reserved?.close();
                }
            }).catch(() => { reserved?.close(); });
        }
    };
    const savePhoto = () => { if (!photo)
        return; const objectUrl = URL.createObjectURL(photo), a = document.createElement('a'); a.href = objectUrl; a.download = photo.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(objectUrl), 1000); };
    const sharePhoto = async () => { if (!photo)
        return; try {
        await navigator.share({ files: [photo] });
    }
    catch (e) {
        if (!(e instanceof DOMException && e.name === 'AbortError'))
            setMessage(t('handoff.shareFailed'));
    } };
    const confirmFiled = async () => { if (!id || opened.current !== context || busy)
        return; const started = context; setBusy(true); setError(''); try {
        await api.markFiled(id);
        if (current.current === started) {
            setFiled(true);
            setReturnPrompt(false);
        }
    }
    catch {
        if (current.current === started)
            setError(t('handoff.filingFailed'));
    }
    finally {
        if (current.current === started)
            setBusy(false);
    } };
    const saveReference = async () => { if (!id || !reference.trim() || busy)
        return; const started = context; setBusy(true); setError(''); try {
        await api.addReference(id, reference.trim());
        if (current.current === started)
            setMessage(t('handoff.referenceSaved'));
    }
    catch {
        if (current.current === started)
            setError(t('detail.referenceError'));
    }
    finally {
        if (current.current === started)
            setBusy(false);
    } };
    return <div className="max-w-2xl mx-auto space-y-6 py-4">
    <p className="text-sm">{t('handoff.hazardSafety')}</p>
    {!production && pkg?.demoData && <Card data-testid="handoff-demo-banner">{t('handoff.demoData')}</Card>}
    <div className="flex items-center justify-between"><div><h1 className="text-xl font-bold">{t(followUp?'caseNext.followUpTitle':'handoff.title')}</h1><p className="text-xs">{t(pkg && !canOpen ? (exceedsLimit ? 'handoff.limitSubtitle' : 'handoff.draftSubtitle') : 'handoff.subtitle')}</p></div><Badge status={filed ? 'FILED_BY_CITIZEN' : data?.complaintStatus || 'DRAFT'}/></div>
    {followUp && <Card><p>{t('caseNext.followUpHelp')}</p><Link className="underline" to={`/complaints/${id}`}>{t('caseNext.returnToCase')}</Link></Card>}
    {loading && <p role="status">{t('common.loading')}</p>}{error && <Card><p role="alert">{error}</p><Button onClick={() => setRetry(n => n + 1)}>{t('handoff.retry')}</Button></Card>}
    {data?.directoryRegions?.length>0 && <Card><p>{t('handoff.regionHelp')}</p>{data.directoryRegions.map((region:string)=><label key={region} className="block mt-2"><input type="checkbox" checked={directoryRegion===region} disabled={busy || loading} onChange={event=>{setSelected('');setDirectoryRegion(event.target.checked?region:'');}}/>{region==='India'?t('handoff.confirmNational'):t('handoff.confirmRegion',{region})}</label>)}</Card>}
    {channels.length > 0 && <Card><label htmlFor="handoff-channel">{t('handoff.chooseChannel')}</label><select id="handoff-channel" value={selected || pkg?.channelId || ''} onChange={e => setSelected(e.target.value)}><option value="">{t('handoff.choosePlaceholder')}</option>{channels.map(c => <option key={c.channelId} value={c.channelId}>{c.name}</option>)}</select></Card>}
    {pkg?.resolutionType === 'OFFICIAL_INTAKE_CHANNEL' && pkg.intakeScopeStatus === 'VERIFIED' && <Card data-testid="intake-handoff-notice"><h2>{t('routing.intakeTitle')}: {pkg.authorityName}</h2><p>{t('handoff.intakeScopeVerified')}</p><p>{t('station.manualSteps')}</p></Card>}
    {pkg?.resolutionType === 'CONFIRMED_AUTHORITY' && pkg.ownershipStatus === 'VERIFIED' && <Card><h2>{t('routing.authorityTitle')}: {pkg.authorityName}</h2></Card>}
    {identityVerified && pkg.intakeScopeStatus !== 'VERIFIED' && pkg.ownershipStatus !== 'VERIFIED' && <Card data-testid="identity-only-handoff-notice"><h2>{t('handoff.verifiedChannelIdentity')}: {pkg.channelName || pkg.authorityName}</h2><p>{t('handoff.scopeNotEstablished')}</p>{canOpen && <a href={url} target="_blank" rel="noopener noreferrer" onClick={event => open(event, blocked)} data-testid="identity-only-channel-link" className="inline-block mt-3 px-4 py-2 rounded bg-primary text-white">{t('handoff.openNamedChannel', { channel: pkg.channelName || pkg.authorityName || '' })}</a>}</Card>}
    {canOpen && pkg?.filingFields?.length>0 && <Card className="space-y-4"><h2>{t('handoff.filingKit')}</h2>{pkg.filingGuidance && <p>{pkg.filingGuidance}</p>}{pkg.filingFields.map((field:{label:string,value:string},index:number)=><div key={field.label}><label htmlFor={`filing-field-${index}`}>{field.label}</label><textarea id={`filing-field-${index}`} readOnly value={field.value} rows={index===0?4:2} className="w-full p-3 border rounded"/><Button variant="secondary" onClick={async()=>{const started=context;try{await navigator.clipboard.writeText(field.value);if(current.current===started)setCopyMessage(t('handoff.fieldCopied'));}catch{if(current.current!==started)return;const input=document.getElementById(`filing-field-${index}`) as HTMLTextAreaElement|null;input?.focus();input?.select();setCopyMessage(t('handoff.manualCopy'));}}}>{t('handoff.copyField',{field:field.label})}</Button></div>)}</Card>}
    {pkg?.citizenChoice && <Card>{t('handoff.citizenChoice')}</Card>}
    <Card className="space-y-4">{pkg && !canOpen && !exceedsLimit && <div role="status"><h2 className="font-semibold">{t(channels.length ? 'handoff.chooseChannel' : 'handoff.noChannelTitle')}</h2><p>{t(channels.length ? 'handoff.chooseAvailableChannelHelp' : 'handoff.noChannelHelp')}</p></div>}{(canOpen || exceedsLimit) && <><h2 className="font-semibold">{t('handoff.instructionsTitle')}</h2>{!followUp && <ol className="list-decimal pl-5 text-sm space-y-2">{[0, 1, 2, 3].map(n => <li key={n}>{t(`handoff.instructions.${n}`)}</li>)}</ol>}
      {pkg?.instructions?.map((s: string, n: number) => <p key={n}>{s}</p>)}</>}{!pkg && !loading && <p>{t('handoff.noPackage')}</p>}
      {text && <>{pkg.formText && <div><p>{t('handoff.formAdapted')}</p><details><summary>{t('handoff.originalText')}</summary><pre className="whitespace-pre-wrap text-sm">{pkg.fullText}</pre></details></div>}<label htmlFor="handoff-text">{t('handoff.complaintText')}</label><textarea id="handoff-text" ref={textBox} value={text} readOnly rows={10} className="w-full p-3 border rounded text-sm"/>
        {!pkg.formText && pkg.shortText && pkg.shortText !== pkg.fullText && <label className="block"><input type="checkbox" checked={short} onChange={e => setShort(e.target.checked)}/>{t('handoff.useShort')}</label>}
        {pkg.maxChars && pkg.shortTextFitsLimit === false && <p>{t('handoff.tooLong')}</p>}
        {fallback && <div><p>{t('handoff.manualCopy')}</p><Button variant="secondary" onClick={() => { textBox.current?.focus(); textBox.current?.select(); }}>{t('handoff.selectAll')}</Button></div>}
        <div className="flex gap-2 flex-wrap"><Button variant="secondary" onClick={() => void copy()}>{t('handoff.copySummary')}</Button>{canOpen && <Button disabled={busy} onClick={open}>{pkg.method === 'phone' ? t('handoff.callChannel', { number: url.replace(/^tel:/, ''), channel: pkg.channelName || pkg.authorityName || '' }) : t('handoff.copyAndOpen', { channel: pkg.channelName || pkg.authorityName || '' })}</Button>}</div>
        <p className="text-sm">{t('handoff.shareHint')}</p>
        <div className="flex gap-2 flex-wrap"><a className={shareLinkClass} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">{t('handoff.shareWhatsApp')}</a><a className={shareLinkClass} href={`https://x.com/intent/post?text=${encodeURIComponent(xPostText(text))}`} target="_blank" rel="noopener noreferrer">{t('handoff.shareX')}</a></div>{xPostText(text) !== text && <p className="text-sm">{t('handoff.shareXShortened')}</p>}</>}
      {/* Phone channels already have "Prepare call" and "Call … now"; a third call link only confused citizens. */}
      {canOpen && pkg?.method !== 'phone' && <a href={url} target="_blank" rel="noopener noreferrer" data-testid="handoff-channel-link" onClick={event => open(event, blocked)} className="underline">{t('handoff.openOfficialChannel')}</a>}
      {nativeUrl && canOpen && <a href={nativeUrl} rel="noopener noreferrer" data-testid="handoff-native-link" onClick={() => setNativeUrl('')} className={pkg?.method === 'phone' ? shareLinkClass : 'underline'}>{pkg?.method === 'phone' ? t('handoff.callNow', { number: nativeUrl.replace(/^tel:/, '') }) : t('handoff.continueNative')}</a>}
      {blocked && <p role="status">{t('handoff.popupBlocked')}</p>}{phone && /^\+?[0-9]{3,15}$/.test(phone) && <a href={`tel:${phone}`} data-testid="handoff-call-button">{t('handoff.callHelpline', { number: phone })}</a>}
      {pkg?.photo && <div className="space-y-2"><p>{t('handoff.attachPhoto')}</p>{photo ? <div className="flex gap-2"><Button variant="secondary" onClick={savePhoto}>{t('handoff.savePhoto')}</Button>{canSharePhoto(photo) && <Button variant="secondary" onClick={() => void sharePhoto()}>{t('handoff.sharePhoto')}</Button>}</div> : <p role="status">{t(photoError ? 'detail.evidenceLoadError' : 'common.loading')}</p>}{photoError && <Button onClick={() => setPhotoRetry(n => n + 1)}>{t('detail.reloadPhoto')}</Button>}</div>}
      {id && pkg?.channelId && <>{!followUp && <label className="block text-sm"><input type="checkbox" disabled={busy || opened.current === context} checked={reminder} onChange={e => setReminder(e.target.checked)}/>{t('handoff.reminderOptIn')}</label>}<Button variant="subtle" disabled={busy} onClick={async () => { const started = context; try {
        linkProblemKey.current ||= crypto.randomUUID();
        await api.reportHandoffLink(id, pkg.channelId, linkProblemKey.current);
        if (current.current === started) setMessage(t('handoff.linkReported'));
    }
    catch {
        if (current.current === started) setError(t('handoff.linkReportFailed'));
    } }}>{t('handoff.reportLink')}</Button></>}
    </Card>{copyMessage && <p role="status">{copyMessage}</p>}{message && <p role="status">{message}</p>}
    {!followUp && <Card className="space-y-3"><p>{t('handoff.filingWarning')}</p>{returnPrompt && !filed && <p>{t('handoff.didFile')}</p>}{!filed && <div className="flex gap-2"><Button disabled={busy || !opened.current || loading} onClick={() => void confirmFiled()}>{t('handoff.confirmFiling')}</Button>{returnPrompt && <Button variant="secondary" onClick={() => setReturnPrompt(false)}>{t('handoff.notYet')}</Button>}</div>}{filed && <><p>{t('handoff.filedByYou')}</p><label htmlFor="handoff-reference">{t('handoff.referenceLabel')}</label><input id="handoff-reference" value={reference} maxLength={120} onChange={e => setReference(e.target.value)} className="w-full border rounded p-2"/><Button disabled={busy || !reference.trim()} onClick={() => void saveReference()}>{t('detail.saveRef')}</Button></>}</Card>}
  </div>;
};
