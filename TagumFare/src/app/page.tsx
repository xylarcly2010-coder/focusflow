'use client';

import { useState, useCallback, useEffect, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { Coordinates, RouteResult, Landmark, PassengerType, TripMode, FareResult } from '@/types';
import { calculateFares } from '@/lib/fareCalculator';
import { TAGUM_LANDMARKS, validateTagumCoordinates } from '@/lib/landmarks';
import { FareDisplay } from '@/components/FareDisplay';
import { LocationSearch } from '@/components/LocationSearch';
import { LandmarkChips } from '@/components/LandmarkChips';

// Dynamic import MapView to avoid SSR issues with Leaflet
const MapView = dynamic(() => import('@/components/MapView').then(mod => mod.MapView), {
  ssr: false,
  loading: () => (
    <div className="h-[500px] flex items-center justify-center bg-gray-100 dark:bg-gray-800 rounded-lg">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary-600 border-t-transparent mx-auto"></div>
        <p className="mt-4 text-gray-600 dark:text-gray-400">Loading map...</p>
      </div>
    </div>
  ),
});

export default function HomePage() {
  // State
  const [origin, setOrigin] = useState<Coordinates | null>(null);
  const [destination, setDestination] = useState<Coordinates | null>(null);
  const [originLandmarkId, setOriginLandmarkId] = useState<string | null>(null);
  const [destinationLandmarkId, setDestinationLandmarkId] = useState<string | null>(null);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [fareResult, setFareResult] = useState<FareResult | null>(null);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passengerType, setPassengerType] = useState<PassengerType>('regular');
  const [passengerCount, setPassengerCount] = useState(1);
  const [tripMode, setTripMode] = useState<TripMode>('shared');

  // Fetch route when origin and destination change
  const fetchRoute = useCallback(async (originCoords: Coordinates, destCoords: Coordinates) => {
    setIsLoadingRoute(true);
    setError(null);

    try {
      const response = await fetch('/api/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin: originCoords, destination: destCoords }),
      });

      const data = await response.json();

      if (data.success && data.data) {
        setRoute(data.data);
        // Calculate fares
        const fares = calculateFares({
          distanceKm: data.data.distanceKm,
          passengerType,
          passengerCount,
          tripMode,
        });
        setFareResult(fares);
      } else {
        setError(data.error || 'Failed to calculate route');
        setRoute(null);
        setFareResult(null);
      }
    } catch (err) {
      console.error('Route fetch error:', err);
      setError('Network error. Please try again.');
      setRoute(null);
      setFareResult(null);
    } finally {
      setIsLoadingRoute(false);
    }
  }, [passengerType, passengerCount, tripMode]);

  // Effect to fetch route when both points are set
  useEffect(() => {
    if (origin && destination) {
      fetchRoute(origin, destination);
    }
  }, [origin, destination, fetchRoute]);

  // Recalculate fares when passenger settings change
  useEffect(() => {
    if (route) {
      const fares = calculateFares({
        distanceKm: route.distanceKm,
        passengerType,
        passengerCount,
        tripMode,
      });
      setFareResult(fares);
    }
  }, [route, passengerType, passengerCount, tripMode]);

  // Handlers - accept both Landmark (from LandmarkChips) and Coordinates + landmarkId (from LocationSearch)
  const handleOriginSelect = useCallback((arg1: Landmark | Coordinates, arg2?: string) => {
    if ('id' in arg1 && 'name' in arg1) {
      // It's a Landmark
      setOrigin(arg1.coordinates);
      setOriginLandmarkId(arg1.id);
    } else {
      // It's Coordinates
      setOrigin(arg1);
      setOriginLandmarkId(arg2 || null);
    }
  }, []);

  const handleDestinationSelect = useCallback((arg1: Landmark | Coordinates, arg2?: string) => {
    if ('id' in arg1 && 'name' in arg1) {
      // It's a Landmark
      setDestination(arg1.coordinates);
      setDestinationLandmarkId(arg1.id);
    } else {
      // It's Coordinates
      setDestination(arg1);
      setDestinationLandmarkId(arg2 || null);
    }
  }, []);

  const handleOriginClear = useCallback(() => {
    setOrigin(null);
    setOriginLandmarkId(null);
    setRoute(null);
    setFareResult(null);
  }, []);

  const handleDestinationClear = useCallback(() => {
    setDestination(null);
    setDestinationLandmarkId(null);
    setRoute(null);
    setFareResult(null);
  }, []);

  const handleMapClick = useCallback((coords: Coordinates, isOrigin: boolean) => {
    // Validate coordinates are within Tagum City bounds
    if (!validateTagumCoordinates(coords.lat, coords.lng)) {
      setError('Selected location is outside Tagum City. Please choose a location within Tagum City.');
      return;
    }
    setError(null);
    
    if (isOrigin) {
      setOrigin(coords);
      setOriginLandmarkId(null);
    } else {
      setDestination(coords);
      setDestinationLandmarkId(null);
    }
  }, []);

  const handlePassengerTypeChange = useCallback((type: PassengerType) => {
    setPassengerType(type);
  }, []);

  const handlePassengerCountChange = useCallback((count: number) => {
    setPassengerCount(count);
  }, []);

  const handleTripModeChange = useCallback((mode: TripMode) => {
    setTripMode(mode);
  }, []);

  // Get selected landmark objects
  const selectedOriginLandmark = originLandmarkId 
    ? TAGUM_LANDMARKS.find(l => l.id === originLandmarkId) 
    : null;
  const selectedDestinationLandmark = destinationLandmarkId
    ? TAGUM_LANDMARKS.find(l => l.id === destinationLandmarkId)
    : null;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-primary-600 rounded-xl flex items-center justify-center">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
                </svg>
              </div>
              <div>
                <h1 className="text-xl font-bold text-gray-900 dark:text-white">TagumFare</h1>
                <p className="text-xs text-gray-500 dark:text-gray-400">Commute Route & Fare Calculator</p>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-4 text-sm text-gray-600 dark:text-gray-400">
              <span className="px-2 py-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 rounded-full">
                Tagum City, Davao del Norte
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Panel - Inputs */}
          <div className="lg:col-span-1 space-y-6">
            {/* Origin Search */}
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-5">
              <LocationSearch
                label="Origin"
                placeholder="Search or use current location"
                value={origin}
                landmarkId={originLandmarkId}
                onSelectCoordinates={handleOriginSelect}
                onClear={handleOriginClear}
                onUseCurrentLocation={() => {
                  // Triggered when current location is set
                }}
                isOrigin={true}
              />
              
              <LandmarkChips
                selectedId={originLandmarkId}
                onSelect={handleOriginSelect}
                label="Origin"
                isOrigin={true}
              />
            </div>

            {/* Destination Search */}
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-5">
              <LocationSearch
                label="Destination"
                placeholder="Search landmark or click map"
                value={destination}
                landmarkId={destinationLandmarkId}
                onSelectCoordinates={handleDestinationSelect}
                onClear={handleDestinationClear}
                isOrigin={false}
              />
              
              <LandmarkChips
                selectedId={destinationLandmarkId}
                onSelect={handleDestinationSelect}
                label="Destination"
                isOrigin={false}
              />
            </div>

            {/* Swap Button */}
            <button
              onClick={() => {
                const tempOrigin = origin;
                const tempOriginLandmark = originLandmarkId;
                setOrigin(destination);
                setOriginLandmarkId(destinationLandmarkId);
                setDestination(tempOrigin);
                setDestinationLandmarkId(tempOriginLandmark);
              }}
              disabled={!origin || !destination}
              className="w-full py-2 px-4 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
              </svg>
              Swap Origin & Destination
            </button>

            {/* Error Display */}
            {error && (
              <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300 text-sm" role="alert">
                {error}
              </div>
            )}

            {/* Loading State */}
            {isLoadingRoute && (
              <div className="p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg text-blue-700 dark:text-blue-300 text-sm text-center" role="status">
                <div className="flex items-center justify-center gap-2">
                  <svg className="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Calculating route and fares...
                </div>
              </div>
            )}
          </div>

          {/* Right Panel - Map & Fares */}
          <div className="lg:col-span-2 space-y-6">
            {/* Map */}
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
              <div className="p-4 border-b border-gray-200 dark:border-gray-700">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                  <svg className="w-5 h-5 text-primary-600 dark:text-primary-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 4m0 0l5.447-2.724A1 1 0 0121 5.618v8.764a1 1 0 01-1.447.894L9 20m0 0v-8" />
                  </svg>
                  Interactive Map
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                  Click on map to drop pins. Drag pins to adjust. Green line shows driving route.
                </p>
              </div>
              <div className="h-[500px] p-4">
                <MapView
                  origin={origin}
                  destination={destination}
                  route={route}
                  landmarks={TAGUM_LANDMARKS}
                  onOriginChange={handleOriginSelect}
                  onDestinationChange={handleDestinationSelect}
                  onMapClick={handleMapClick}
                  selectedOriginLandmark={originLandmarkId || undefined}
                  selectedDestinationLandmark={destinationLandmarkId || undefined}
                />
              </div>
            </div>

            {/* Fare Display */}
            <FareDisplay
              fareResult={fareResult}
              distanceKm={route?.distanceKm || null}
              durationMinutes={route?.durationMinutes || null}
              passengerType={passengerType}
              passengerCount={passengerCount}
              tripMode={tripMode}
              onPassengerTypeChange={handlePassengerTypeChange}
              onPassengerCountChange={handlePassengerCountChange}
              onTripModeChange={handleTripModeChange}
            />
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm text-gray-600 dark:text-gray-400">
            <div>
              <h4 className="font-semibold text-gray-900 dark:text-white mb-2">Data Sources</h4>
              <ul className="space-y-1">
                <li>• Map: OpenStreetMap contributors</li>
                <li>• Routing: OSRM (Open Source Routing Machine)</li>
                <li>• Geocoding: Nominatim & Photon</li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-gray-900 dark:text-white mb-2">Fare Matrices (2026)</h4>
              <ul className="space-y-1">
                <li>• Tricycle: Tagum City Ordinance</li>
                <li>• Jeepney: LTFRB Sept 28, 2026</li>
                <li>• Habal-habal: Negotiated estimates</li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-gray-900 dark:text-white mb-2">Disclaimer</h4>
              <p className="text-xs">
                Fares are estimates only. Actual fares may vary based on traffic, 
                time of day, and driver discretion. Always confirm with driver before boarding.
              </p>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}