import { describe, it, expect } from 'vitest';
import { calculateFares, formatPeso, roundToQuarterPeso } from '@/lib/fareCalculator';
import { FareCalculationInput } from '@/types';

describe('Fare Calculator - Unit Tests', () => {
  // Helper to create base input
  const createInput = (overrides: Partial<FareCalculationInput> = {}): FareCalculationInput => ({
    distanceKm: 0,
    passengerType: 'regular',
    passengerCount: 1,
    tripMode: 'shared',
    ...overrides,
  });

  describe('roundToQuarterPeso', () => {
    it('should round to nearest 0.25', () => {
      expect(roundToQuarterPeso(11.25)).toBe(11.25);
      expect(roundToQuarterPeso(11.26)).toBe(11.25);
      // 11.37 * 4 = 45.48 -> round = 45 -> 45/4 = 11.25
      expect(roundToQuarterPeso(11.37)).toBe(11.25);
      expect(roundToQuarterPeso(11.38)).toBe(11.5);
      expect(roundToQuarterPeso(11.12)).toBe(11.0);
      expect(roundToQuarterPeso(13.5)).toBe(13.5);
      expect(roundToQuarterPeso(13.51)).toBe(13.5);
      // 13.62 * 4 = 54.48 -> round = 54 -> 54/4 = 13.5
      expect(roundToQuarterPeso(13.62)).toBe(13.5);
      expect(roundToQuarterPeso(13.63)).toBe(13.75);
    });
  });

  describe('formatPeso', () => {
    it('should format peso amounts correctly', () => {
      expect(formatPeso(14)).toBe('₱14.00');
      expect(formatPeso(11.25)).toBe('₱11.25');
      expect(formatPeso(0)).toBe('₱0.00');
      expect(formatPeso(100.5)).toBe('₱100.50');
    });
  });

  describe('Tricycle Fare Calculations', () => {
    it('should calculate tricycle fare for 0.5 km (within first 3km)', () => {
      const input = createInput({ distanceKm: 0.5 });
      const result = calculateFares(input);
      
      // Street estimate: ₱20-25 base for <=3km
      expect(result.tricycle.baseFare).toBeGreaterThanOrEqual(20);
      expect(result.tricycle.baseFare).toBeLessThanOrEqual(25);
      expect(result.tricycle.distanceFare).toBe(0);
      expect(result.tricycle.totalPerPassenger).toBeGreaterThanOrEqual(20);
    });

    it('should calculate tricycle fare for 3.0 km (boundary - first 3km)', () => {
      const input = createInput({ distanceKm: 3.0 });
      const result = calculateFares(input);
      
      expect(result.tricycle.distanceFare).toBe(0);
      expect(result.tricycle.baseFare).toBeGreaterThanOrEqual(20);
      expect(result.tricycle.baseFare).toBeLessThanOrEqual(25);
    });

    it('should calculate tricycle fare for 3.1 km (just over 3km)', () => {
      const input = createInput({ distanceKm: 3.1 });
      const result = calculateFares(input);
      
      // Extra 0.1 km -> ceil to 1 km * ₱3-5 = ₱3-5 extra
      expect(result.tricycle.distanceFare).toBeGreaterThan(0);
      expect(result.tricycle.distanceFare).toBeLessThanOrEqual(5);
    });

    it('should calculate tricycle fare for 10 km', () => {
      const input = createInput({ distanceKm: 10 });
      const result = calculateFares(input);
      
      // 7 km extra * ₱3-5 = ₱21-35
      expect(result.tricycle.distanceFare).toBeGreaterThanOrEqual(21);
      expect(result.tricycle.distanceFare).toBeLessThanOrEqual(35);
    });

    it('should apply 20% discount for discounted passenger type', () => {
      const regularInput = createInput({ distanceKm: 5, passengerType: 'regular' });
      const discountedInput = createInput({ distanceKm: 5, passengerType: 'discounted' });
      
      const regularResult = calculateFares(regularInput);
      const discountedResult = calculateFares(discountedInput);
      
      expect(discountedResult.tricycle.discount).toBeGreaterThan(0);
      expect(discountedResult.tricycle.totalPerPassenger).toBeLessThan(regularResult.tricycle.totalPerPassenger);
    });

    it('should apply solo/pakyaw multiplier (2x)', () => {
      const sharedInput = createInput({ distanceKm: 5, tripMode: 'shared' });
      const soloInput = createInput({ distanceKm: 5, tripMode: 'solo' });
      
      const sharedResult = calculateFares(sharedInput);
      const soloResult = calculateFares(soloInput);
      
      expect(soloResult.tricycle.multiplier).toBe(2);
      expect(soloResult.tricycle.totalPerPassenger).toBeCloseTo(sharedResult.tricycle.totalPerPassenger * 2, 1);
    });

    it('should multiply total fare by passenger count for solo trips', () => {
      const input = createInput({ distanceKm: 5, tripMode: 'solo', passengerCount: 3 });
      const result = calculateFares(input);
      
      // For solo trips, multiplier = 2 (not passengerCount)
      expect(result.tricycle.multiplier).toBe(2);
      // totalPerPassenger = subtotal * 2
      // totalFare = totalPerPassenger * passengerCount
      expect(result.tricycle.totalFare).toBeCloseTo(result.tricycle.totalPerPassenger * 3, 1);
    });

    it('should not multiply per-passenger fare for shared trips with multiple passengers', () => {
      const input = createInput({ distanceKm: 5, tripMode: 'shared', passengerCount: 3 });
      const result = calculateFares(input);
      
      expect(result.tricycle.multiplier).toBe(1);
      expect(result.tricycle.totalFare).toBeCloseTo(result.tricycle.totalPerPassenger * 3, 1);
    });
  });

  describe('Traditional Jeepney / Multicab Fare Calculations', () => {
    it('should calculate fare for 0.5 km (within first 4km)', () => {
      const input = createInput({ distanceKm: 0.5 });
      const result = calculateFares(input);
      
      expect(result.traditionalJeepney.baseFare).toBe(14.00);
      expect(result.traditionalJeepney.distanceFare).toBe(0);
      expect(result.traditionalJeepney.totalPerPassenger).toBe(14.00);
    });

    it('should calculate fare for 4.0 km (boundary - first 4km)', () => {
      const input = createInput({ distanceKm: 4.0 });
      const result = calculateFares(input);
      
      expect(result.traditionalJeepney.distanceFare).toBe(0);
      expect(result.traditionalJeepney.totalPerPassenger).toBe(14.00);
    });

    it('should calculate fare for 4.1 km (just over 4km)', () => {
      const input = createInput({ distanceKm: 4.1 });
      const result = calculateFares(input);
      
      // Extra 0.1 km -> ceil to 1 km * ₱2.00
      expect(result.traditionalJeepney.distanceFare).toBe(2.00);
      expect(result.traditionalJeepney.totalPerPassenger).toBe(16.00);
    });

    it('should calculate fare for 10 km', () => {
      const input = createInput({ distanceKm: 10 });
      const result = calculateFares(input);
      
      // 6 km extra * ₱2.00 = ₱12.00
      expect(result.traditionalJeepney.distanceFare).toBe(12.00);
      expect(result.traditionalJeepney.totalPerPassenger).toBe(26.00);
    });

    it('should apply 20% discount correctly (₱14.00 -> ₱11.25)', () => {
      const input = createInput({ distanceKm: 2, passengerType: 'discounted' });
      const result = calculateFares(input);
      
      // Base ₱14.00 * 0.80 = ₱11.20 -> rounded to ₱11.25
      expect(result.traditionalJeepney.baseFare).toBe(14.00);
      expect(result.traditionalJeepney.discount).toBeCloseTo(2.80, 1);
      expect(result.traditionalJeepney.totalPerPassenger).toBe(11.25);
    });

    it('should apply discount to distance fare as well', () => {
      const input = createInput({ distanceKm: 10, passengerType: 'discounted' });
      const result = calculateFares(input);
      
      // Subtotal: 14 + 12 = 26, 20% = 5.20, discounted = 20.80 -> rounded to 20.75
      expect(result.traditionalJeepney.discount).toBeCloseTo(5.20, 1);
      expect(result.traditionalJeepney.totalPerPassenger).toBe(20.75);
    });
  });

  describe('Modern Jeepney / Aircon E-Jeep Fare Calculations', () => {
    it('should calculate fare for 0.5 km (within first 4km)', () => {
      const input = createInput({ distanceKm: 0.5 });
      const result = calculateFares(input);
      
      expect(result.modernJeepney.baseFare).toBe(17.00);
      expect(result.modernJeepney.distanceFare).toBe(0);
      expect(result.modernJeepney.totalPerPassenger).toBe(17.00);
    });

    it('should calculate fare for 4.1 km (just over 4km)', () => {
      const input = createInput({ distanceKm: 4.1 });
      const result = calculateFares(input);
      
      // Extra 0.1 km -> ceil to 1 km * ₱2.40 = ₱2.40
      // roundToQuarterPeso(2.40) = 2.50 (since 2.40 * 4 = 9.6 -> round = 10 -> 2.5)
      expect(result.modernJeepney.distanceFare).toBe(2.50);
      expect(result.modernJeepney.totalPerPassenger).toBe(19.50);
    });

    it('should apply 20% discount correctly (₱17.00 -> ₱13.50)', () => {
      const input = createInput({ distanceKm: 2, passengerType: 'discounted' });
      const result = calculateFares(input);
      
      // Base ₱17.00 * 0.80 = ₱13.60 -> rounded to ₱13.50 (nearest 0.25)
      // Discount = 17.00 * 0.20 = 3.40 -> roundToQuarterPeso(3.40) = 3.50
      expect(result.modernJeepney.baseFare).toBe(17.00);
      expect(result.modernJeepney.discount).toBe(3.50);
      expect(result.modernJeepney.totalPerPassenger).toBe(13.50);
    });

    it('should calculate correct fare for 10 km discounted', () => {
      const input = createInput({ distanceKm: 10, passengerType: 'discounted' });
      const result = calculateFares(input);
      
      // Base 17 + 6*2.40 = 17 + 14.40 = 31.40
      // distanceFare = 14.40 -> roundToQuarterPeso = 14.50
      // Subtotal = 17 + 14.50 = 31.50
      // 20% discount = 6.30 -> roundToQuarterPeso = 6.25
      // Discounted = 25.25
      expect(result.modernJeepney.totalPerPassenger).toBe(25.25);
    });
  });

  describe('Habal-Habal (Single Motor) Fare Calculations', () => {
    it('should calculate fare for 0.5 km (within first 3km)', () => {
      const input = createInput({ distanceKm: 0.5 });
      const result = calculateFares(input);
      
      expect(result.habalHabal.baseFare).toBe(25.00);
      expect(result.habalHabal.distanceFare).toBe(0);
      expect(result.habalHabal.totalPerPassenger).toBe(25.00);
    });

    it('should calculate fare for 3.1 km (just over 3km)', () => {
      const input = createInput({ distanceKm: 3.1 });
      const result = calculateFares(input);
      
      // Extra 0.1 km -> ceil to 1 km * ₱5.00
      expect(result.habalHabal.distanceFare).toBe(5.00);
      expect(result.habalHabal.totalPerPassenger).toBe(30.00);
    });

    it('should have note about negotiated fare', () => {
      const input = createInput({ distanceKm: 5 });
      const result = calculateFares(input);
      
      expect(result.habalHabal.note).toContain('Negotiate');
      expect(result.habalHabal.note).toContain('boarding');
    });

    it('should apply 20% discount (though not guaranteed in practice)', () => {
      const input = createInput({ distanceKm: 5, passengerType: 'discounted' });
      const result = calculateFares(input);
      
      expect(result.habalHabal.discount).toBeGreaterThan(0);
      expect(result.habalHabal.totalPerPassenger).toBeLessThan(30.00);
    });
  });

  describe('Input Validation', () => {
    it('should throw error for negative distance', () => {
      const input = createInput({ distanceKm: -1 });
      
      expect(() => calculateFares(input)).toThrow('Distance cannot be negative');
    });

    it('should throw error for passenger count < 1', () => {
      const input = createInput({ passengerCount: 0 });
      
      expect(() => calculateFares(input)).toThrow('Passenger count must be between 1 and 6');
    });

    it('should throw error for passenger count > 6', () => {
      const input = createInput({ passengerCount: 7 });
      
      expect(() => calculateFares(input)).toThrow('Passenger count must be between 1 and 6');
    });

    it('should accept valid passenger counts 1-6', () => {
      for (let i = 1; i <= 6; i++) {
        const input = createInput({ passengerCount: i });
        expect(() => calculateFares(input)).not.toThrow();
      }
    });
  });

  describe('Boundary Distance Tests', () => {
    const boundaryDistances = [0.5, 3.0, 3.1, 4.0, 4.1, 10.0];
    
    boundaryDistances.forEach(distance => {
      it(`should calculate all fares for ${distance} km without errors`, () => {
        const input = createInput({ distanceKm: distance });
        const result = calculateFares(input);
        
        // All vehicle types should have valid results
        expect(result.tricycle.totalPerPassenger).toBeGreaterThan(0);
        expect(result.traditionalJeepney.totalPerPassenger).toBeGreaterThan(0);
        expect(result.modernJeepney.totalPerPassenger).toBeGreaterThan(0);
        expect(result.habalHabal.totalPerPassenger).toBeGreaterThan(0);
        
        // All should have proper structure
        Object.values(result).forEach(fare => {
          expect(fare.vehicleType).toBeTruthy();
          expect(fare.baseFare).toBeGreaterThanOrEqual(0);
          expect(fare.distanceFare).toBeGreaterThanOrEqual(0);
          expect(fare.totalPerPassenger).toBeGreaterThan(0);
          expect(fare.totalFare).toBeGreaterThan(0);
        });
      });
    });
  });

  describe('Solo/Pakyaw Mode with Multiple Passengers', () => {
    it('should correctly calculate total for solo tricycle with 4 passengers', () => {
      const input = createInput({ distanceKm: 5, tripMode: 'solo', passengerCount: 4 });
      const result = calculateFares(input);
      
      // For solo tricycle: multiplier = 2 (not passengerCount)
      // totalPerPassenger = subtotal * 2
      // totalFare = totalPerPassenger * 4
      expect(result.tricycle.multiplier).toBe(2);
      expect(result.tricycle.totalFare).toBeCloseTo(result.tricycle.totalPerPassenger * 4, 1);
    });

    it('should correctly calculate total for solo jeepney with 6 passengers', () => {
      const input = createInput({ distanceKm: 8, tripMode: 'solo', passengerCount: 6 });
      const result = calculateFares(input);
      
      // For solo jeepney: multiplier = passengerCount (6)
      expect(result.traditionalJeepney.multiplier).toBe(6);
      expect(result.traditionalJeepney.totalFare).toBeCloseTo(result.traditionalJeepney.totalPerPassenger * 6, 1);
    });
  });
});