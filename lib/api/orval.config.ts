import { defineConfig, InputTransformerFn } from "orval";
import path from "path";

// Run from the repo root with `npm run codegen`.
const apiDir = path.resolve(process.cwd(), "lib", "api");
const apiClientReactSrc = path.resolve(apiDir, "client");
const apiZodSrc = path.resolve(apiDir, "zod");

// Our exports make assumptions about the title of the API being "Api" (i.e. generated output is `api.ts`).
const titleTransformer: InputTransformerFn = (config) => {
  config.info ??= { title: "Api", version: "0.1.0" };
  config.info.title = "Api";

  return config;
};

export default defineConfig({
  "api-client-react": {
    input: {
      target: path.resolve(apiDir, "openapi.yaml"),
      override: {
        transformer: titleTransformer,
      },
    },
    output: {
      workspace: apiClientReactSrc,
      // index.ts is hand-written (it also exports custom-fetch helpers).
      indexFiles: false,
      target: "generated",
      client: "react-query",
      mode: "split",
      baseUrl: "/api",
      clean: true,
      formatter: "prettier",
      override: {
        query: {
          version: 5,
        },
        fetch: {
          includeHttpResponseReturnType: false,
        },
        mutator: {
          path: path.resolve(apiClientReactSrc, "custom-fetch.ts"),
          name: "customFetch",
        },
      },
    },
  },
  zod: {
    input: {
      target: path.resolve(apiDir, "openapi.yaml"),
      override: {
        transformer: titleTransformer,
      },
    },
    output: {
      workspace: apiZodSrc,
      client: "zod",
      target: "generated",
      schemas: { path: "generated/types", type: "typescript" },
      mode: "split",
      clean: true,
      formatter: "prettier",
      override: {
        zod: {
          version: 4,
          coerce: {
            query: ['boolean', 'number', 'string'],
            param: ['boolean', 'number', 'string'],
            body: ['bigint', 'date'],
            response: ['bigint', 'date'],
          },
        },
        useDates: true,
        useBigInt: true,
      },
    },
  },
});
