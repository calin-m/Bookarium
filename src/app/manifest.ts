import type { MetadataRoute } from 'next';
import { SITE_CONFIG } from '@/config/site-config';

/**
 * @module src/app/manifest
 * @scope Progressive Web App (PWA) Web App Manifest configuring standalone display, theme colors, and multi-resolution icons.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/?source=pwa',
    scope: '/',
    name: 'Bookarium',
    short_name: 'Bookarium',
    description: SITE_CONFIG.DESCRIPTION,
    start_url: '/',
    display: 'standalone',
    background_color: '#f9f8f6',
    theme_color: '#0e1117',
    orientation: 'any',
    categories: ['books', 'education', 'literature', 'reference'],
    icons: [
      {
        src: '/icon.svg?v=4',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: '/icons/icon-192.png?v=4',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png?v=4',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-1024.png?v=4',
        sizes: '1024x1024',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-192.png?v=4',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon-maskable-512.png?v=4',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

