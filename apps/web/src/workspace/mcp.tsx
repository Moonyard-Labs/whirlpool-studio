import { Show } from 'solid-js';
import { isDesktop } from '@/projects';
import { McpAgentsSection, McpServerSection, McpSetupSection } from '@/components/mcp/sections';

export function Mcp() {
  return (
    <article>
      <h2>Attach agents</h2>
      <p>
        Attach local coding agents to this workspace through Whirlpool Studio’s local MCP server
        while the desktop app is running.
      </p>
      <h3>Movie production</h3>
      <p>
        Start with <code>movie_read</code> to find saved stories and prompts. Save changes with{' '}
        <code>movie_update</code>. Start a project with <code>movie_create_project</code>. Add work made elsewhere with{' '}
        <code>movie_create_story</code>,{' '}
        <code>movie_add_shot</code> and <code>movie_import</code>. Review them in Production → Reload revision.
      </p>
      <Show when={!isDesktop()}>
        <p>
          For this browser host, configure a local stdio agent with Node 24.12+ and the absolute
          path to <code>studio/movie-stdio.ts</code>. Keep this server running and use its PORT.
        </p>
      </Show>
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
