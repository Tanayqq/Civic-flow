import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { api } from '../../services/api';

interface LandmarkCardProps {
  landmark: string;
  setLandmark: (landmark: string) => void;
  locationLat: number | null;
  locationLng: number | null;
  loading: boolean;
}

export function LandmarkCard({ landmark, setLandmark, locationLat, locationLng, loading }: LandmarkCardProps) {
  const { t, i18n } = useTranslation();
  const [landmarkSuggestions,setLandmarkSuggestions]=useState<{name:string;distanceMeters:number}[]|null>(null);
  const [landmarkSuggestState,setLandmarkSuggestState]=useState<'idle'|'loading'|'failed'>('idle');
  const landmarkRequestRef=useRef(0);
  useEffect(()=>{landmarkRequestRef.current+=1;setLandmarkSuggestions(null);setLandmarkSuggestState('idle');},[locationLat,locationLng,i18n.language]);
  const suggestLandmarks=async()=>{
    if(locationLat===null||locationLng===null)return;
    const id=++landmarkRequestRef.current;setLandmarkSuggestState('loading');
    try{const res=await api.nearbyLandmarks(locationLat,locationLng,i18n.language);if(id!==landmarkRequestRef.current)return;setLandmarkSuggestions(res.data.landmarks);setLandmarkSuggestState('idle');}
    catch{if(id===landmarkRequestRef.current)setLandmarkSuggestState('failed');}
  };
  return (
    <Card><label htmlFor="complaint-landmark">{t('landmark.label')}</label><input id="complaint-landmark" value={landmark} maxLength={200} disabled={loading} onChange={e=>setLandmark(e.target.value)} className="w-full border p-2"/><p>{t('landmark.hint')}</p><p>{t('landmark.fact')}</p>
      {locationLat!==null&&locationLng!==null&&<div><Button type="button" variant="secondary" disabled={loading||landmarkSuggestState==='loading'} onClick={suggestLandmarks}>{t(landmarkSuggestState==='loading'?'landmark.suggesting':'landmark.suggest')}</Button>
        {landmarkSuggestState==='failed'&&<p role="alert">{t('landmark.suggestFailed')}</p>}
        {landmarkSuggestions&&landmarkSuggestions.length===0&&<p>{t('landmark.suggestNone')}</p>}
        {landmarkSuggestions&&landmarkSuggestions.length>0&&<><ul className="flex flex-wrap gap-2">{landmarkSuggestions.map(s=><li key={s.name}><Button type="button" variant="secondary" disabled={loading} onClick={()=>setLandmark(t('landmark.near',{name:s.name}))}>{t('landmark.distance',{name:s.name,meters:s.distanceMeters})}</Button></li>)}</ul><p>{t('landmark.suggestSource')}</p></>}
      </div>}</Card>
  );
}
