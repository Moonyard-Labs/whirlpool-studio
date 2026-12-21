/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Show } from "solid-js";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useAuth } from "@/context/auth";
import { useAvatar } from "@/hooks/use-avatar";
import { planName } from "@/lib/checkout";

export * from "./navigation";

type DashboardSidebarConnectCardProps = {
  onInstall: () => void;
};

/** The nudge towards the agent setup, shown until an agent is connected. */
export function DashboardSidebarConnectCard(props: DashboardSidebarConnectCardProps) {
  return (
    <div class="flex w-full shrink-0 flex-col items-center gap-1 rounded-md bg-accent py-3">
      <div class="flex w-full flex-col gap-3 px-3">
        <div class="flex w-full flex-col gap-1">
          <div class="flex w-full items-center pb-0.5">
            <p class="min-w-0 flex-1 truncate text-xs font-450 text-foreground">Connect your agent</p>
          </div>
          <p class="w-full text-xs text-muted-foreground">
            Edit your videos with coding agents like Claude Code, Codex, or Cursor.
          </p>
        </div>
        <Button variant="secondary" class="w-full" onClick={props.onInstall}>
          Install agent tools
        </Button>
      </div>
    </div>
  );
}

type DashboardSidebarUserProps = {
  onClick: () => void;
};

export function DashboardSidebarUser(props: DashboardSidebarUserProps) {
  const auth = useAuth();

  const displayName = () => {
    const user = auth.user();
    return user?.user_metadata?.full_name || user?.email || (user ? "User" : "Local workspace");
  };

  const planLabel = () => `${planName(auth.plan())} Plan`;

  const initial = () => displayName().charAt(0).toUpperCase();
  const avatarUrl = useAvatar();

  return (
    <div class="p-2">
      <button
        type="button"
        onClick={props.onClick}
        class="flex w-full items-center gap-2 rounded-md p-2 text-left hover:bg-accent"
      >
        <Show
          when={avatarUrl()}
          fallback={
            <div class="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-xs text-foreground">
              {initial()}
            </div>
          }
        >
          {(url) => (
            <img
              src={url()}
              alt=""
              class="size-8 shrink-0 rounded-full object-cover"
            />
          )}
        </Show>
        <div class="flex min-w-0 flex-1 flex-col justify-center">
          <span class="truncate text-xs font-450 text-foreground">
            {displayName()}
          </span>
          <span class="truncate text-xxs text-muted-foreground">
            {auth.isAuthenticated() ? planLabel() : "Settings & sign-in"}
          </span>
        </div>
        <Icon name="settings" class="shrink-0 text-muted-foreground" />
      </button>
    </div>
  );
}
