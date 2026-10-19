import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api';

export type StationChoice={stationCode:string;stationName:string;confirmed:true};
export function StationPicker({value,onChange}:{value:StationChoice|null;onChange:(value:StationChoice|null)=>void}){
  const {t}=useTranslation();const [query,setQuery]=useState(value?.stationName || '');
  const [preview,setPreview]=useState<{station_code:string;name:string}|null>(value?{station_code:value.stationCode,name:value.stationName}:null);
  const [results,setResults]=useState<{station_code:string;name:string}[]>([]);
  const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
  const requestId=useRef(0);const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>{requestId.current++;controller.current?.abort();},[]);
  const search=async()=>{
    if(query.trim().length<2||query.trim().length>80)return;
    controller.current?.abort();controller.current=new AbortController();const id=++requestId.current;
    setBusy(true);setMessage('');setResults([]);
    try{
      const response=await api.searchStations(query.trim(),controller.current.signal);
      if(id!==requestId.current)return;
      const stations=response.data?.stations || [];setResults(stations);
      if(!stations.length)setMessage('station.noResults');
    }catch{if(id===requestId.current)setMessage('station.searchFailed');}
    finally{if(id===requestId.current)setBusy(false);}
  };
  return <fieldset className="space-y-2 border-t pt-3 mt-3" data-testid="station-picker">
    <legend className="text-xs font-semibold">{t('station.title')}</legend>
    <p className="text-xs">{t('station.explanation')}</p>
    <div className="flex gap-2">
      <input aria-label={t('station.searchLabel')} className="border rounded p-2 text-xs min-w-0 flex-1" value={query} maxLength={80}
        onChange={event=>{requestId.current++;controller.current?.abort();setBusy(false);setResults([]);setMessage('');setPreview(null);onChange(null);setQuery(event.target.value);}}
        onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();void search();}}}/>
      <button type="button" className="border rounded px-3 text-xs" disabled={busy||query.trim().length<2} onClick={()=>void search()}>{t(busy?'common.loading':'station.search')}</button>
    </div>
    {message&&<p role="status" className="text-xs">{t(message)}</p>}
    {results.map(station=><button type="button" className="block w-full border rounded p-2 text-left text-xs" key={station.station_code}
      onClick={()=>{setPreview(station);setResults([]);onChange(null);}}>{station.name} ({station.station_code})</button>)}
    {preview&&<label className="flex gap-2 text-xs items-start">
      <input type="checkbox" checked={value?.stationCode===preview.station_code&&value?.confirmed===true}
        onChange={event=>onChange(event.target.checked?{stationCode:preview.station_code,stationName:preview.name,confirmed:true}:null)}/>
      <span>{t('station.confirm',{name:preview.name,code:preview.station_code})}</span>
    </label>}
  </fieldset>;
}
