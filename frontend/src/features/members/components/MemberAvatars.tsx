import { Avatar } from '@/components/Avatar';
import { useCurrentProject } from '@/features/projects/hooks/useCurrentProject';

import { useMembers } from '../hooks/useMembers';

const VISIBLE = 4;

export function MemberAvatars() {
  const project = useCurrentProject();
  const members = useMembers(project.id);
  if (!members.isSuccess) return null;

  const shown = members.data.slice(0, VISIBLE);
  const hidden = members.data.length - shown.length;
  return (
    <div
      aria-label={`Members: ${members.data.map((member) => member.login).join(', ')}`}
      role="group"
      className="hidden items-center -space-x-1 xl:flex"
    >
      {shown.map((member) => (
        <Avatar key={member.login} login={member.login} size="sm" className="ring-2 ring-bg" />
      ))}
      {hidden > 0 && <span className="pl-2 text-xs text-text-faint">+{hidden}</span>}
    </div>
  );
}
