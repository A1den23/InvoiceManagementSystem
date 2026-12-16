import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 发票附件（PDF/图片）通过 Server Action 上传，Vercel 函数请求体上限约 4.5MB
  experimental: {
    serverActions: {
      bodySizeLimit: "4.5mb",
    },
  },
  serverExternalPackages: ["unpdf"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
