import { ChevronDown, LogOut } from 'lucide-react';

import { Avatar } from '@/components/Avatar';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from '@/components/Menu';

import { useAuth, useCurrentLogin } from '../hooks/useAuth';

export function AccountMenu() {
  const login = useCurrentLogin();
  const { signOut } = useAuth();

  return (
    <Menu>
      <MenuTrigger
        aria-label={`Account: ${login}`}
        className="flex h-8 items-center gap-2 rounded-sm px-1.5 text-text-muted hover:bg-hover hover:text-text"
      >
        <Avatar login={login} size="sm" />
        <span className="max-w-40 truncate text-base">{login}</span>
        <ChevronDown aria-hidden className="size-3.5" />
      </MenuTrigger>
      <MenuContent align="end">
        <MenuLabel>Signed in as {login}</MenuLabel>
        <MenuSeparator />
        <MenuItem icon={LogOut} onSelect={signOut}>
          Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
