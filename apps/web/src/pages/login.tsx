/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { createEffect, createSignal, Show } from 'solid-js';
import { toast } from 'somoto';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Dialog, DialogContent, DialogDescription, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { TextField, TextFieldInput, TextFieldLabel } from '@/components/ui/text-field';
import { DevAuthCodeInput } from '@/components/dev-auth-code-input';
import { useAuth } from '@/context/auth';
import { supabase } from '@/lib/supabase';

type OAuthButtonProps = {
  icon: string;
  label: string;
  onClick: () => void;
};

function OAuthButton(props: OAuthButtonProps) {
  return (
    <Button
      variant="secondary"
      class="w-full gap-0 px-0.5"
      onClick={props.onClick}
    >
      <Icon name={props.icon} />
      <span class="min-w-0 flex-1 text-center">{props.label}</span>
      <span class="size-6 shrink-0" aria-hidden="true" />
    </Button>
  );
}

/**
 * Service and test accounts sign in with a password instead of a magic link:
 * plus-addressed mail on our own domain (`ci+e2e@diffusion.studio`). Only we
 * can receive that mail, so nobody else can confirm an account that matches.
 * Password accounts are only ever created in the Supabase dashboard.
 */
const PASSWORD_ACCOUNT_EMAIL = /^[^@\s]+\+[^@\s]+@diffusion\.studio$/i;

function SignInForm() {
  const auth = useAuth();
  const [email, setEmail] = createSignal('');
  const [password, setPassword] = createSignal('');
  const [pending, setPending] = createSignal(false);

  const usesPassword = () => PASSWORD_ACCOUNT_EMAIL.test(email().trim());
  const canSubmit = () => !pending() && !!email().trim() && (!usesPassword() || !!password());

  const submitLabel = () => {
    if (usesPassword()) return pending() ? 'Signing in...' : 'Sign in';
    return pending() ? 'Sending...' : 'Send magic link';
  };

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (!canSubmit()) return;

    const value = email().trim();
    setPending(true);

    if (usesPassword()) {
      const { error } = await auth.signInWithPassword(value, password());
      setPending(false);
      if (error) toast.error(error);
      return;
    }

    const { error } = await auth.signInWithOtp(value);
    setPending(false);

    if (error) {
      toast.error(error);
    } else {
      toast.success('Check your email for the login link');
    }
  };

  return (
    <div class="flex flex-col gap-3">
      <div class="flex flex-col gap-3 rounded-xl bg-accent/40 p-4">
        <div class="flex flex-col gap-4">
          <div class="flex flex-col gap-3">
            <OAuthButton
              icon="social.google"
              label="Continue with Google"
              onClick={() => auth.signInWithOAuth('google')}
            />
            <OAuthButton
              icon="social.github"
              label="Continue with GitHub"
              onClick={() => auth.signInWithOAuth('github')}
            />
          </div>

          <div class="flex items-center justify-center gap-3">
            <div class="h-px flex-1 bg-border" />
            <span class="text-xs text-muted-foreground">or</span>
            <div class="h-px flex-1 bg-border" />
          </div>
        </div>

        <form class="flex flex-col gap-3" onSubmit={handleSubmit}>
          <TextField>
            <TextFieldLabel
              uiSize="compact"
              class="text-xs text-muted-foreground"
            >
              Email
            </TextFieldLabel>
            <TextFieldInput
              uiSize="compact"
              type="email"
              autocomplete="username"
              placeholder="Enter your email"
              value={email()}
              onInput={(e) => setEmail(e.currentTarget.value)}
              onKeyDown={(e) => e.stopPropagation()}
              onKeyUp={(e) => e.stopPropagation()}
            />
          </TextField>

          <Show when={usesPassword()}>
            <TextField>
              <TextFieldLabel
                uiSize="compact"
                class="text-xs text-muted-foreground"
              >
                Password
              </TextFieldLabel>
              <TextFieldInput
                uiSize="compact"
                type="password"
                autocomplete="current-password"
                placeholder="Enter your password"
                value={password()}
                onInput={(e) => setPassword(e.currentTarget.value)}
                onKeyDown={(e) => e.stopPropagation()}
                onKeyUp={(e) => e.stopPropagation()}
              />
            </TextField>
          </Show>

          <Button
            type="submit"
            class="w-full"
            disabled={!canSubmit()}
          >
            {submitLabel()}
          </Button>
        </form>
      </div>

      <DevAuthCodeInput />

      <span class="px-1 text-center text-xs text-muted-foreground">
        By continuing, you agree to our{' '}
        <a
          href="https://www.diffusion.studio/legal/privacy-policy"
          target="_blank"
          rel="noopener noreferrer"
          class="underline hover:text-foreground"
        >
          Privacy Policy
        </a>{' '}
        and{' '}
        <a
          href="https://www.diffusion.studio/legal/terms-of-service"
          target="_blank"
          rel="noopener noreferrer"
          class="underline hover:text-foreground"
        >
          Terms of Service
        </a>
        .
      </span>
    </div>
  );
}

export function LoginPage() {
  return (
    <div class="fixed inset-0 z-999 flex flex-col bg-background">
      <div class="flex items-center gap-1 p-4">
        <img src={`${import.meta.env.BASE_URL}mark.svg`} alt="" class="size-[25px] shrink-0" />
        <span class="text-sm font-450 text-foreground">Whirlpool Studio</span>
      </div>
      <div class="flex flex-1 items-center justify-center pb-16">
        <div class="flex w-70 flex-col gap-3">
          <h1 class="text-sm font-450">Sign in or sign up</h1>
          <SignInForm />
        </div>
      </div>
    </div>
  );
}

const [signInOpen, setSignInOpen] = createSignal(false);

export function showSignIn() {
  setSignInOpen(true);
}

export function SignInDialog() {
  const auth = useAuth();
  createEffect(() => {
    if (auth.isAuthenticated()) setSignInOpen(false);
  });

  return (
    <Dialog open={signInOpen() && !auth.isAuthenticated()} onOpenChange={setSignInOpen}>
      <DialogPortal>
        <DialogContent role="dialog" class="sm:max-w-sm">
          <DialogTitle>Sign in or sign up</DialogTitle>
          <DialogDescription>Use a Diffusion Studio account for cloud features. Local editing doesn’t require one.</DialogDescription>
          <Show when={supabase} fallback={<p class="text-sm text-muted-foreground">Cloud sign-in isn’t configured in this build.</p>}>
            <SignInForm />
          </Show>
        </DialogContent>
      </DialogPortal>
    </Dialog>
  );
}
