import { Landmark } from '@/types';

export const TAGUM_LANDMARKS: Landmark[] = [
  {
    id: 'gaisano-mall',
    name: 'Gaisano Mall of Tagum',
    coordinates: { lat: 7.4428, lng: 125.8089 },
  },
  {
    id: 'robinsons-place',
    name: 'Robinsons Place Tagum',
    coordinates: { lat: 7.4363, lng: 125.8117 },
  },
  {
    id: 'overland-terminal',
    name: 'Tagum City Overland Transport Integrated Terminal',
    coordinates: { lat: 7.4512, lng: 125.8156 },
  },
  {
    id: 'new-city-hall',
    name: 'New City Hall of Tagum',
    coordinates: { lat: 7.4564, lng: 125.8166 },
  },
  {
    id: 'um-tagum',
    name: 'UM Tagum / Visayan Campus',
    coordinates: { lat: 7.4489, lng: 125.8034 },
  },
  {
    id: 'assumpta-school',
    name: 'Assumpta School of Tagum',
    coordinates: { lat: 7.4456, lng: 125.8067 },
  },
  {
    id: 'rotary-park',
    name: 'Rotary Park Tagum',
    coordinates: { lat: 7.4472, lng: 125.8098 },
  },
  {
    id: 'tagum-doctors-hospital',
    name: 'Tagum Doctors Hospital',
    coordinates: { lat: 7.4445, lng: 125.8123 },
  },
  {
    id: 'tagum-public-market',
    name: 'Tagum Public Market',
    coordinates: { lat: 7.4467, lng: 125.8078 },
  },
  {
    id: 'magugpo-poblacion',
    name: 'Magugpo Poblacion',
    coordinates: { lat: 7.4478, lng: 125.8078 },
  },
  {
    id: 'mankilam',
    name: 'Mankilam',
    coordinates: { lat: 7.4312, lng: 125.8023 },
  },
  {
    id: 'apokon',
    name: 'Apokon',
    coordinates: { lat: 7.4656, lng: 125.8234 },
  },
  {
    id: 'visayan-village',
    name: 'Visayan Village',
    coordinates: { lat: 7.4589, lng: 125.8101 },
  },
  {
    id: 'la-filipina',
    name: 'La Filipina',
    coordinates: { lat: 7.4267, lng: 125.8156 },
  },
  {
    id: 'canocotan',
    name: 'Canocotan',
    coordinates: { lat: 7.4723, lng: 125.8189 },
  },
];

export const TAGUM_CITY_CENTER: { lat: number; lng: number } = {
  lat: 7.4478,
  lng: 125.8078,
};

export const TAGUM_BOUNDING_BOX = {
  minLat: 7.37,
  maxLat: 7.53,
  minLng: 125.73,
  maxLng: 125.89,
};

export const DAVAO_DEL_NORTE_BOUNDS = {
  minLat: 7.20,
  maxLat: 7.70,
  minLng: 125.50,
  maxLng: 126.10,
};

/**
 * Validates coordinates are within Davao del Norte bounds (anti-SSRF)
 */
export function validateCoordinates(lat: number, lng: number): boolean {
  return (
    lat >= DAVAO_DEL_NORTE_BOUNDS.minLat &&
    lat <= DAVAO_DEL_NORTE_BOUNDS.maxLat &&
    lng >= DAVAO_DEL_NORTE_BOUNDS.minLng &&
    lng <= DAVAO_DEL_NORTE_BOUNDS.maxLng
  );
}

/**
 * Validates coordinates are within Tagum City bounds (stricter)
 */
export function validateTagumCoordinates(lat: number, lng: number): boolean {
  return (
    lat >= TAGUM_BOUNDING_BOX.minLat &&
    lat <= TAGUM_BOUNDING_BOX.maxLat &&
    lng >= TAGUM_BOUNDING_BOX.minLng &&
    lng <= TAGUM_BOUNDING_BOX.maxLng
  );
}

/**
 * Finds a landmark by ID
 */
export function getLandmarkById(id: string): Landmark | undefined {
  return TAGUM_LANDMARKS.find((l) => l.id === id);
}

/**
 * Searches landmarks by name (case-insensitive)
 */
export function searchLandmarks(query: string): Landmark[] {
  const lowerQuery = query.toLowerCase();
  return TAGUM_LANDMARKS.filter(
    (l) => l.name.toLowerCase().includes(lowerQuery) || l.id.includes(lowerQuery)
  );
}