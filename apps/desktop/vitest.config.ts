import { defineConfig } from "vitest/config";
import { resolve } from "path";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["tests/**/*.{test,spec}.{js,ts,tsx}"],
    exclude: ["node_modules", ".vite", "out"],
    setupFiles: ["./tests/setup.ts"],
    testTimeout: 30000, // 30 seconds for full app initialization
    hookTimeout: 30000,
    // テストファイルを1つずつ実行する。複数のファイルが同時に SQLite のテスト DB を開くと
    // 「SQLITE_BUSY: database is locked」で不定期に失敗する（以前の threads: false は今の vitest では効かない）。
    fileParallelism: false,
    // Isolate environment for each test file
    isolate: true,
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
      "@db": resolve(__dirname, "src/db"),
      "@main": resolve(__dirname, "src/main"),
      "@services": resolve(__dirname, "src/services"),
      "@utils": resolve(__dirname, "src/utils"),
      // "@trpc" を丸ごと別名にすると、npm の @trpc/server・@trpc/react-query まで src/trpc に
      // 書き換えられ、ブラウザ環境（happy-dom）のテストで解決に失敗する。使っている2つだけを別名にする。
      "@trpc/router": resolve(__dirname, "src/trpc/router"),
      "@trpc/context": resolve(__dirname, "src/trpc/context"),
    },
  },
});
