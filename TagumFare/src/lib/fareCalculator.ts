import { FareCalculationInput, FareBreakdown, FareResult } from '@/types';

/**
 * Rounds to nearest 0.25 (Philippine currency rounding for discounted fares)
 */
export function roundToQuarterPeso(amount: number): number {
  return Math.round(amount * 4) / 4;
}

/**
 * Calculates tricycle fare based on Tagum City local ordinance vs street estimate
 */
function calculateTricycleFare(input: FareCalculationInput): FareBreakdown {
  const { distanceKm, passengerType, passengerCount, tripMode } = input;
  
  // Official ordinance: ₱17.00 first 3km + ₱2.00 per succeeding km
  const officialBaseFare = 17.00;
  const officialPerKm = 2.00;
  
  // Street estimate: ₱20-25 for <=3km, +₱3-5/km beyond 3km
  const streetBaseMin = 20.00;
  const streetBaseMax = 25.00;
  const streetPerKmMin = 3.00;
  const streetPerKmMax = 5.00;
  
  // Calculate official fare
  let officialDistanceFare = 0;
  if (distanceKm > 3) {
    officialDistanceFare = Math.ceil(distanceKm - 3) * officialPerKm;
  }
  const officialTotal = officialBaseFare + officialDistanceFare;
  
  // Calculate street estimate range
  let streetDistanceFareMin = 0;
  let streetDistanceFareMax = 0;
  if (distanceKm > 3) {
    const extraKm = Math.ceil(distanceKm - 3);
    streetDistanceFareMin = extraKm * streetPerKmMin;
    streetDistanceFareMax = extraKm * streetPerKmMax;
  }
  
  // For display, use the midpoint of street estimate
  const streetBaseFare = (streetBaseMin + streetBaseMax) / 2;
  const streetDistanceFare = (streetDistanceFareMin + streetDistanceFareMax) / 2;
  const streetTotal = streetBaseFare + streetDistanceFare;
  
  // Apply passenger type discount (20% for discounted)
  const discountRate = passengerType === 'discounted' ? 0.20 : 0;
  
  // Apply trip mode multiplier (Solo/Special = 2x for private hire)
  const tripMultiplier = tripMode === 'solo' ? 2 : 1;
  
  // Use street estimate as the practical fare
  const baseFare = streetBaseFare;
  const distanceFare = roundToQuarterPeso(streetDistanceFare);
  const subtotal = baseFare + distanceFare;
  const discount = roundToQuarterPeso(subtotal * discountRate);
  const discountedSubtotal = subtotal - discount;
  const totalPerPassenger = roundToQuarterPeso(discountedSubtotal * tripMultiplier);
  const totalFare = roundToQuarterPeso(totalPerPassenger * passengerCount);
  
  return {
    vehicleType: 'Tricycle (Tagum City)',
    baseFare: roundToQuarterPeso(baseFare),
    distanceFare,
    discount,
    multiplier: tripMultiplier,
    totalPerPassenger,
    totalFare,
    note: tripMode === 'solo' 
      ? 'Solo/Special trip (Pakyaw) - private hire rate' 
      : 'Shared ride estimate (street rate). Official ordinance: ₱17.00 first 3km + ₱2.00/km',
  };
}

/**
 * Calculates traditional jeepney/multicab fare (LTFRB Sept 28, 2026 Matrix)
 */
function calculateTraditionalJeepneyFare(input: FareCalculationInput): FareBreakdown {
  const { distanceKm, passengerType, passengerCount, tripMode } = input;
  
  const baseFare = 14.00;
  const perKm = 2.00;
  const firstKmThreshold = 4;
  
  let distanceFare = 0;
  if (distanceKm > firstKmThreshold) {
    distanceFare = Math.ceil(distanceKm - firstKmThreshold) * perKm;
  }
  
  // Round distanceFare before using in subtotal
  distanceFare = roundToQuarterPeso(distanceFare);
  
  const subtotal = baseFare + distanceFare;
  const discountRate = passengerType === 'discounted' ? 0.20 : 0;
  const discount = roundToQuarterPeso(subtotal * discountRate);
  const discountedSubtotal = subtotal - discount;
  
  const tripMultiplier = tripMode === 'solo' ? passengerCount : 1;
  const totalPerPassenger = roundToQuarterPeso(discountedSubtotal * tripMultiplier);
  const totalFare = roundToQuarterPeso(totalPerPassenger * passengerCount);
  
  return {
    vehicleType: 'Traditional Jeepney / Multicab',
    baseFare: roundToQuarterPeso(baseFare),
    distanceFare,
    discount,
    multiplier: tripMultiplier,
    totalPerPassenger,
    totalFare,
    note: 'LTFRB Matrix (Sept 28, 2026): ₱14.00 first 4km + ₱2.00/km. 20% discount for Student/Senior/PWD.',
  };
}

