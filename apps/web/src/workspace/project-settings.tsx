import { createSignal, createResource, Show } from 'solid-js';
import { Button } from '@/components/ui/button';
import { SelectMenu } from '@/components/ui/select-menu';
import {
  repository,
  type RepositoryConnection,
  type RepositoryStatus,
  type Snapshot,
} from '../../../../studio/model.ts';
import { request } from './client';

const messages = {
  empty: 'No production shared here yet.',
  other: 'Shared production available. Import it as a separate project.',
  synced: 'Up to date.',
  ahead: 'Local changes are ready to share.',
  behind: 'New changes are available from GitHub.',
  deleted: 'The shared file is missing. Check the repository history before continuing.',
  conflict:
    'The versions differ without a safe update. Compare local History with GitHub and reconcile changes before syncing.',
};
export function ProjectSettings(props: {
  snapshot?: Snapshot;
  ids: string[];
  run: (fn: () => Promise<void>) => Promise<void>;
  refresh: (snapshot: Snapshot) => Promise<void>;
  open: (id: string) => Promise<void>;
}) {
  const [repos, { refetch, mutate }] = createResource(
    () => props.snapshot?.project.id,
    (project) => request<RepositoryConnection[]>({ op: 'repositories', project }),
  );
  const [chosen, choose] = createSignal('');
  const [adding, setAdding] = createSignal(false);
  const [name, setName] = createSignal('');
  let password: HTMLInputElement | undefined;
  const current = () => repos()?.find((r) => r.repo === chosen()) || repos()?.[0];
  const repo = () => (adding() || !current() ? name().trim().toLowerCase() : current()!.repo);
  const [notice, setNotice] = createSignal('');
  const [status, setStatus] = createSignal<RepositoryStatus>();
  const local = () => ({ project: props.snapshot!.project.id, head: props.snapshot!.head });
  function reset() {
    if (password) password.value = '';
    setNotice('');
    setStatus(undefined);
    setName('');
    setAdding(false);
  }
  function connect() {
    if (!repository.safeParse(repo()).success) {
      setNotice('Enter the repository as owner/name.');
      return;
    }
    const token = password!.value.trim();
    if (!/^[A-Za-z0-9_-]{1,512}$/.test(token)) {
      setNotice('Enter a valid GitHub access token.');
      return;
    }
    props.run(async () => {
      setNotice('');
      setStatus(undefined);
      const target = repo();
      const result = await request<RepositoryStatus>({
        op: 'github',
        repo: target,
        sync: { action: 'connect', local: props.snapshot ? local() : undefined, token },
      });
      if (result.state !== 'other') {
        choose(target);
        await refetch();
        reset();
        setNotice('Connected to ' + target + '.');
      }
      setStatus(result);
    });
  }
  function disconnect() {
    if (!confirm('Remove ' + repo() + ' from this project? Local and remote files will be kept.'))
      return;
    props.run(async () => {
      const updated = await request<RepositoryConnection[]>({
        op: 'github',
        repo: repo(),
        sync: { action: 'disconnect', ...local() },
      });
      reset();
      choose('');
      mutate(updated);
      setNotice('Repository disconnected.');
    });
  }
  function check() {
    props.run(async () => {
      setNotice('');
      setStatus(undefined);
      const result = await request<RepositoryStatus>({
        op: 'github',
        repo: repo(),
        sync: { action: 'check', local: local() },
      });
      if (result.state === 'other') {
        setNotice(
          'This repository now contains another project. Use Add repository and enter its token to import it.',
        );
        return;
      }
      setStatus(result);
    });
  }
  function sync(action: 'push' | 'pull' | 'import') {
    const sha = status()!.sha;
    const prompt =
      action === 'push'
        ? 'Commit all saved stories and production notes from “' +
          props.snapshot!.project.title +
          '” to ' +
          repo() +
          '?'
        : (action === 'import' ? 'Import' : 'Update local stories from') +
          ' “' +
          status()!.remote!.title +
          '” including script and take approvals from ' +
          repo() +
          '?';
    if (!confirm(prompt)) return;
    props.run(async () => {
      setNotice('');
      setStatus(undefined);
      const result = await request<Snapshot>({
        op: 'github',
        repo: repo(),
        sync:
          action === 'import'
            ? { action, sha: sha!, token: password!.value.trim() }
            : action === 'pull'
              ? { action, sha: sha!, ...local() }
              : { action, sha, ...local() },
      });
      const target = repo();
      reset();
      choose(target);
      await props.refresh(result);
      setNotice(
        action === 'push'
          ? 'Project pushed to ' + repo() + '.'
          : action === 'pull'
            ? 'Local project updated.'
            : 'Project imported. Open Stories to start editing.',
      );
    });
  }
  return (
    <article class="max-w-2xl">
      <h2>Private GitHub repository</h2>
      <p>
        Share scripts, drafts, production notes, shots, approvals and take references. Media files, cuts
        and generation jobs stay on each machine.
      </p>
      <Show when={!repos.loading} fallback={<progress />}>
        <Show
          when={!repos.error}
          fallback={
            <p role="alert">Could not load repository settings. Reopen Project settings to retry.</p>
          }
        >
          <Show when={current() && !adding()}>
            <label>
              Connected repositories
              <SelectMenu
                ariaLabel="Connected repositories"
                class="mt-1 mb-3"
                value={repo()}
                options={repos()!.map((r) => ({
                  value: r.repo,
                  label: r.repo + (r.connected ? '' : ' · Token required'),
                }))}
                onChange={(v) => {
                  reset();
                  choose(v);
                }}
              />
            </label>
            <Button
              variant="secondary"
              onClick={() => {
                reset();
                setAdding(true);
              }}
            >
              Add repository
            </Button>
            <Button variant="ghost" onClick={disconnect}>
              Disconnect
            </Button>
          </Show>
          <Show
            when={adding() || !current()?.connected}
            fallback={
              <>
                <p>whirlpool/production.json · default branch</p>
                <Button variant="secondary" onClick={check}>
                  Check repository
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    reset();
                    setName(current()!.repo);
                    setAdding(true);
                  }}
                >
                  Update token
                </Button>
              </>
            }
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                connect();
              }}
            >
              <h3>
                {!props.snapshot
                  ? 'Import a production'
                  : adding() || !current()
                    ? 'Connect a repository'
                    : 'Reconnect repository'}
              </h3>
              <p>
                Use an initialized private GitHub repository and a fine-grained token with Contents
                access. Pushing requires write access.
              </p>
              <Show when={adding() || !current()}>
                <label>
                  GitHub repository
                  <input
                    required
                    placeholder="owner/repository"
                    autocomplete="off"
                    value={name()}
                    onInput={(e) => {
                      setName(e.currentTarget.value);
                      setStatus(undefined);
                      setNotice('');
                    }}
                  />
                </label>
              </Show>
              <label>
                Access token
                <input
                  ref={password}
                  required
                  type="password"
                  maxlength="512"
                  autocomplete="new-password"
                  onInput={() => {
                    setStatus(undefined);
                    setNotice('');
                  }}
                />
              </label>
              <p>
                Studio remembers repository names for this project. Tokens stay in memory until you
                disconnect or quit the host.
              </p>
              <Button type="submit">{props.snapshot ? 'Connect repository' : 'Find project'}</Button>
              <Show when={adding()}>
                <Button type="button" variant="ghost" onClick={reset}>
                  Cancel
                </Button>
              </Show>
            </form>
          </Show>
          <Show when={notice()}>
            <p role="status">{notice()}</p>
          </Show>
          <Show when={status()} keyed>
            {(result) => (
              <>
                <h3>{messages[result.state]}</h3>
                <Show when={result.remote}>
                  {(r) => (
                    <p>
                      {r().title} · {r().stories} stories · {r().approvals} approved scripts ·{' '}
                      {result.sha?.slice(0, 8)}
                    </p>
                  )}
                </Show>
                <Show when={props.snapshot && ['empty', 'ahead'].includes(result.state)}>
                  <Button onClick={() => sync('push')}>Push project</Button>
                </Show>
                <Show when={result.state === 'behind'}>
                  <Button onClick={() => sync('pull')}>Pull changes</Button>
                </Show>
                <Show when={result.state === 'other'}>
                  <Show
                    when={props.ids.includes(result.remote!.id)}
                    fallback={<Button onClick={() => sync('import')}>Import project</Button>}
                  >
                    <Button onClick={() => props.run(() => props.open(result.remote!.id))}>
                      Open local project
                    </Button>
                  </Show>
                </Show>
              </>
            )}
          </Show>
        </Show>
      </Show>
    </article>
  );
}
