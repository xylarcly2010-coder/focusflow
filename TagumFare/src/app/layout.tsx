import type { Metadata } from 'next';
import './globals.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'TagumFare - Commute Route & Fare Calculator for Tagum City',
  description: 'Calculate commute routes and fares for tricycles, jeepneys, and habal-habal in Tagum City, Davao del Norte. Uses official 2026 LTFRB fare matrices.',
  keywords: ['Tagum City', 'fare calculator', 'commute', 'tricycle', 'jeepney', 'habal-habal', 'Davao del Norte', 'LTFRB'],
  authors: [{ name: 'TagumFare' }],
  openGraph: {
    title: 'TagumFare - Tagum City Commute Fare Calculator',
    description: 'Calculate routes and fares for all transport modes in Tagum City',
    type: 'website',
    locale: 'en_PH',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://unpkg.com" />
        <link rel="preconnect" href="https://tile.openstreetmap.org" />
        <link rel="preconnect" href="https://router.project-osrm.org" />
        <link rel="preconnect" href="https://nominatim.openstreetmap.org" />
        <link rel="preconnect" href="https://photon.komoot.io" />
      </head>
      <body className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 antialiased">
        {children}
      </body>
    </html>
  );
}