/**
 * Calculates modern jeepney/aircon e-jeep fare (LTFRB Sept 28, 2026 Matrix)
 */
function calculateModernJeepneyFare(input: FareCalculationInput): FareBreakdown {
  const { distanceKm, passengerType, passengerCount, tripMode } = input;
  
  const baseFare = 17.00;
  const perKm = 2.40;
  const firstKmThreshold = 4;
  
  let distanceFare = 0;
  if (distanceKm > firstKmThreshold) {
    distanceFare = Math.ceil(distanceKm - firstKmThreshold) * perKm;
  }
  
  // Round distanceFare before using in subtotal
  distanceFare = roundToQuarterPeso(distanceFare);
  
  const subtotal = baseFare + distanceFare;
  const discountRate = passengerType === 'discounted' ? 0.20 : 0;
  const discount = roundToQuarterPeso(subtotal * discountRate);
  const discountedSubtotal = subtotal - discount;
  
  const tripMultiplier = tripMode === 'solo' ? passengerCount : 1;
  const totalPerPassenger = roundToQuarterPeso(discountedSubtotal * tripMultiplier);
  const totalFare = roundToQuarterPeso(totalPerPassenger * passengerCount);
  
  return {
    vehicleType: 'Modern Jeepney / Aircon E-Jeep',
    baseFare: roundToQuarterPeso(baseFare),
    distanceFare,
    discount,
    multiplier: tripMultiplier,
    totalPerPassenger,
    totalFare,
    note: 'LTFRB Matrix (Sept 28, 2026): ₱17.00 first 4km + ₱2.40/km. 20% discount for Student/Senior/PWD.',
  };
}

/**
 * Calculates habal-habal (single motor) fare - unregulated estimate
 */
function calculateHabalHabalFare(input: FareCalculationInput): FareBreakdown {
  const { distanceKm, passengerType, passengerCount, tripMode } = input;
  
  const baseFare = 25.00;
  const perKm = 5.00;
  const firstKmThreshold = 3;
  
  let distanceFare = 0;
  if (distanceKm > firstKmThreshold) {
    distanceFare = Math.ceil(distanceKm - firstKmThreshold) * perKm;
  }
  
  // Round distanceFare before using in subtotal
  distanceFare = roundToQuarterPeso(distanceFare);
  
  const subtotal = baseFare + distanceFare;
  const discountRate = passengerType === 'discounted' ? 0.20 : 0;
  const discount = roundToQuarterPeso(subtotal * discountRate);
  const discountedSubtotal = subtotal - discount;
  
  const tripMultiplier = tripMode === 'solo' ? passengerCount : 1;
  const totalPerPassenger = roundToQuarterPeso(discountedSubtotal * tripMultiplier);
  const totalFare = roundToQuarterPeso(totalPerPassenger * passengerCount);
  
  return {
    vehicleType: 'Single Motor / Habal-Habal',
    baseFare: roundToQuarterPeso(baseFare),
    distanceFare,
    discount,
    multiplier: tripMultiplier,
    totalPerPassenger,
    totalFare,
    note: 'Unregulated estimate: ₱25.00 base up to 3km + ₱5.00/km. Negotiate fare before boarding. 20% discount not guaranteed.',
  };
}

/**
 * Main fare calculation function - pure, deterministic, unit-testable
 */
export function calculateFares(input: FareCalculationInput): FareResult {
  // Validate inputs
  if (input.distanceKm < 0) {
    throw new Error('Distance cannot be negative');
  }
  if (input.passengerCount < 1 || input.passengerCount > 6) {
    throw new Error('Passenger count must be between 1 and 6');
  }
  
  return {
    tricycle: calculateTricycleFare(input),
    traditionalJeepney: calculateTraditionalJeepneyFare(input),
    modernJeepney: calculateModernJeepneyFare(input),
    habalHabal: calculateHabalHabalFare(input),
  };
}

/**
 * Helper to format Philippine Peso
 */
export function formatPeso(amount: number): string {
  return `₱${amount.toFixed(2)}`;
}