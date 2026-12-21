/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Shared MCP setup sections used by the dashboard's MCP & CLI view and the
// story workspace's MCP view. The layout uses divs rather than <section> so
// workspace-specific element styles cannot leak into the controls.

import { For, Show, createResource, createSignal, onCleanup, type JSX } from "solid-js";
import { toast } from "somoto";
import { MCP_URL } from "@diffusionstudio/dapi";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Switch as Toggle, SwitchControl, SwitchInput, SwitchThumb } from "@/components/ui/switch";
import { TextField, TextFieldInput, TextFieldLabel } from "@/components/ui/text-field";
import { cx } from "@/lib/cva";
import {
  AGENT_ICONS,
  applyMcp,
  fetchMcpStatus,
  type AgentId,
  type McpAgentStatus,
} from "@/lib/mcp";
import { SETUP_HARNESSES, newMcpToken, setupScript } from "./scripts";

import { DashboardDividedStack, DashboardInfoActionRow, DashboardSurfaceCard } from "@/components/dashboard/shared";

const MCP_DOCS_URL = "https://modelcontextprotocol.io/docs/2026-07-28/develop/connect-local-servers";

type McpTitledSectionProps = {
  title: string;
  description?: string;
  action?: JSX.Element;
  class?: string;
  children: JSX.Element;
};

function McpTitledSection(props: McpTitledSectionProps) {
  return (
    <div class={cx("flex flex-col", props.class)}>
      <div class="flex flex-col gap-1 p-2">
        <span class="flex items-center text-sm leading-5 font-450 text-foreground">
          {props.title}
        </span>
        <Show when={props.description}>
          <div class="flex items-center gap-2 pb-1">
            <p class="min-w-0 flex-1 text-xs text-muted-foreground">{props.description}</p>
            {props.action}
          </div>
        </Show>
      </div>
      {props.children}
    </div>
  );
}

type AgentRowProps = {
  agent: McpAgentStatus;
  /** The state the switch is moving to while a write is in flight. */
  pending: boolean | undefined;
  onChange: (connected: boolean) => void;
};

function AgentRow(props: AgentRowProps) {
  const checked = () => props.pending ?? props.agent.connected;

  return (
    <DashboardInfoActionRow
      layout="inline"
      leadingSize="sm"
      title={props.agent.label}
      leading={<Icon name={AGENT_ICONS[props.agent.id]} class="text-foreground" />}
      action={
        <Toggle
          checked={checked()}
          disabled={props.pending !== undefined}
          onChange={props.onChange}
          class="flex shrink-0 items-center"
        >
          <SwitchInput aria-label={`Connect ${props.agent.label}`} />
          <SwitchControl variant="compact">
            <SwitchThumb variant="compact" />
          </SwitchControl>
        </Toggle>
      }
    />
  );
}

export function McpAgentsSection(props: { description?: string } = {}) {
  const [status, { refetch }] = createResource(fetchMcpStatus);
  const [pending, setPending] = createSignal<Partial<Record<AgentId, boolean>>>({});

  const labelOf = (id: AgentId) => status()?.agents.find((agent) => agent.id === id)?.label ?? id;

  /** Every agent not yet connected. */
  const connectable = () => (status()?.agents ?? []).filter((agent) => !agent.connected);

  /**
   * Writes the change straight into the agents' configs — a switch is not a
   * draft. Whatever fails snaps back, with the reason in a toast.
   */
  const apply = async (add: AgentId[], remove: AgentId[]) => {
    if (add.length + remove.length === 0) return;
    setPending((current) => ({
      ...current,
      ...Object.fromEntries(add.map((id) => [id, true])),
      ...Object.fromEntries(remove.map((id) => [id, false])),
    }));
    try {
      const result = await applyMcp({ add, remove });
      const changed = result.added.length + result.removed.length;
      if (result.failures.length > 0) {
        toast.error(changed > 0 ? "Some agents could not be updated" : "Agents could not be updated", {
          description: result.failures.map((failure) => `${labelOf(failure.id)}: ${failure.error}`).join("\n"),
        });
      }
    } catch (e) {
      toast.error("Could not update the agents", { description: (e as Error).message });
    } finally {
      await refetch();
      setPending((current) => {
        const next = { ...current };
        for (const id of [...add, ...remove]) delete next[id];
        return next;
      });
    }
  };

  const setConnected = (agent: McpAgentStatus, connected: boolean) =>
    apply(connected ? [agent.id] : [], connected ? [] : [agent.id]);

  const enableAll = () => apply(connectable().map((agent) => agent.id), []);

  return (
    <McpTitledSection
      title="Agents"
      description={
        props.description ??
        "Connect to Diffusion Studio’s MCP server to create and edit videos with your agents."
      }
      action={
        <Button variant="link" class="h-4" disabled={connectable().length === 0} onClick={enableAll}>
          Enable all
        </Button>
      }
    >
      <DashboardSurfaceCard class="flex flex-col gap-3">
        <Show
          when={status()}
          fallback={<p class="text-xs text-muted-foreground">Checking agents...</p>}
        >
          {(current) => (
            <DashboardDividedStack>
              <For each={current().agents}>
                {(agent) => (
                  <AgentRow
                    agent={agent}
                    pending={pending()[agent.id]}
                    onChange={(connected) => void setConnected(agent, connected)}
                  />
                )}
              </For>
            </DashboardDividedStack>
          )}
        </Show>
      </DashboardSurfaceCard>
    </McpTitledSection>
  );
}

