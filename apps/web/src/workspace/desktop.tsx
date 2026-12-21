import { useBeforeLeave, useNavigate } from '@solidjs/router';
import { openProjectFolder, projectKey } from '@/projects';
import { projectRoute, useReturnHere } from '@/hooks/use-project-route';
import { Workspace } from './workspace';
import { NotFoundPage } from '@/pages/not-found';

export function WorkspacePage() {
  if (!window.desktop) return <NotFoundPage />;
  const returnHere = useReturnHere();
  const navigate = useNavigate();
  let blocked = () => false;
  useBeforeLeave((event) => {
    if (blocked() && !confirm('Leave the workspace? Unsaved changes will be lost.'))
      event.preventDefault();
  });
  return (
    <Workspace
      guard={(check) => {
        blocked = check;
      }}
      dashboard={() => navigate('/')}
      openEditor={async (folder) => {
        const project = await openProjectFolder(folder);
        navigate(projectRoute(projectKey(project)), { state: returnHere() });
      }}
    />
  );
}
