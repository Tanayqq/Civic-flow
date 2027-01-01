import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Trash2, AlertTriangle, Droplet, Zap, ShieldAlert, Camera, ArrowRight, ShieldCheck } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { api } from '../../services/api';
import { contentLanguage } from '../../i18n/content-language';

export const HomeView: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [categories, setCategories] = useState<any[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(true);

  useEffect(() => {
    api.getCategories()
      .then((res) => {
        if (res.data?.categories) setCategories(res.data.categories);
      })
      .catch(() => {
        // Fallback default categories
        setCategories([
          { category_id: 'cat-garbage', code: 'garbage_dumping', name_en: 'Garbage Dumping', name_kn: 'ಕಸ ವಿಲೇವಾರಿ', icon: 'trash-2' },
          { category_id: 'cat-pothole', code: 'pothole_road_damage', name_en: 'Potholes & Road Damage', name_kn: 'ರಸ್ತೆ ಗುಂಡಿಗಳು', icon: 'alert-triangle' },
          { category_id: 'cat-water-sewage', code: 'water_leakage_sewage', name_en: 'Water & Sewage Leakage', name_kn: 'ನೀರು ಮತ್ತು ಒಳಚರಂಡಿ', icon: 'droplet' },
          { category_id: 'cat-streetlight', code: 'streetlight_fault', name_en: 'Streetlights & Electrical', name_kn: 'ಬೀದಿ ದೀಪಗಳು', icon: 'zap' },
          { category_id: 'cat-manhole', code: 'open_manhole', name_en: 'Open Manholes', name_kn: 'ತೆರೆದ ಮ್ಯಾನ್‌ಹೋಲ್', icon: 'shield-alert' },
        ]);
      })
      .finally(() => setLoadingCategories(false));
  }, []);

  const getIcon = (code: string) => {
    switch (code) {
      case 'garbage_dumping': return <Trash2 className="w-6 h-6 text-amber-600" />;
      case 'pothole_road_damage': return <AlertTriangle className="w-6 h-6 text-orange-600" />;
      case 'water_leakage_sewage': return <Droplet className="w-6 h-6 text-blue-600" />;
      case 'streetlight_fault': return <Zap className="w-6 h-6 text-yellow-600" />;
      case 'open_manhole': return <ShieldAlert className="w-6 h-6 text-red-600" />;
      default: return <AlertTriangle className="w-6 h-6 text-[#0078D4]" />;
    }
  };

  const handleSelectCategory = (category: any) => {
    sessionStorage.setItem('selected_category', JSON.stringify(category));
    navigate('/capture');
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 py-4">
      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-[#0078D4] to-[#106EBE] rounded-xl text-white p-6 sm:p-8 shadow-sm">
        <div className="max-w-2xl">
          <span className="inline-block bg-white/20 text-white text-xs font-semibold px-2.5 py-1 rounded-full mb-3 backdrop-blur-sm">
            {t('app.subtitle')} — GBA 5 City Corporations
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mb-2">
            {t('home.title')}
          </h1>
          <p className="text-white/90 text-sm sm:text-base mb-6 leading-relaxed">
            {t('home.subtitle')}
          </p>
          <Button
            variant="inverted"
            size="lg"
            data-testid="home-report-issue-button"
            onClick={() => navigate('/capture')}
            className="font-semibold shadow"
          >
            <Camera className="w-5 h-5 mr-2" />
            <span>{t('nav.report')}</span>
          </Button>
        </div>
      </div>

      {/* Category Selection Grid */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-[#242424] flex items-center justify-between">
          <span>{t('home.selectCategory')}</span>
          <span className="text-xs font-normal text-[#616161]">Pilot Issue Types</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Same-size placeholders, so the page does not jump when the categories arrive. */}
          {loadingCategories && categories.length === 0 && Array.from({ length: 5 }, (_, i) => <Card key={i} aria-hidden="true" className="h-[86px]" />)}
          {categories.map((cat) => (
            <Card
              key={cat.category_id}
              hoverable
              onClick={() => handleSelectCategory(cat)}
              className="flex items-start space-x-3.5 border-l-4 border-l-[#0078D4]"
            >
              <div className="p-2.5 rounded-lg bg-[#F8F9FA] border border-[#E0E0E0]">
                {getIcon(cat.code)}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold text-sm text-[#242424] leading-tight">
                  {contentLanguage(i18n.language) === 'kn' ? cat.name_kn : cat.name_en}
                </h3>
                <p className="text-xs text-[#616161] mt-1 line-clamp-2">
                  {contentLanguage(i18n.language) === 'kn' ? cat.description_kn || cat.name_kn : cat.description_en || cat.name_en}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-[#616161] mt-1 shrink-0" />
            </Card>
          ))}
        </div>
      </section>

      {/* How It Works Card */}
      <Card className="bg-[#F8F9FA] border border-[#E0E0E0]">
        <h3 className="font-bold text-base text-[#242424] mb-4 flex items-center">
          <ShieldCheck className="w-5 h-5 text-[#0078D4] mr-2" />
          <span>{t('home.howItWorks')}</span>
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="bg-white p-3.5 rounded border border-[#E0E0E0]">
            <div className="font-semibold text-sm text-[#242424] mb-1">{t('home.step1Title')}</div>
            <p className="text-[#616161] leading-relaxed">{t('home.step1Desc')}</p>
          </div>
          <div className="bg-white p-3.5 rounded border border-[#E0E0E0]">
            <div className="font-semibold text-sm text-[#242424] mb-1">{t('home.step2Title')}</div>
            <p className="text-[#616161] leading-relaxed">{t('home.step2Desc')}</p>
          </div>
          <div className="bg-white p-3.5 rounded border border-[#E0E0E0]">
            <div className="font-semibold text-sm text-[#242424] mb-1">{t('home.step3Title')}</div>
            <p className="text-[#616161] leading-relaxed">{t('home.step3Desc')}</p>
          </div>
        </div>
      </Card>
    </div>
  );
};
