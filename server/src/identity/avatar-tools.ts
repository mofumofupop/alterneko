import { createPresetIdSchema, toolContracts } from "@alterneko/contracts";
import type { McpServer } from "@modelcontextprotocol/server";
import { DUMMY_NOTICE, dummyText, myAvatar } from "../mcp/dummy-data.ts";
import type { ToolContext } from "../mcp/tool-context.ts";
import { failWith, modelOnly } from "../mcp/tool-result.ts";
import { manifest } from "./avatar-manifest.ts";

/**
 * アバターのツール (get_avatar_options、get_my_avatar、update_avatar) を登録する。
 * いまはダミーのデータを返すだけで、保存はしない。#6 で D1 に読み書きするように置き換える。
 *
 * @example
 * registerAvatarTools(server, context);
 */
export const registerAvatarTools = (
  server: McpServer,
  _context: ToolContext,
) => {
  server.registerTool(
    "get_avatar_options",
    {
      description: `選べるアバターの外見の一覧を返す。label を読んで、ご主人の希望に合う id を update_avatar に渡す。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.get_avatar_options.input,
      outputSchema: toolContracts.get_avatar_options.output,
      _meta: modelOnly,
    },
    () => {
      const options = {
        presets: manifest.presets.map(({ id, label }) => ({ id, label })),
      };
      return {
        content: dummyText(
          options.presets
            .map((preset) => `${preset.id}: ${preset.label}`)
            .join("\n"),
        ),
        structuredContent: options,
      };
    },
  );

  server.registerTool(
    "get_my_avatar",
    {
      description: `自分のアバターを返す。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.get_my_avatar.input,
      outputSchema: toolContracts.get_my_avatar.output,
      _meta: modelOnly,
    },
    () => ({
      content: dummyText(
        `${myAvatar.displayName}、外見 ${myAvatar.presetId} (revision ${myAvatar.revision})`,
      ),
      structuredContent: myAvatar,
    }),
  );

  const presetIdSchema = createPresetIdSchema(manifest);
  server.registerTool(
    "update_avatar",
    {
      description: `自分のアバターの外見を変える。ダミーなので保存はしない。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.update_avatar.input,
      outputSchema: toolContracts.update_avatar.output,
      _meta: modelOnly,
    },
    ({ presetId, expectedRevision }) => {
      if (expectedRevision !== myAvatar.revision) {
        return failWith({
          code: "revision_conflict",
          message: `保存されている revision は ${myAvatar.revision}`,
        });
      }
      if (!presetIdSchema.safeParse(presetId).success) {
        return failWith({
          code: "invalid_input",
          message: `マニフェストにない presetId: ${presetId}`,
        });
      }
      const updated = {
        ...myAvatar,
        presetId,
        revision: myAvatar.revision + 1,
      };
      return {
        content: dummyText(
          `外見を ${presetId} に変えた (revision ${updated.revision})`,
        ),
        structuredContent: updated,
      };
    },
  );
};
