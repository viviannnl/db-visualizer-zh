import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 纯静态导出：没有后端，不需要 Node 服务器
  output: "export",
  images: { unoptimized: true },
  trailingSlash: true,

  // 阶段 A 的代码按 ESM 写法带 .js 后缀引用同目录的 .ts（这样 tsx / vitest / tsc 都认），
  // 打包时把它们对回源码文件。
  webpack: (config) => {
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      ".js": [".ts", ".tsx", ".js"],
    };
    return config;
  },
};

export default nextConfig;