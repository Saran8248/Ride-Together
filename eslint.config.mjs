import { FlatCompat } from "@eslint/eslintrc";
import { dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      ".next/**",
      ".next-e2e/**",
      "next-env.d.ts",
      "node_modules/**",
      "functions/lib/**",
      "functions/node_modules/**",
      "mobile/**",
      "ridetogether-app/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
];

export default eslintConfig;
