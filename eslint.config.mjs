import { FlatCompat } from "@eslint/eslintrc";
const compat = new FlatCompat({ baseDirectory: import.meta.dirname });
export default [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  { rules: { complexity: ["warn", 30] } },
  { ignores: [".next/**", "node_modules/**", "scripts/**"] },
];
