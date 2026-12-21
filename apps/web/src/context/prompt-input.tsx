/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { createContext, createEffect, createSignal, useContext } from "solid-js";
import { useAuth } from "@/context/auth";
import { showSignIn } from "@/pages/login";
import type { JSX } from "solid-js";
import type { GenerationConfig } from "@/components/genai/types";

type PromptInputContextValue = {
  /** Opens the prompt box with `config`, or as it was last left without one. */
  openPromptInput: (config?: GenerationConfig) => void;
  promptInputOpen: () => boolean;
  setPromptInputOpen: (open: boolean) => void;
  promptInputConfig: () => GenerationConfig | undefined;
};

const PromptInputContext = createContext<PromptInputContextValue>();

export function PromptInputProvider(props: { children: JSX.Element }) {
  const auth = useAuth();
  const [open, setOpen] = createSignal(false);
  const promptInputOpen = () => auth.isAuthenticated() && open();
  const [promptInputConfig, setPromptInputConfig] = createSignal<GenerationConfig | undefined>();

  createEffect(() => {
    if (!auth.isAuthenticated()) {
      setOpen(false);
      setPromptInputConfig(undefined);
    }
  });

  const openPromptInput = (config?: GenerationConfig) => {
    if (!auth.isAuthenticated()) {
      showSignIn();
      return;
    }
    setPromptInputConfig(config);
    setOpen(true);
  };
  const setPromptInputOpen = (open: boolean) => (open ? openPromptInput() : setOpen(false));

  return (
    <PromptInputContext.Provider value={{ openPromptInput, promptInputOpen, promptInputConfig, setPromptInputOpen }}>
      {props.children}
    </PromptInputContext.Provider>
  );
}

export function usePromptInput() {
  const context = useContext(PromptInputContext);
  if (!context) throw new Error("usePromptInput must be used within a PromptInputProvider");
  return context;
}
