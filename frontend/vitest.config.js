import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { transformWithOxc } from "vite";

export default defineConfig({
    plugins: [react(), {
        name: "legacy-jsx-in-js",
        enforce: "pre",
        transform(source, id) {
            // The legacy login module uses JSX in a .js file. Transform it so
            // it remains in the coverage report even when no test imports it.
            if (id.split("?")[0].replaceAll("\\", "/").endsWith("/src/utils/pages.js")) {
                return transformWithOxc(source, id, { lang: "jsx", sourcemap: true, jsx: { runtime: "automatic" } });
            }
        },
    }],
    test: {
        environment: "jsdom",
        setupFiles: ["./tests/setup.js"],
        include: ["tests/**/*.test.{js,jsx}"],
        restoreMocks: true,
        maxWorkers: 2,
        testTimeout: 15000,
        coverage: {
            provider: "istanbul",
            include: ["src/**/*.{js,jsx}"],
            // The scanner runs from the repository root on a different agent.
            reporter: ["text", ["lcov", { projectRoot: fileURLToPath(new URL("../", import.meta.url)) }], "json-summary"],
            reportsDirectory: "coverage",
        },
    },
});
