import Scene3D from '@/components/Scene3D';
import { LoadingProvider } from '@/contexts/LoadingContext';
import { SITE } from '@/lib/site';

const author = { '@type': 'Person', ...SITE.author };

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  '@id': SITE.url,
  url: SITE.url,
  name: SITE.title,
  description: SITE.description,
  inLanguage: 'en',
  author,
  isPartOf: { '@type': 'WebSite', name: 'intervolz', url: SITE.author.url },
  about: [
    { '@type': 'LandmarksOrHistoricalBuildings', name: 'Coit Tower', sameAs: 'https://en.wikipedia.org/wiki/Coit_Tower' },
    { '@type': 'LandmarksOrHistoricalBuildings', name: 'Transamerica Pyramid', sameAs: 'https://en.wikipedia.org/wiki/Transamerica_Pyramid' },
  ],
};

export default function Home() {
  return (
    <LoadingProvider>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <Scene3D />
    </LoadingProvider>
  );
}
