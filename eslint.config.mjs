import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    ignores: [".binshim/**", ".next/**", "node_modules/**", "next-env.d.ts", "public/**"],
  },
];

export default eslintConfig;
