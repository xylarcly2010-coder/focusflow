'use client';

import { Landmark } from '@/types';
import { TAGUM_LANDMARKS } from '@/lib/landmarks';

interface LandmarkChipsProps {
  selectedId: string | null;
  onSelect: (landmark: Landmark) => void;
  label: string;
  isOrigin?: boolean;
}

export function LandmarkChips({ selectedId, onSelect, label, isOrigin = true }: LandmarkChipsProps) {
  // Group landmarks by category for better UX
  const groupedLandmarks = {
    'Transport Hubs': TAGUM_LANDMARKS.filter(l => 
      ['overland-terminal'].includes(l.id)
    ),
    'Malls & Commercial': TAGUM_LANDMARKS.filter(l => 
      ['gaisano-mall', 'robinsons-place', 'tagum-public-market'].includes(l.id)
    ),
    'Government & Education': TAGUM_LANDMARKS.filter(l => 
      ['new-city-hall', 'um-tagum', 'assumpta-school'].includes(l.id)
    ),
    'Healthcare': TAGUM_LANDMARKS.filter(l => 
      ['tagum-doctors-hospital'].includes(l.id)
    ),
    'Parks & Landmarks': TAGUM_LANDMARKS.filter(l => 
      ['rotary-park', 'magugpo-poblacion'].includes(l.id)
    ),
    'Barangays': TAGUM_LANDMARKS.filter(l => 
      ['mankilam', 'apokon', 'visayan-village', 'la-filipina', 'canocotan'].includes(l.id)
    ),
  };

  return (
    <div className="space-y-4">
      <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
        <svg className="w-4 h-4 text-primary-600 dark:text-primary-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
        </svg>
        {label} Landmarks
      </h4>
      
      {Object.entries(groupedLandmarks).map(([category, landmarks]) => (
        <div key={category} className="space-y-2">
          <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-1">
            {category}
          </p>
          <div className="flex flex-wrap gap-2">
            {landmarks.map((landmark) => (
              <button
                key={landmark.id}
                type="button"
                onClick={() => onSelect(landmark)}
                className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-1.5 ${
                  selectedId === landmark.id
                    ? 'bg-primary-600 text-white shadow-md'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
                }`}
                aria-pressed={selectedId === landmark.id}
              >
                {selectedId === landmark.id && (
                  <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                )}
                {landmark.name}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}