import { Show } from 'solid-js';
import { isDesktop } from '@/projects';
import { McpAgentsSection, McpServerSection } from '@/components/mcp/sections';

export function Mcp() {
  return (
    <Show
      when={isDesktop()}
      fallback={
        <article>
          <h2>Attach agents</h2>
          <p>
            Connecting coding agents to Whirlpool Studio’s MCP server is available in the desktop
            app. In the browser workspace, use the Codex proposal panel to request reviewed changes.
          </p>
        </article>
      }
    >
      <article>
        <h2>Attach agents</h2>
        <p>
          Attach local coding agents to this workspace through Whirlpool Studio’s local MCP server
          while the desktop app is running.
        </p>
        <div class="workspace-mcp">
          <McpAgentsSection description="Connect to Whirlpool Studio’s MCP server to work with this workspace using your agents." />
          <McpServerSection />
        </div>
      </article>
    </Show>
  );
}
