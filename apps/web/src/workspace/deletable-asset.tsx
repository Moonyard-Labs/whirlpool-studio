import type { ParentProps } from 'solid-js';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { Icon } from '@/components/ui/icon';

export function DeletableAsset(props: ParentProps<{ label: string; onDelete: () => void }>) {
  return (
    <div class="relative min-w-0">
      <ContextMenu>
        <ContextMenuTrigger>{props.children}</ContextMenuTrigger>
        <ContextMenuPortal>
          <ContextMenuContent>
            <ContextMenuItem variant="destructive" onSelect={props.onDelete}>
              <Icon name="trash" />
              Delete
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenuPortal>
      </ContextMenu>
      <Button
        variant="secondary"
        size="icon-square"
        class="absolute top-1 left-1"
        aria-label={`Delete ${props.label}`}
        title={`Delete ${props.label}`}
        onClick={props.onDelete}
      >
        <Icon name="trash" />
      </Button>
    </div>
  );
}
