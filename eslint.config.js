import js from "@eslint/js";
import hooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

/* Solo lo que caza fallos. El estilo no se discute aquí, y los tipos ya los
 * mira `tsc`. */
export default tseslint.config(
  { ignores: ["dist", "node_modules", "src-tauri"] },
  {
    files: ["frontend/src/**/*.{ts,tsx}"],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    plugins: { "react-hooks": hooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      /* Lo que cruza de Rust es `{code, message}`, no un `Error`. */
      "@typescript-eslint/only-throw-error": ["error", { allow: [{ from: "file", name: "CvErrorPayload" }] }],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    /* Los dobles de los tests son sueltos a propósito. */
    files: ["frontend/src/**/*.test.{ts,tsx}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
