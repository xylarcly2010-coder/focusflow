'use client';

import React from 'react';
import { FareResult, FareBreakdown, PassengerType, TripMode } from '@/types';
import { formatPeso } from '@/lib/fareCalculator';

interface FareDisplayProps {
  fareResult: FareResult | null;
  distanceKm: number | null;
  durationMinutes: number | null;
  passengerType: PassengerType;
  passengerCount: number;
  tripMode: TripMode;
  onPassengerTypeChange: (type: PassengerType) => void;
  onPassengerCountChange: (count: number) => void;
  onTripModeChange: (mode: TripMode) => void;
}

const VEHICLE_ICONS: Record<string, React.ReactNode> = {
  'Tricycle (Tagum City)': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
      <circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>
      <path d="M5 17h14M7 17V5h10v12"/>
    </svg>
  ),
  'Traditional Jeepney / Multicab': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
      <rect x="2" y="9" width="20" height="10" rx="2"/>
      <circle cx="7" cy="21" r="2"/><circle cx="17" cy="21" r="2"/>
      <path d="M7 9V5h10v4"/>
    </svg>
  ),
  'Modern Jeepney / Aircon E-Jeep': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
      <rect x="2" y="9" width="20" height="10" rx="2"/>
      <circle cx="7" cy="21" r="2"/><circle cx="17" cy="21" r="2"/>
      <path d="M7 9V5h10v4"/>
      <path d="M12 5v-2" strokeWidth="1.5"/>
    </svg>
  ),
  'Single Motor / Habal-Habal': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
      <circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>
      <path d="M5 17h14M7 17V7c0-3 3-5 7-5s7 2 7 5v10"/>
    </svg>
  ),
};

export function FareDisplay({
  fareResult,
  distanceKm,
  durationMinutes,
  passengerType,
  passengerCount,
  tripMode,
  onPassengerTypeChange,
  onPassengerCountChange,
  onTripModeChange,
}: FareDisplayProps) {
  if (!fareResult || distanceKm === null) {
    return (
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <div className="text-center text-gray-500 dark:text-gray-400 py-12">
          <svg className="w-12 h-12 mx-auto mb-4 text-gray-300 dark:text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <p className="text-lg font-medium">Set origin and destination to calculate fares</p>
          <p className="text-sm mt-1">Use your current location or pick from landmarks</p>
        </div>
      </div>
    );
  }

  const fareEntries = Object.entries(fareResult) as [keyof FareResult, FareBreakdown][];

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
      {/* Route Summary */}
      <div className="mb-6 p-4 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-green-100 dark:bg-green-900/30 rounded-lg flex items-center justify-center">
              <svg className="w-5 h-5 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
              </svg>
            </div>
            <div>
              <p className="text-sm text-green-700 dark:text-green-300 font-medium">Route Distance</p>
              <p className="text-lg font-bold text-green-800 dark:text-green-200">{distanceKm.toFixed(1)} km</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900/30 rounded-lg flex items-center justify-center">
              <svg className="w-5 h-5 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <p className="text-sm text-blue-700 dark:text-blue-300 font-medium">Est. Travel Time</p>
              <p className="text-lg font-bold text-blue-800 dark:text-blue-200">{durationMinutes} min</p>
            </div>
          </div>
        </div>
      </div>

      {/* Passenger Controls */}
      <div className="mb-6 p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Passenger Type */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Passenger Type</label>
            <div className="flex gap-2">
              <button
                onClick={() => onPassengerTypeChange('regular')}
                className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  passengerType === 'regular'
                    ? 'bg-primary-600 text-white'
                    : 'bg-white dark:bg-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-500'
                }`}
              >
                Regular
              </button>
              <button
                onClick={() => onPassengerTypeChange('discounted')}
                className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  passengerType === 'discounted'
                    ? 'bg-primary-600 text-white'
                    : 'bg-white dark:bg-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-500'
                }`}
              >
                Student/Senior/PWD
              </button>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              20% discount applied to base fare
            </p>
          </div>

          {/* Passenger Count */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Passengers</label>
            <div className="flex items-center gap-2">
              <button
                onClick={() => onPassengerCountChange(Math.max(1, passengerCount - 1))}
                disabled={passengerCount <= 1}
                className="w-10 h-10 rounded-lg bg-white dark:bg-gray-600 border border-gray-300 dark:border-gray-500 flex items-center justify-center text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-500 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" /></svg>
              </button>
              <span className="w-12 text-center text-lg font-bold text-gray-800 dark:text-gray-200">{passengerCount}</span>
              <button
                onClick={() => onPassengerCountChange(Math.min(6, passengerCount + 1))}
                disabled={passengerCount >= 6}
                className="w-10 h-10 rounded-lg bg-white dark:bg-gray-600 border border-gray-300 dark:border-gray-500 flex items-center justify-center text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-500 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
              </button>
            </div>
          </div>

          {/* Trip Mode */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Trip Mode</label>
            <div className="flex gap-2">
              <button
                onClick={() => onTripModeChange('shared')}
                className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  tripMode === 'shared'
                    ? 'bg-primary-600 text-white'
                    : 'bg-white dark:bg-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-500'
                }`}
              >
                Shared
              </button>
              <button
                onClick={() => onTripModeChange('solo')}
                className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  tripMode === 'solo'
                    ? 'bg-primary-600 text-white'
                    : 'bg-white dark:bg-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-500'
                }`}
              >
                Solo / Pakyaw
              </button>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Solo = private hire (× passenger count)
            </p>
          </div>
        </div>
      </div>

      {/* Fare Cards */}
      <div className="space-y-4">
        {fareEntries.map(([key, fare]) => (
          <FareCard key={key} fare={fare} passengerCount={passengerCount} tripMode={tripMode} />
        ))}
      </div>

      {/* Disclaimer */}
      <div className="mt-6 p-3 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg border border-yellow-200 dark:border-yellow-800">
        <p className="text-xs text-yellow-800 dark:text-yellow-300">
          <strong>Note:</strong> Fares are estimates based on 2026 LTFRB matrices and local ordinances. 
          Actual fares may vary. Always confirm with driver before boarding. 
          Habal-habal fares are negotiated estimates — agree on price before riding.
        </p>
      </div>
    </div>
  );
}

