import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { validateCoordinates } from '@/lib/landmarks';

// Rate limiting store (shared with route API)
const rateLimitStore = new Map<string, { count: number; resetTime: number }>();

// Higher rate limit for testing (check NODE_ENV)
const isTestEnv = process.env.NODE_ENV === 'test' || process.env.PLAYWRIGHT === 'true';

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute
  const maxRequests = isTestEnv ? 1000 : 30;
  
  const record = rateLimitStore.get(ip);
  
  if (!record || now > record.resetTime) {
    rateLimitStore.set(ip, { count: 1, resetTime: now + windowMs });
    return true;
  }
  
  if (record.count >= maxRequests) {
    return false;
  }
  
  record.count++;
  return true;
}

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return request.headers.get('x-real-ip') || 'unknown';
}

// Input validation schema for reverse geocoding
const reverseGeocodeSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

// Input validation schema for forward geocoding (search)
const forwardGeocodeSchema = z.object({
  query: z.string().min(1).max(100),
});

export async function POST(request: NextRequest) {
  try {
    // Rate limiting
    const ip = getClientIp(request);
    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        { success: false, error: 'Too many requests. Please try again later.' },
        { status: 429 }
      );
    }

    // Parse and validate body
    const body = await request.json();
    
    // Determine if it's reverse geocode (lat/lng) or forward geocode (query)
    if ('lat' in body && 'lng' in body) {
      // Reverse geocoding
      const validationResult = reverseGeocodeSchema.safeParse(body);
      
      if (!validationResult.success) {
        return NextResponse.json(
          { success: false, error: 'Invalid coordinates provided' },
          { status: 400 }
        );
      }

      const { lat, lng } = validationResult.data;

      // Anti-SSRF: Validate coordinates
      if (!validateCoordinates(lat, lng)) {
        return NextResponse.json(
          { success: false, error: 'Coordinates must be within Davao del Norte region' },
          { status: 400 }
        );
      }

      // Call Nominatim reverse geocoding
      const nominatimUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
      
      const response = await fetch(nominatimUrl, {
        headers: {
          'User-Agent': 'TagumFare/1.0 (https://tagumfare.app)',
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        return NextResponse.json(
          { success: false, error: 'Geocoding service temporarily unavailable' },
          { status: 503 }
        );
      }

      const data = await response.json();

      return NextResponse.json({
        success: true,
        data: {
          name: data.display_name || 'Unknown location',
          coordinates: { lat, lng },
          address: data.address,
        },
      });
    } else if ('query' in body) {
      // Forward geocoding (search)
      const validationResult = forwardGeocodeSchema.safeParse(body);
      
      if (!validationResult.success) {
        return NextResponse.json(
          { success: false, error: 'Invalid search query' },
          { status: 400 }
        );
      }

      const { query } = validationResult.data;

      // Sanitize query - only alphanumeric, spaces, and common punctuation
      const sanitizedQuery = query.replace(/[<>\"'&]/g, '').trim();
      
      if (sanitizedQuery.length === 0) {
        return NextResponse.json(
          { success: false, error: 'Invalid search query' },
          { status: 400 }
        );
      }

      // Use Photon geocoder (faster, better for autocomplete) scoped to Tagum
      const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(sanitizedQuery + ', Tagum City, Davao del Norte, Philippines')}&limit=10&bbox=125.73,7.37,125.89,7.53`;
      
      const response = await fetch(photonUrl, {
        headers: {
          'User-Agent': 'TagumFare/1.0 (https://tagumfare.app)',
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        return NextResponse.json(
          { success: false, error: 'Search service temporarily unavailable' },
          { status: 503 }
        );
      }

      const data = await response.json();

      const results = data.features?.map((feature: any) => ({
        name: feature.properties.name || feature.properties.display_name || 'Unknown',
        coordinates: {
          lat: feature.geometry.coordinates[1],
          lng: feature.geometry.coordinates[0],
        },
        address: feature.properties,
      })) || [];

      return NextResponse.json({
        success: true,
        data: results,
      });
    } else {
      return NextResponse.json(
        { success: false, error: 'Invalid request format' },
        { status: 400 }
      );
    }
  } catch (error) {
    console.error('Geocode API error:', error);
    
    if (error instanceof Error && error.name === 'TimeoutError') {
      return NextResponse.json(
        { success: false, error: 'Geocoding request timed out' },
        { status: 504 }
      );
    }
    
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}