import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { validateCoordinates } from '@/lib/landmarks';

// Rate limiting store (in production, use Redis or similar)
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

// Input validation schema
const routeSchema = z.object({
  origin: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  destination: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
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
    const validationResult = routeSchema.safeParse(body);
    
    if (!validationResult.success) {
      return NextResponse.json(
        { success: false, error: 'Invalid coordinates provided' },
        { status: 400 }
      );
    }

    const { origin, destination } = validationResult.data;

    // Anti-SSRF: Validate coordinates are within Davao del Norte bounds
    if (!validateCoordinates(origin.lat, origin.lng)) {
      return NextResponse.json(
        { success: false, error: 'Origin coordinates must be within Davao del Norte region' },
        { status: 400 }
      );
    }

    if (!validateCoordinates(destination.lat, destination.lng)) {
      return NextResponse.json(
        { success: false, error: 'Destination coordinates must be within Davao del Norte region' },
        { status: 400 }
      );
    }

    // Call OSRM routing API
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=false`;
    
    const response = await fetch(osrmUrl, {
      headers: {
        'User-Agent': 'TagumFare/1.0 (https://tagumfare.app)',
      },
      // Timeout after 10 seconds
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      console.error('OSRM API error:', response.status, response.statusText);
      return NextResponse.json(
        { success: false, error: 'Routing service temporarily unavailable' },
        { status: 503 }
      );
    }

    const data = await response.json();

    if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
      return NextResponse.json(
        { success: false, error: 'No route found between the specified locations' },
        { status: 404 }
      );
    }

    const route = data.routes[0];
    const distanceKm = route.distance / 1000;
    const durationMinutes = route.duration / 60;
    
    // Convert GeoJSON coordinates (lng,lat) to (lat,lng) for Leaflet
    const geometry = route.geometry.coordinates.map((coord: [number, number]) => [coord[1], coord[0]] as [number, number]);

    return NextResponse.json({
      success: true,
      data: {
        distanceKm: Math.round(distanceKm * 100) / 100,
        durationMinutes: Math.round(durationMinutes),
        geometry,
      },
    });
  } catch (error) {
    // Don't leak stack traces in production
    console.error('Route API error:', error);
    
    if (error instanceof Error && error.name === 'TimeoutError') {
      return NextResponse.json(
        { success: false, error: 'Routing request timed out' },
        { status: 504 }
      );
    }
    
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}