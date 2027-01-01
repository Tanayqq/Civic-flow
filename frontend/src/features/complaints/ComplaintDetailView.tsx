import {ShareControls} from './CommunityShare';
import {FollowUp} from './FollowUp';
import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Shield, Clock, Hash, User, AlertCircle, ArrowLeft } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { api, API_BASE, apiRequest } from '../../services/api';

const shareablePhoto=(file:File)=>{try{return typeof navigator.share==='function'&&typeof navigator.canShare==='function'&&navigator.canShare({files:[file]});}catch{return false;}};
export const SavedPhoto: React.FC<{ evidenceId: string }> = ({ evidenceId }) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState('loading');
  const [image, setImage] = useState('');
  const [photoFile,setPhotoFile]=useState<File|null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = '';
    setStatus('loading');
    setImage('');setPhotoFile(null);
    const load = async () => {
      try {
        const response = await apiRequest(`/evidence/${encodeURIComponent(evidenceId)}/status`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const state = response.data?.status;
        if (state !== 'verified') {
          setStatus(state === 'pending' ? 'pending' : 'unavailable');
          return;
        }
        const photo = await fetch(`${API_BASE}/evidence/${encodeURIComponent(evidenceId)}/content`, {
          credentials: 'include', signal: controller.signal,
        });
        if (!photo.ok || !/^image\/(jpeg|png|webp)(;|$)/i.test(photo.headers.get('content-type') || '')) throw new Error();
        const blob = await photo.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setImage(objectUrl);setPhotoFile(new File([blob],`CivicFlow-photo.${blob.type.includes('png')?'png':blob.type.includes('webp')?'webp':'jpg'}`,{type:blob.type}));
        setStatus('verified');
      } catch {
        if (!controller.signal.aborted) setStatus('error');
      }
    };
    void load();
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [evidenceId, attempt]);
  return <div className="space-y-2">
    <p role="status" className="text-xs text-[#616161]">{t(status === 'verified' ? 'detail.evidenceVerified' :
      status === 'pending' ? 'detail.evidencePending' : status === 'loading' ? 'common.loading' :
      status === 'error' ? 'detail.evidenceLoadError' : 'detail.evidenceMissing')}</p>
    {image && <img src={image} alt={t('detail.photoAlt')} className="max-h-72 rounded object-contain" />}
    {photoFile&&<div className="flex gap-2"><Button size="sm" onClick={()=>{const a=document.createElement('a');a.href=image;a.download=photoFile.name;a.click();}}>{t('handoff.savePhoto')}</Button>{shareablePhoto(photoFile)&&<Button size="sm" onClick={async()=>{try{await navigator.share({files:[photoFile]});}catch{}}}>{t('handoff.sharePhoto')}</Button>}</div>}
    {(status === 'pending'  || status === 'unavailable') && <p className="text-xs text-[#616161]">{t('detail.evidenceHelp')}</p>}
    {status === 'error' && <Button size="sm" onClick={() => setAttempt(value => value + 1)}>{t('detail.reloadPhoto')}</Button>}
  </div>;
};

export interface ComplaintDetailViewProps {
  initialComplaint?: any;
}

