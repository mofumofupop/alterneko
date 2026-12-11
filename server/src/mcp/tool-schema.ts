import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";

const cachedSchemas = new WeakMap<
  StandardSchemaWithJSON,
  StandardSchemaWithJSON
>();

/**
 * ツールの公開用 JSON Schema を isolate 内で再利用する。実行時の検証は元のスキーマに任せる。
 *
 * @example
 * server.registerTool("get_encounter", { inputSchema: cacheToolSchema(schema) }, handler);
 */
export const cacheToolSchema = <Input, Output>(
  schema: StandardSchemaWithJSON<Input, Output>,
): StandardSchemaWithJSON<Input, Output> => {
  const cached = cachedSchemas.get(schema);
  if (cached !== undefined) {
    // 同じスキーマをキーにした値なので、入力と出力の型も同じ。
    return cached as StandardSchemaWithJSON<Input, Output>;
  }

  const standard = schema["~standard"];
  type Convert = typeof standard.jsonSchema.input;
  const memoize = (convert: Convert): Convert => {
    const byTarget = new Map<string, ReturnType<Convert>>();
    return (options) => {
      if (options.libraryOptions !== undefined) {
        return convert(options);
      }
      const previous = byTarget.get(options.target);
      if (previous !== undefined) {
        return previous;
      }
      const json = convert(options);
      byTarget.set(options.target, json);
      return json;
    };
  };

  const wrapped = {
    "~standard": {
      ...standard,
      jsonSchema: {
        input: memoize(standard.jsonSchema.input),
        output: memoize(standard.jsonSchema.output),
      },
    },
  };
  cachedSchemas.set(schema, wrapped);
  return wrapped;
};
