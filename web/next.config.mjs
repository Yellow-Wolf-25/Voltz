/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  webpack: (config) => {
    config.externals.push("pino-pretty", "lokijs", "encoding");
    config.resolve.fallback = {
      ...config.resolve.fallback,
      "@stripe/stripe-js": false,
      "@farcaster/mini-app-solana": false,
      "@abstract-foundation/agw-client": false,
      permissionless: false,
    };
    return config;
  },
};

export default nextConfig;
