/** @type {import('next').NextConfig} */
const apiBase = (process.env.NEXT_PUBLIC_API_URL || process.env.API_URL || ' https://raktsetu-dc0g.onrender.com').replace(/\/$/, '')

const nextConfig = {
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiBase}/api/:path*` }]
  },
}
export default nextConfig
