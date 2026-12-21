/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  // standalone output = small self-contained server for the Docker image
  output: "standalone",
  images: {
    unoptimized: true,
  },
}

export default nextConfig
