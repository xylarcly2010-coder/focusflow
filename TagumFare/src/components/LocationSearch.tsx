'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Landmark, Coordinates, GeocodeResult } from '@/types';
import { TAGUM_LANDMARKS, searchLandmarks } from '@/lib/landmarks';

interface LocationSearchProps {
  label: string;
  placeholder: string;
  value: Coordinates | null;
  landmarkId: string | null;
  onSelectCoordinates: (coords: Coordinates, landmarkId?: string) => void;
  onClear: () => void;
  onUseCurrentLocation?: () => void;
  isOrigin?: boolean;
  disabled?: boolean;
}

export function LocationSearch({
  label,
  placeholder,
  value,
  landmarkId,
  onSelectCoordinates,
  onClear,
  onUseCurrentLocation,
  isOrigin = true,
  disabled = false,
}: LocationSearchProps) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<(Landmark | GeocodeResult)[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);

  // Get display value for input
  const displayValue = landmarkId 
    ? TAGUM_LANDMARKS.find(l => l.id === landmarkId)?.name 
    : value 
      ? query || `${value.lat.toFixed(4)}, ${value.lng.toFixed(4)}`
      : '';

  // Fetch search suggestions from API
  const fetchSuggestions = useCallback(async (searchQuery: string) => {
    if (searchQuery.length < 2) {
      setSuggestions(searchLandmarks(searchQuery));
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch('/api/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: searchQuery }),
      });

      const data = await response.json();
      if (data.success && data.data) {
        // Combine API results with local landmarks
        const localResults = searchLandmarks(searchQuery);
        const combined = [...localResults, ...data.data];
        // Deduplicate by coordinates
        const unique = combined.filter((item, index, self) => 
          index === self.findIndex(i => 
            Math.abs(i.coordinates.lat - item.coordinates.lat) < 0.0001 &&
            Math.abs(i.coordinates.lng - item.coordinates.lng) < 0.0001
          )
        );
        setSuggestions(unique.slice(0, 10));
      } else {
        setSuggestions(searchLandmarks(searchQuery));
      }
    } catch (error) {
      console.error('Search error:', error);
      setSuggestions(searchLandmarks(searchQuery));
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchSuggestions(query);
    }, 200);

    return () => clearTimeout(timer);
  }, [query, fetchSuggestions]);

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!showSuggestions || suggestions.length === 0) return;

      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          setSelectedIndex(prev => Math.min(prev + 1, suggestions.length - 1));
          break;
        case 'ArrowUp':
          e.preventDefault();
          setSelectedIndex(prev => Math.max(prev - 1, -1));
          break;
        case 'Enter':
          e.preventDefault();
          if (selectedIndex >= 0) {
            handleSelect(suggestions[selectedIndex]);
          }
          break;
        case 'Escape':
          setShowSuggestions(false);
          setSelectedIndex(-1);
          break;
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [showSuggestions, suggestions, selectedIndex]);

  const handleSelect = (item: Landmark | GeocodeResult) => {
    onSelectCoordinates(item.coordinates, 'id' in item ? item.id : undefined);
    setQuery(item.name);
    setShowSuggestions(false);
    setSelectedIndex(-1);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newQuery = e.target.value;
    setQuery(newQuery);
    setShowSuggestions(true);
    setSelectedIndex(-1);
    
    // If user clears input, clear the selection
    if (!newQuery.trim()) {
      onClear();
    }
  };

  const handleFocus = () => {
    if (query.trim() || suggestions.length > 0) {
      setShowSuggestions(true);
    }
  };

  const handleBlur = () => {
    // Delay to allow click on suggestion
    setTimeout(() => setShowSuggestions(false), 200);
  };

  const handleCurrentLocation = async () => {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser');
      return;
    }

    setIsLoading(true);
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0,
        });
      });

      const coords = {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
      };

      // Reverse geocode to get address
      try {
        const response = await fetch('/api/geocode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(coords),
        });
        const data = await response.json();
        if (data.success && data.data) {
          setQuery(data.data.name);
        } else {
          setQuery('Current Location');
        }
      } catch {
        setQuery('Current Location');
      }

      onSelectCoordinates(coords);
      setShowSuggestions(false);
      if (onUseCurrentLocation) {
        onUseCurrentLocation();
      }
    } catch (error) {
      if (error instanceof GeolocationPositionError) {
        switch (error.code) {
          case error.PERMISSION_DENIED:
            alert('Location permission denied. Please enable location access or select a landmark manually.');
            break;
          case error.TIMEOUT:
            alert('Location request timed out. Please try again or select a landmark manually.');
            break;
          default:
            alert('Unable to get your location. Please select a landmark manually.');
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  const hasValue = !!value || !!landmarkId;

  return (
    <div className="relative">
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
        {label}
      </label>
      <div className="relative">
        <div className="relative">
          {onUseCurrentLocation && (
            <button
              type="button"
              onClick={handleCurrentLocation}
              disabled={disabled || isLoading}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700"
              aria-label="Use current location"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
              </svg>
            </button>
          )}
          <input
            ref={inputRef}
            type="text"
            value={query || displayValue}
            onChange={handleInputChange}
            onFocus={handleFocus}
            onBlur={handleBlur}
            placeholder={placeholder}
            disabled={disabled}
            className={`w-full pl-${onUseCurrentLocation ? '12' : '4'} pr-10 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed`}
            aria-autocomplete="list"
            aria-controls="suggestions"
            aria-expanded={showSuggestions}
            role="combobox"
          />
          {hasValue && (
            <button
              type="button"
              onClick={onClear}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700"
              aria-label="Clear location"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {/* Suggestions Dropdown */}
        {showSuggestions && suggestions.length > 0 && (
          <div
            ref={suggestionsRef}
            id="suggestions"
            className="absolute z-50 w-full mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded-lg shadow-lg max-h-60 overflow-auto"
            role="listbox"
          >
            {suggestions.map((item, index) => (
              <button
                key={`${item.coordinates.lat}-${item.coordinates.lng}`}
                type="button"
                onClick={() => handleSelect(item)}
                onMouseEnter={() => setSelectedIndex(index)}
                className={`w-full px-4 py-3 text-left transition-colors ${
                  index === selectedIndex
                    ? 'bg-primary-50 dark:bg-primary-900/30'
                    : 'hover:bg-gray-50 dark:hover:bg-gray-700'
                }`}
                role="option"
                aria-selected={index === selectedIndex}
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center flex-shrink-0">
                    <svg className="w-4 h-4 text-primary-600 dark:text-primary-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 dark:text-gray-100 truncate">{item.name}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                      {item.coordinates.lat.toFixed(4)}, {item.coordinates.lng.toFixed(4)}
                    </p>
                  </div>
                  {landmarkId === ('id' in item ? item.id : '') && (
                    <svg className="w-5 h-5 text-primary-600 dark:text-primary-400 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                    </svg>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}

        {showSuggestions && suggestions.length === 0 && !isLoading && query.length >= 2 && (
          <div className="absolute z-50 w-full mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded-lg shadow-lg p-4">
            <p className="text-gray-500 dark:text-gray-400 text-center">No results found. Try a different search or click on the map.</p>
          </div>
        )}
      </div>
    </div>
  );
}