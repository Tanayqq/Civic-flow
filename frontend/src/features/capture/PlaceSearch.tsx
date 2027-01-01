import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api';
import { contentLanguage } from '../../i18n/content-language';

type Place = { label: string; lat: number; lng: number };
type Props = {
  lat: number | null;
  lng: number | null;
  onPreview: (lat: number, lng: number) => void;
  onConfirm: (lat: number, lng: number) => void;
};

export function PlaceSearch({ lat, lng, onPreview, onConfirm }: Props) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [selected, setSelected] = useState<Place | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef<AbortController | null>(null);
  const version = useRef(0);
  const language = contentLanguage(i18n.language);

  function invalidate() {
    version.current += 1;
    request.current?.abort();
    request.current = null;
  }
  useEffect(() => {
    invalidate();
    setResults([]); setSelected(null); setLoading(false); setMessage('');
    return invalidate;
  }, [lat, lng, language]);

  async function search() {
    invalidate();
    const current = version.current;
    const text = query.trim();
    setResults([]); setSelected(null); setMessage('');
    if (text.length < 3 || text.length > 200) { setMessage('placeSearch.invalid'); setLoading(false); return; }
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const response = await api.searchPlaces(text, language, controller.signal);
      if (current !== version.current) return;
      setResults(response.data);
      if (!response.data.length) setMessage('placeSearch.noResults');
    } catch {
      if (current === version.current) setMessage('placeSearch.failed');
    } finally {
      if (current === version.current) setLoading(false);
    }
  }

  return <section className="space-y-2" aria-label={t('placeSearch.label')}>
    <label htmlFor="issue-place-search" className="block font-medium">{t('placeSearch.label')}</label>
    <p id="place-search-disclosure" className="text-sm text-[#616161]">{t('placeSearch.disclosure')}</p>
    <div className="flex gap-2">
      <input id="issue-place-search" value={query} maxLength={200}
        aria-describedby="place-search-disclosure" placeholder={t('placeSearch.placeholder')}
        className="min-w-0 flex-1 rounded border p-2"
        onChange={(event) => {
          invalidate(); setQuery(event.target.value); setResults([]); setSelected(null); setMessage(''); setLoading(false);
        }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void search(); } }} />
      <button type="button" disabled={loading} onClick={() => void search()} className="rounded border px-3 disabled:opacity-50">
        {t(loading ? 'placeSearch.searching' : 'placeSearch.search')}
      </button>
    </div>
    {message && <p role="status" className="text-sm">{t(message)}</p>}
    {!!results.length && <>
      <p className="text-sm">{t('placeSearch.approximate')}</p>
      <ul className="space-y-1">
        {results.map((place, index) => <li key={`${place.lat}:${place.lng}:${index}`}>
          <button type="button" aria-pressed={selected === place}
            className={`w-full rounded border p-2 text-left ${selected === place ? 'border-blue-600 bg-blue-50' : ''}`}
            onClick={() => { setSelected(place); onPreview(place.lat, place.lng); }}>{place.label}</button>
        </li>)}
      </ul>
      <p className="text-xs"><a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">Geoapify</a> | <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></p>
    </>}
    {selected && <button type="button" className="rounded border border-blue-600 px-3 py-2"
      onClick={() => onConfirm(selected.lat, selected.lng)}>{t('placeSearch.confirm')}</button>}
  </section>;
}
