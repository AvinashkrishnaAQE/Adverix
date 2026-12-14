/** @type {import('next').NextConfig} */
const API_URL = process.env.API_URL || 'http://localhost:4100';

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Long campaign polls and connection tests go through this proxy.
  experimental: { proxyTimeout: 2 * 60 * 1000 },
  async redirects() {
    return [{ source: '/', destination: '/projects', permanent: false }];
  },
  // Browser calls /api/* on the web origin; Next forwards them to the backend (no CORS, same-site cookies).
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/api/:path*` }];
  },
};

module.exports = nextConfig;
