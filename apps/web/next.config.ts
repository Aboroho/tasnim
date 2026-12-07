import type { NextConfig } from 'next';

const apiOrigin = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_ORIGIN ?? 'http://127.0.0.1:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone',
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
  // Allow the Arena preview host (and any explicitly configured dev origin).
  allowedDevOrigins: (process.env.ALLOWED_DEV_ORIGINS ?? '*.e2b.app,localhost')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  async rewrites() {
    return [
      { source: '/api/v1/:path*', destination: `${apiOrigin}/api/v1/:path*` },
      { source: '/uploads/:path*', destination: `${apiOrigin}/uploads/:path*` },
      { source: '/health', destination: `${apiOrigin}/health` },
    ];
  },
};

export default nextConfig;
