'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import L, { Map, TileLayer, Marker, Polyline, Icon, LatLngExpression, LatLngBoundsExpression } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Landmark, Coordinates, RouteResult } from '@/types';

// Fix Leaflet marker icon paths
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete (Icon.Default.prototype as any)._getIconUrl;
Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

interface MapViewProps {
  origin: Coordinates | null;
  destination: Coordinates | null;
  route: RouteResult | null;
  landmarks: Landmark[];
  onOriginChange: (coords: Coordinates) => void;
  onDestinationChange: (coords: Coordinates) => void;
  onMapClick: (coords: Coordinates, isOrigin: boolean) => void;
  selectedOriginLandmark?: string;
  selectedDestinationLandmark?: string;
}

const TAGUM_CENTER: LatLngExpression = [7.4478, 125.8078];
const DEFAULT_ZOOM = 13;

export function MapView({
  origin,
  destination,
  route,
  landmarks,
  onOriginChange,
  onDestinationChange,
  onMapClick,
  selectedOriginLandmark,
  selectedDestinationLandmark,
}: MapViewProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<Map | null>(null);
  const originMarkerRef = useRef<Marker | null>(null);
  const destinationMarkerRef = useRef<Marker | null>(null);
  const routePolylineRef = useRef<Polyline | null>(null);
  const landmarkMarkersRef = useRef<Marker[]>([]);
  const [isMapReady, setIsMapReady] = useState(false);

  // Initialize map
  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;

    const map = L.map(mapRef.current, {
      center: TAGUM_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    mapInstanceRef.current = map;
    setIsMapReady(true);

    // Add landmark markers
    landmarks.forEach((landmark) => {
      const isSelectedOrigin = landmark.id === selectedOriginLandmark;
      const isSelectedDest = landmark.id === selectedDestinationLandmark;
      
      const marker = L.marker([landmark.coordinates.lat, landmark.coordinates.lng], {
        icon: L.divIcon({
          className: 'landmark-marker',
          html: `
            <div class="landmark-pin ${isSelectedOrigin ? 'selected-origin' : ''} ${isSelectedDest ? 'selected-dest' : ''}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
                <circle cx="12" cy="10" r="3"/>
              </svg>
            </div>
          `,
          iconSize: [28, 28],
          iconAnchor: [14, 28],
        }),
        title: landmark.name,
      }).addTo(map);

      marker.bindTooltip(landmark.name, {
        permanent: false,
        direction: 'top',
        offset: [0, -10],
      });

      landmarkMarkersRef.current.push(marker);
    });

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      setIsMapReady(false);
    };
  }, []);

  // Update origin marker
  useEffect(() => {
    if (!mapInstanceRef.current || !isMapReady) return;

    if (originMarkerRef.current) {
      mapInstanceRef.current.removeLayer(originMarkerRef.current);
      originMarkerRef.current = null;
    }

    if (origin) {
      const marker = L.marker([origin.lat, origin.lng], {
        draggable: true,
        icon: L.divIcon({
          className: 'origin-marker',
          html: `
            <div class="origin-pin">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
                <circle cx="12" cy="10" r="3" fill="currentColor"/>
              </svg>
            </div>
          `,
          iconSize: [36, 36],
          iconAnchor: [18, 36],
        }),
        title: 'Origin - Drag to adjust',
      }).addTo(mapInstanceRef.current);

      marker.on('dragend', (e) => {
        const coords = e.target.getLatLng();
        onOriginChange({ lat: coords.lat, lng: coords.lng });
      });

      originMarkerRef.current = marker;
    }
  }, [origin, isMapReady, onOriginChange]);

  // Update destination marker
  useEffect(() => {
    if (!mapInstanceRef.current || !isMapReady) return;

    if (destinationMarkerRef.current) {
      mapInstanceRef.current.removeLayer(destinationMarkerRef.current);
      destinationMarkerRef.current = null;
    }

    if (destination) {
      const marker = L.marker([destination.lat, destination.lng], {
        draggable: true,
        icon: L.divIcon({
          className: 'destination-marker',
          html: `
            <div class="destination-pin">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
                <circle cx="12" cy="10" r="3" fill="currentColor"/>
              </svg>
            </div>
          `,
          iconSize: [36, 36],
          iconAnchor: [18, 36],
        }),
        title: 'Destination - Drag to adjust',
      }).addTo(mapInstanceRef.current);

      marker.on('dragend', (e) => {
        const coords = e.target.getLatLng();
        onDestinationChange({ lat: coords.lat, lng: coords.lng });
      });

      destinationMarkerRef.current = marker;
    }
  }, [destination, isMapReady, onDestinationChange]);

  // Update route polyline
  useEffect(() => {
    if (!mapInstanceRef.current || !isMapReady) return;

    if (routePolylineRef.current) {
      mapInstanceRef.current.removeLayer(routePolylineRef.current);
      routePolylineRef.current = null;
    }

    if (route && route.geometry.length > 0) {
      const polyline = L.polyline(route.geometry, {
        color: '#16a34a',
        weight: 5,
        opacity: 0.8,
        lineCap: 'round',
        lineJoin: 'round',
        dashArray: '10, 5',
      }).addTo(mapInstanceRef.current);

      // Fit bounds to route with padding
      const bounds = polyline.getBounds() as LatLngBoundsExpression;
      mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50] });

      routePolylineRef.current = polyline;
    } else if (origin && destination) {
      // Fit bounds to both markers
      const bounds: LatLngBoundsExpression = [
        [origin.lat, origin.lng],
        [destination.lat, destination.lng],
      ];
      mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50] });
    }
  }, [route, origin, destination, isMapReady]);

  // Handle map click for pin drop
  const handleMapClick = useCallback((e: L.LeafletMouseEvent) => {
    if (!isMapReady) return;
    
    const coords = { lat: e.latlng.lat, lng: e.latlng.lng };
    
    // Determine which pin to drop based on what's already set
    const hasOrigin = !!origin;
    const hasDestination = !!destination;
    
    if (!hasOrigin) {
      onMapClick(coords, true);
    } else if (!hasDestination) {
      onMapClick(coords, false);
    }
  }, [isMapReady, origin, destination, onMapClick]);

  useEffect(() => {
    if (!mapInstanceRef.current || !isMapReady) return;
    
    mapInstanceRef.current.on('click', handleMapClick);
    
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.off('click', handleMapClick);
      }
    };
  }, [handleMapClick, isMapReady]);

  // Update landmark marker selection state
  useEffect(() => {
    landmarkMarkersRef.current.forEach((marker) => {
      const element = marker.getElement();
      if (element) {
        element.classList.remove('selected-origin', 'selected-dest');
      }
    });
  }, [selectedOriginLandmark, selectedDestinationLandmark]);

  return (
    <div
      ref={mapRef}
      className="w-full h-full min-h-[400px] rounded-lg overflow-hidden"
      role="application"
      aria-label="Interactive map of Tagum City showing route and fare calculation"
    />
  );
}