export const ComplaintDetailView: React.FC<ComplaintDetailViewProps> = ({ initialComplaint }) => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();

  const [complaint, setComplaint] = useState<any>(initialComplaint || null);
  const [loading, setLoading] = useState(Boolean(id && !initialComplaint));
  const [landmark,setLandmark]=useState(initialComplaint?.landmark||''),[landmarkError,setLandmarkError]=useState(false),[savingLandmark,setSavingLandmark]=useState(false);
  const landmarkKey=React.useRef('');
  const [reference, setReference] = useState(initialComplaint?.official_reference || '');
  const [savingRef, setSavingRef] = useState(false);
  const [referenceError, setReferenceError] = useState(false);
  const [canResume, setCanResume] = useState(false);
  const filedByCitizen = complaint?.status === 'FILED_BY_CITIZEN' || complaint?.status === 'OFFICIAL_REFERENCE_RECORDED' ||
    complaint?.status_history?.some((item: any) => item.status === 'FILED_BY_CITIZEN');

  const getRecovery = async () => {
    const pending = JSON.parse(sessionStorage.getItem('pending_draft') || 'null');
    const photo = JSON.parse(sessionStorage.getItem('current_evidence') || 'null');
    if (!complaint?.id || pending?.complaintId !== complaint.id || !photo?.image || !pending.photoHash) return null;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(photo.image));
    const photoHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (photoHash !== pending.photoHash) return null;
    const identity = await api.getMe();
    return identity.data?.user?.id === pending.userId ? { pending, photo } : null;
  };

  useEffect(() => {
    let active = true;
    setCanResume(false);
    getRecovery().then(recovery => { if (active) setCanResume(!!recovery); }).catch(() => {});
    return () => { active = false; };
  }, [complaint?.id]);

  const resumeDraft = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    try {
      const recovery = await getRecovery();
      if (!recovery) { setCanResume(false); return; }
      const { pending, photo } = recovery;
      sessionStorage.setItem('current_evidence', JSON.stringify({ ...photo, ...pending.evidenceMetadata }));
      sessionStorage.setItem('current_description', pending.payload?.description || '');
      // Restore the citizen's persisted choice, not an earlier AI suggestion.
      const category = complaint.category?.code || pending.payload?.categoryId;
      sessionStorage.setItem('current_analysis', JSON.stringify({classification:{category, source:'fallback'}}));
      sessionStorage.setItem('current_draft_address', pending.payload?.locationAddress || '');
      // The saved complaint holds the latest landmark (including a deliberate clear); the pending payload may be older.
      const landmark = ('landmark' in complaint ? complaint.landmark : pending.payload?.landmark) || '';
      sessionStorage.setItem('current_landmark', landmark);
      // Keep the recovery snapshot in step, so the next save resumes this complaint instead of creating a duplicate.
      sessionStorage.setItem('pending_draft', JSON.stringify({ ...pending, payload: { ...pending.payload, landmark } }));
      sessionStorage.setItem('current_routing_answers', JSON.stringify({
        context:JSON.stringify([category,pending.payload?.locationLat,pending.payload?.locationLng,photo.timestamp || '']),
        answers:pending.payload?.routingAnswers || [],
      }));
      sessionStorage.setItem('current_station_selection',JSON.stringify({context:JSON.stringify([category,pending.payload?.locationLat,pending.payload?.locationLng,photo.timestamp||'']),
        value:pending.payload?.stationConfirmed?{stationCode:pending.payload.stationCode,stationName:pending.payload.stationName,confirmed:true}:null}));
      navigate('/review');
    } catch { setCanResume(false); }
  };

  useEffect(() => {
    if (id && !initialComplaint) {
      setLoading(true);
      api.getComplaint(id)
        .then((res) => {
          if (res.data?.complaint) {
            setComplaint(res.data.complaint);
            setReference(res.data.complaint.official_reference || '');setLandmark(res.data.complaint.landmark||'');
          }
        })
        .catch(() => {
          setComplaint(null);
        })
        .finally(() => setLoading(false));
    }
  }, [id, initialComplaint]);

  const handleSaveReference = async () => {
    if (!id || !reference.trim() || !filedByCitizen) return;
    setSavingRef(true);
    setReferenceError(false);
    try {
      await api.addReference(id, reference.trim());
      const res = await api.getComplaint(id);
      if (res.data?.complaint) setComplaint(res.data.complaint);
    } catch {
      setReferenceError(true);
    } finally {
      setSavingRef(false);
    }
  };

  if (!complaint && loading) return <p role="status" className="text-sm text-[#616161]">{t('common.loading')}</p>;

  if (!complaint) {
    return (
      <div className="max-w-2xl mx-auto space-y-6 py-4">
        <Link to="/reports" className="inline-flex items-center text-xs text-[#0078D4] hover:underline">
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          <span>{t('nav.myReports')}</span>
        </Link>
        <Card className="text-center py-10 space-y-2">
          <AlertCircle className="w-8 h-8 text-[#616161] mx-auto" />
          <h2 className="text-sm font-semibold text-[#242424]">{t('detail.notFound')}</h2>
          <p className="text-xs text-[#616161]">{t('detail.loadError')}</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 py-4">
      <Link to="/reports" className="inline-flex items-center text-xs text-[#0078D4] hover:underline">
        <ArrowLeft className="w-3.5 h-3.5 mr-1" />
        <span>{t('nav.myReports')}</span>
      </Link>

      {/* Header Info */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center space-x-2">
            <span className="font-mono text-sm font-bold text-[#0078D4] bg-[#EFF6FC] px-2 py-0.5 rounded border border-[#C7E0F4]">
              {complaint.civicflow_id}
            </span>
          </div>
          <h1 className="text-xl font-bold text-[#242424] mt-1">
            {(i18n.language.startsWith('kn') ? complaint.category?.name_kn : complaint.category?.name_en) || complaint.category?.name_en || t('detail.grievance')}
          </h1>
          <p className="text-xs text-[#616161]">{complaint.location_address || t('detail.unknownLocation')}</p>
        </div>
        <Badge status={complaint.status} />
      </div>

      {Array.isArray(complaint.routing_answers) && complaint.routing_answers.length > 0 && <Card>
        <h2 className="text-sm font-semibold mb-2">{t('routing.savedAnswers')}</h2>
        <p className="text-xs mb-2">{t('routing.citizenFacts')}</p>
        {complaint.routing_answers.map((answer: any) => <p key={answer.questionId} className="text-xs mb-2">
          {answer.question?.[i18n.language.startsWith('kn') ? 'kn' : 'en']}: {answer.answer?.[i18n.language.startsWith('kn') ? 'kn' : 'en']}
        </p>)}
      </Card>}
      <Card className="space-y-3">
        <h2 className="font-semibold text-sm">{t('detail.evidenceTitle')}</h2>
        {complaint.evidence?.length ? complaint.evidence.map((item: any) => <div key={item.id}><p className="text-xs">{t(complaint.follow_ups?.some((f:any)=>f.metadata?.evidenceId===item.id)?'followup.photo':'followup.unlinkedPhoto')} — {new Date(item.server_received_at || item.created_at).toLocaleString()} ({t('detail.statusCitizen')})</p><SavedPhoto evidenceId={item.id} /></div>) :
          <p className="text-xs text-[#616161]">{t('detail.evidenceMissing')}</p>}
        {!complaint.evidence?.length && <p className="text-xs text-[#616161]">{t('detail.evidenceHelp')}</p>}
        {canResume && <Link to="/review" onClick={resumeDraft} className="inline-flex text-sm text-[#0078D4] underline">{t('detail.resumeDraft')}</Link>}
      </Card>

      <Card><label htmlFor="saved-landmark">{t('landmark.label')}</label><input id="saved-landmark" value={landmark} maxLength={200} disabled={savingLandmark} onChange={e=>{setLandmark(e.target.value);landmarkKey.current='';}} className="w-full border p-2"/><p>{t('landmark.hint')}</p><p>{t(filedByCitizen?'landmark.laterHelp':'landmark.fact')}</p>{complaint.landmark_added_later&&<p>{t('landmark.addedLater')}</p>}<Button disabled={savingLandmark} onClick={async()=>{setSavingLandmark(true);setLandmarkError(false);try{landmarkKey.current ||= crypto.randomUUID();await apiRequest(`/complaints/${complaint.id}/landmark`,{method:'POST',headers:{'Idempotency-Key':landmarkKey.current},body:JSON.stringify({landmark:landmark.trim()||null})});const response=await api.getComplaint(complaint.id);setComplaint(response.data.complaint);landmarkKey.current='';}catch{setLandmarkError(true);}finally{setSavingLandmark(false);}}}>{t('landmark.save')}</Button>{landmarkError&&<p role="alert">{t('landmark.error')}</p>}</Card>
      {/* Official Grievance Reference Input */}
      {['DRAFT', 'READY_TO_FILE'].includes(complaint.status) && complaint.evidence?.length > 0 &&
        <Link to={`/handoff/${complaint.id}`} className="inline-flex text-sm text-[#0078D4] underline">{t('handoff.resumeAssisted')}</Link>}
      {filedByCitizen && <Card className="border-l-4 border-l-[#0078D4]">
        <label className="block text-xs font-semibold text-[#242424] mb-1.5 flex items-center">
          <Hash className="w-4 h-4 text-[#0078D4] mr-1" />
          <span>{t('detail.officialRef')}</span>
        </label>
        <p className="text-xs text-[#616161] mb-3">
          {t('detail.referenceHelp')}
        </p>
        <div className="flex items-center space-x-2">
          <input
            id="official-reference"
            type="text"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder={t('detail.enterRef')}
            aria-label={t('detail.officialRef')}
            className="flex-1 min-w-0 text-sm p-2 rounded border border-[#E0E0E0] focus:ring-2 focus:ring-[#0078D4]"
          />
          <Button size="sm" onClick={handleSaveReference} disabled={savingRef || !reference.trim()}>
            {savingRef ? t('common.loading') : t('detail.saveRef')}
          </Button>
        </div>
        {referenceError && <p role="alert" className="text-xs text-[#A4262C] mt-2">{t('detail.referenceError')}</p>}
      </Card>}

      {filedByCitizen && <ShareControls key={`share-${complaint.id}`} id={complaint.id}/>}
      {filedByCitizen && <FollowUp key={complaint.id} complaint={complaint} onSaved={async()=>{const res=await api.getComplaint(complaint.id);setComplaint(res.data.complaint);}}/>}

      {/* Honest Timeline (Non-negotiable rule) */}
      <Card className="space-y-4">
        <h3 className="font-bold text-sm text-[#242424] flex items-center">
          <Clock className="w-4 h-4 text-[#0078D4] mr-1.5" />
          <span>{t('detail.timelineTitle')}</span>
        </h3>

        <div className="space-y-4 border-l-2 border-[#E0E0E0] ml-3 pl-4">
          {complaint?.status_history?.map((item: any, idx: number) => (
            <div key={item.id || idx} className="relative">
              <span className={`absolute -left-[23px] top-1 w-3 h-3 rounded-full border-2 bg-white ${
                item.is_verified ? 'border-[#107C10]' : 'border-[#0078D4]'
              }`} />
              <div className="flex items-center space-x-2">
                <span className="font-semibold text-xs text-[#242424]">{String(t(`status.${item.status}`, { defaultValue: item.status }))}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium flex items-center space-x-1 ${
                  item.is_verified
                    ? 'bg-[#DFF6DD] text-[#107C10]'
                    : 'bg-[#EFF6FC] text-[#0078D4]'
                }`}>
                  {item.is_verified ? <Shield className="w-3 h-3 mr-0.5" /> : <User className="w-3 h-3 mr-0.5" />}
                  <span>{item.is_verified ? t('detail.statusVerified') : t('detail.statusCitizen')}</span>
                </span>
              </div>
              <p className="text-xs text-[#616161] mt-0.5">{item.notes}</p>
              <div className="text-[10px] text-[#8A8886] mt-1 font-mono">
                {new Date(item.timestamp).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </Card>

    </div>
  );
};
