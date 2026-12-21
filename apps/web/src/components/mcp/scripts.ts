/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Copy-ready MCP setup commands for the harnesses the desktop app knows how
// to configure through its IPC bridge. Kept free of Solid and DOM APIs so the
// snippets can be unit-tested and reused by any workspace view.

import type { AgentId } from "@/lib/mcp";

export type SetupHarness = {
  id: AgentId;
  label: string;
  hint: string;
};

export const SETUP_HARNESSES: readonly SetupHarness[] = [
  { id: "claude-code", label: "Claude Code", hint: "claude mcp add" },
  { id: "codex", label: "Codex", hint: "codex mcp add" },
  { id: "opencode", label: "OpenCode", hint: "opencode mcp add" },
  { id: "cursor", label: "Cursor", hint: "~/.cursor/mcp.json" },
  { id: "vscode", label: "VS Code (Copilot)", hint: "User/mcp.json" },
  { id: "gemini-cli", label: "Gemini CLI", hint: "~/.gemini/settings.json" },
  { id: "antigravity", label: "Antigravity", hint: "~/.gemini/config/mcp_config.json" },
  { id: "windsurf", label: "Devin (Windsurf)", hint: "~/.codeium/windsurf/mcp_config.json" },
  { id: "claude-desktop", label: "Claude Desktop", hint: "claude_desktop_config.json" },
];

export function newMcpToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const shellQuote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

const jsonPath = (expr: string) => expr;
const homePath = (...parts: string[]) =>
  `path.join(os.homedir(),${parts.map((part) => JSON.stringify(part)).join(",")})`;
const appDataPath = (name: string, ...parts: string[]) =>
  `(process.platform==="darwin"?path.join(os.homedir(),"Library","Application Support",${[
    name,
    ...parts,
  ]
    .map((part) => JSON.stringify(part))
    .join(",")}):process.platform==="win32"?path.join(process.env.APPDATA||path.join(os.homedir(),"AppData","Roaming"),${[
    name,
    ...parts,
  ]
    .map((part) => JSON.stringify(part))
    .join(",")}):path.join(process.env.XDG_CONFIG_HOME||path.join(os.homedir(),".config"),${[
    name,
    ...parts,
  ]
    .map((part) => JSON.stringify(part))
    .join(",")}))`;

function jsonMergeScript(expr: string, rootKey: string, entry: unknown): string {
  const js = [
    'const fs=require("node:fs"),os=require("node:os"),path=require("node:path");',
    `const file=${jsonPath(expr)};`,
    "fs.mkdirSync(path.dirname(file),{recursive:true});",
    "let config={};",
    'try{config=JSON.parse(fs.readFileSync(file,"utf8")||"{}")}catch(e){}',
    'if(typeof config!=="object"||config===null||Array.isArray(config))config={};',
    `config[${JSON.stringify(rootKey)}]={...(config[${JSON.stringify(rootKey)}]||{}),diffusion:${JSON.stringify(entry)}};`,
    'fs.writeFileSync(file,JSON.stringify(config,null,2)+"\\n");',
  ].join("");
  return `node -e ${shellQuote(js)}`;
}

const authHeader = (token: string) =>
  token.trim() ? { Authorization: `Bearer ${token.trim()}` } : undefined;

const withHeaders = (entry: Record<string, unknown>, token: string) => {
  const headers = authHeader(token);
  return headers ? { ...entry, headers } : entry;
};

export function setupScript(id: AgentId, url: string, token: string): string {
  const trimmedToken = token.trim();
  const cleanUrl = url.trim();
  switch (id) {
    case "claude-code": {
      const header = trimmedToken
        ? ` --header ${shellQuote(`Authorization: Bearer ${trimmedToken}`)}`
        : "";
      return [
        "claude mcp remove --scope user diffusion >/dev/null 2>&1 || true",
        `claude mcp add --transport http --scope user diffusion ${shellQuote(cleanUrl)}${header}`,
      ].join("\n");
    }
    case "codex": {
      const env = trimmedToken
        ? [`export WHIRLPOOL_MCP_TOKEN=${shellQuote(trimmedToken)}`, ""]
        : [];
      const bearer = trimmedToken ? " --bearer-token-env-var WHIRLPOOL_MCP_TOKEN" : "";
      return [
        ...env,
        "codex mcp remove diffusion >/dev/null 2>&1 || true",
        `codex mcp add diffusion --url ${shellQuote(cleanUrl)}${bearer}`,
      ].join("\n");
    }
    case "opencode": {
      const header = trimmedToken
        ? ` --header ${shellQuote(`Authorization=Bearer ${trimmedToken}`)}`
        : "";
      return `opencode mcp add diffusion --url ${shellQuote(cleanUrl)}${header}`;
    }
    case "cursor":
      return jsonMergeScript(
        homePath(".cursor", "mcp.json"),
        "mcpServers",
        withHeaders({ url: cleanUrl }, token),
      );
    case "vscode":
      return jsonMergeScript(
        appDataPath("Code", "User", "mcp.json"),
        "servers",
        withHeaders({ type: "http", url: cleanUrl }, token),
      );
    case "gemini-cli":
      return jsonMergeScript(
        homePath(".gemini", "settings.json"),
        "mcpServers",
        withHeaders({ httpUrl: cleanUrl }, token),
      );
    case "antigravity":
      return jsonMergeScript(
        homePath(".gemini", "config", "mcp_config.json"),
        "mcpServers",
        withHeaders({ serverUrl: cleanUrl }, token),
      );
    case "windsurf":
      return jsonMergeScript(
        homePath(".codeium", "windsurf", "mcp_config.json"),
        "mcpServers",
        withHeaders({ serverUrl: cleanUrl }, token),
      );
    case "claude-desktop": {
      const args = ["-y", "mcp-remote", cleanUrl];
      if (trimmedToken) args.push("--header", `Authorization: Bearer ${trimmedToken}`);
      return jsonMergeScript(
        appDataPath("Claude", "claude_desktop_config.json"),
        "mcpServers",
        { command: "npx", args },
      );
    }
  }
}
