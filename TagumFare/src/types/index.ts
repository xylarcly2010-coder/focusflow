export interface Coordinates {
  lat: number;
  lng: number;
}

export interface Location {
  name: string;
  coordinates: Coordinates;
}

export interface RouteResult {
  distanceKm: number;
  durationMinutes: number;
  geometry: [number, number][];
}

export type PassengerType = 'regular' | 'discounted';
export type TripMode = 'shared' | 'solo';

export interface FareCalculationInput {
  distanceKm: number;
  passengerType: PassengerType;
  passengerCount: number;
  tripMode: TripMode;
}

export interface FareBreakdown {
  vehicleType: string;
  baseFare: number;
  distanceFare: number;
  discount: number;
  multiplier: number;
  totalPerPassenger: number;
  totalFare: number;
  note?: string;
}

export interface FareResult {
  tricycle: FareBreakdown;
  traditionalJeepney: FareBreakdown;
  modernJeepney: FareBreakdown;
  habalHabal: FareBreakdown;
}

export interface Landmark {
  id: string;
  name: string;
  coordinates: Coordinates;
}

export interface GeocodeResult {
  name: string;
  coordinates: Coordinates;
  address?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}