function FareCard({ fare, passengerCount, tripMode }: { fare: FareBreakdown; passengerCount: number; tripMode: TripMode }) {
  const icon = VEHICLE_ICONS[fare.vehicleType] || '';
  const isSolo = tripMode === 'solo';

  return (
    <div className="bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600 p-4 hover:border-primary-300 dark:hover:border-primary-700 transition-colors">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 bg-primary-100 dark:bg-primary-900/30 rounded-lg flex items-center justify-center flex-shrink-0 text-primary-600 dark:text-primary-400">
          {icon}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-4 mb-2">
            <h3 className="font-semibold text-gray-800 dark:text-gray-200 truncate">{fare.vehicleType}</h3>
            <div className="text-right flex-shrink-0">
              <p className="text-2xl font-bold text-primary-600 dark:text-primary-400">{fare.totalFare.toFixed(2)}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Total for {passengerCount} passenger{passengerCount > 1 ? 's' : ''}</p>
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-2 text-sm mb-2">
            <div>
              <span className="text-gray-500 dark:text-gray-400">Base Fare:</span>
              <span className="font-medium text-gray-800 dark:text-gray-200 ml-1">₱{fare.baseFare.toFixed(2)}</span>
            </div>
            <div>
              <span className="text-gray-500 dark:text-gray-400">Distance:</span>
              <span className="font-medium text-gray-800 dark:text-gray-200 ml-1">₱{fare.distanceFare.toFixed(2)}</span>
            </div>
            {fare.discount > 0 && (
              <>
                <div>
                  <span className="text-gray-500 dark:text-gray-400">Discount (20%):</span>
                  <span className="font-medium text-green-600 dark:text-green-400 ml-1">-₱{fare.discount.toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-gray-500 dark:text-gray-400">Per Passenger:</span>
                  <span className="font-medium text-gray-800 dark:text-gray-200 ml-1">₱{fare.totalPerPassenger.toFixed(2)}</span>
                </div>
              </>
            )}
          </div>

          {fare.note && (
            <p className="text-xs text-gray-500 dark:text-gray-400 italic">{fare.note}</p>
          )}

          {isSolo && passengerCount > 1 && (
            <p className="text-xs text-orange-600 dark:text-orange-400 mt-1">
              Solo/Pakyaw: Base fare × {passengerCount} passengers = Private hire rate
            </p>
          )}
        </div>
      </div>
    </div>
  );
}