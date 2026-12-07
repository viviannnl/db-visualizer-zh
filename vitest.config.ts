import path from "node:path";
import { defineConfig } from "vitest/config";

/** 让测试也能用 @/ 这个前缀，和 app/components 里的写法一致。 */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(process.cwd()),
    },
  },
});