const COPIED_LABEL_MS = 2000;

export function McpServerSection() {
  const [status] = createResource(fetchMcpStatus);
  const [copied, setCopied] = createSignal(false);
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(copiedTimer));

  const copy = async () => {
    const url = status()?.url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      // The button itself says so for a moment, then goes back to its label.
      setCopied(true);
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => setCopied(false), COPIED_LABEL_MS);
    } catch (e) {
      toast.error("Failed to copy", { description: (e as Error).message });
    }
  };

  return (
    <McpTitledSection title="MCP Server">
      <DashboardSurfaceCard class="flex flex-col gap-3">
        <DashboardInfoActionRow
          layout="inline"
          leadingSize="sm"
          title="Diffusion Studio MCP"
          leading={<Icon name="ai-mcp-cli" class="text-foreground" />}
          description="Connect any other agent that supports MCP over Streamable HTTP."
          action={
            <div class="flex shrink-0 items-center gap-2">
              <div class="flex h-7 w-41 items-center rounded-md bg-input px-2">
                <span class="min-w-0 flex-1 truncate text-xs text-foreground">{status()?.url ?? "..."}</span>
              </div>
              <Button variant="secondary" disabled={!status()} onClick={copy}>
                {copied() ? "Copied!" : "Copy URL"}
              </Button>
            </div>
          }
        />
      </DashboardSurfaceCard>
      <p class="px-2 pt-3 text-xs text-muted-foreground">
        <span>Available locally while Diffusion Studio is running. </span>
        <a href={MCP_DOCS_URL} target="_blank" class="text-primary hover:underline">
          What is MCP?
        </a>
      </p>
    </McpTitledSection>
  );
}

const TOKEN_STORAGE_KEY = "whirlpool.mcp-token";

function initialToken(): string {
  try {
    const stored = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (stored) return stored;
    const fresh = newMcpToken();
    localStorage.setItem(TOKEN_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return newMcpToken();
  }
}

export function McpSetupSection() {
  const [status] = createResource(fetchMcpStatus);
  const [token, setToken] = createSignal(initialToken());
  const [harness, setHarness] = createSignal<AgentId>("claude-code");
  const [copied, setCopied] = createSignal<"token" | "script" | null>(null);
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(copiedTimer));

  const url = () => status()?.url ?? MCP_URL;
  const script = () => setupScript(harness(), url(), token());

  const updateToken = (value: string) => {
    setToken(value);
    try {
      localStorage.setItem(TOKEN_STORAGE_KEY, value);
    } catch {
      // The script still works for this session when storage is unavailable.
    }
  };

  const copy = async (kind: "token" | "script", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => setCopied(null), 2000);
    } catch (e) {
      toast.error(kind === "token" ? "Failed to copy token" : "Failed to copy script", {
        description: (e as Error).message,
      });
    }
  };

  return (
    <McpTitledSection
      title="Copy-ready setup script"
      description="Pick a harness, copy its script and paste it into a terminal. The script adds the local MCP server with this token as an Authorization: Bearer header."
    >
      <DashboardSurfaceCard class="flex flex-col gap-3">
        <div class="flex flex-wrap items-end gap-2">
          <TextField class="min-w-56 flex-1">
            <TextFieldLabel uiSize="compact">Access token</TextFieldLabel>
            <TextFieldInput
              uiSize="compact"
              aria-label="MCP access token"
              value={token()}
              onInput={(e) => updateToken(e.currentTarget.value)}
            />
          </TextField>
          <Button
            variant="secondary"
            disabled={!token().trim()}
            onClick={() => void copy("token", token())}
          >
            {copied() === "token" ? "Copied!" : "Copy token"}
          </Button>
          <Button variant="secondary" onClick={() => updateToken(newMcpToken())}>
            New token
          </Button>
        </div>
        <div class="flex flex-wrap items-end gap-2">
          <label class="min-w-56 flex-1">
            Harness
            <select
              aria-label="Harness"
              value={harness()}
              onChange={(e) => setHarness(e.currentTarget.value as AgentId)}
            >
              <For each={SETUP_HARNESSES}>
                {(item) => (
                  <option value={item.id}>
                    {item.label} · {item.hint}
                  </option>
                )}
              </For>
            </select>
          </label>
          <Button variant="secondary" onClick={() => void copy("script", script())}>
            {copied() === "script" ? "Copied!" : "Copy script"}
          </Button>
        </div>
        <pre aria-label="Setup script">{script()}</pre>
        <p class="text-xs text-muted-foreground">
          Server URL: {url()}. Restart the selected harness after copying. The token is stored in this
          browser only.
        </p>
      </DashboardSurfaceCard>
    </McpTitledSection>
  );
}
