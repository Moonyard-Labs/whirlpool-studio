import { Show } from 'solid-js';
import { isDesktop } from '@/projects';
import {
  McpAgentsSection,
  McpServerSection,
  McpSetupSection,
} from '@/components/mcp/sections';

export function Mcp() {
  return (
    <article>
      <h2>Attach agents</h2>
      <p>
        Attach local coding agents to this workspace through Whirlpool Studio’s local MCP server
        while the desktop app is running.
      </p>
      <div class="workspace-mcp">
        <Show
          when={isDesktop()}
          fallback={
            <p>
              Agent switches are available in the desktop app. You can still copy a tokenised setup
              script below; start the desktop app so the local MCP server is reachable.
            </p>
          }
        >
          <McpAgentsSection description="Connect to Whirlpool Studio’s MCP server to work with this workspace using your agents." />
          <McpServerSection />
        </Show>
        <McpSetupSection />
      </div>
    </article>
  );
}
