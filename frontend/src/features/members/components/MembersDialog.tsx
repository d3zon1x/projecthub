import { useQueryClient } from '@tanstack/react-query';
import { UserMinus } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';

import { errorMessage } from '@/api/ApiError';
import { queryKeys } from '@/api/queryKeys';
import type { Member, Project } from '@/api/types';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ErrorState } from '@/components/ErrorState';
import { IconButton } from '@/components/IconButton';
import { InlineError } from '@/components/InlineError';
import { Input } from '@/components/Input';
import { Modal } from '@/components/Modal';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/toastStore';
import { useNeedsVerifiedEmail } from '@/features/auth/hooks/useAccount';
import { useCurrentLogin } from '@/features/auth/hooks/useAuth';
import { RoleBadge } from '@/features/projects/components/RoleBadge';

import { useAddMember, useMembers, useRemoveMember } from '../hooks/useMembers';
import { addMemberErrorMessage } from '../lib/memberErrors';

interface MembersDialogProps {
  project: Project;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function AddMemberForm({ projectId }: { projectId: number }) {
  const addMember = useAddMember(projectId);
  const needsVerifiedEmail = useNeedsVerifiedEmail();
  const [login, setLogin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const trimmed = login.trim();
    if (!trimmed) {
      setError('Enter the login of a registered user.');
      return;
    }
    setError(null);
    addMember.mutate(trimmed, {
      onSuccess: () => {
        toast.success(`${trimmed} added to the project`);
        setLogin('');
      },
      onError: (mutationError) => {
        setError(addMemberErrorMessage(mutationError, trimmed));
      },
    });
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-2">
      {needsVerifiedEmail && (
        <p className="text-sm text-text-muted">
          Verify your email address to add members. The banner at the top has the link.
        </p>
      )}
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            label="Add a member by login"
            name="login"
            autoComplete="off"
            maxLength={64}
            disabled={needsVerifiedEmail}
            value={login}
            onChange={(event) => {
              setLogin(event.target.value);
            }}
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          disabled={needsVerifiedEmail}
          loading={addMember.isPending}
        >
          Add
        </Button>
      </div>
      <InlineError message={error} />
    </form>
  );
}

export function MembersDialog({ project, open, onOpenChange }: MembersDialogProps) {
  const currentLogin = useCurrentLogin();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const members = useMembers(project.id);
  const removeMember = useRemoveMember(project.id);
  const [memberToRemove, setMemberToRemove] = useState<Member | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const isOwner = project.role === 'owner';

  const remove = () => {
    if (!memberToRemove) return;
    removeMember.mutate(memberToRemove.login, {
      onSuccess: () => {
        toast.success(`${memberToRemove.login} removed from the project`);
        setMemberToRemove(null);
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    });
  };

  const leave = () => {
    removeMember.mutate(currentLogin, {
      onSuccess: () => {
        toast.success(`You left “${project.name}”`);
        setConfirmLeave(false);
        onOpenChange(false);
        queryClient.removeQueries({ queryKey: queryKeys.project(project.id) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.projects, exact: true });
        void navigate('/');
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    });
  };

  return (
    <>
      <Modal
        open={open}
        onOpenChange={onOpenChange}
        title="Members"
        description={project.name}
        footer={
          isOwner ? undefined : (
            <Button
              variant="danger"
              onClick={() => {
                setConfirmLeave(true);
              }}
            >
              Leave project
            </Button>
          )
        }
      >
        <div className="flex flex-col gap-4">
          {isOwner && <AddMemberForm projectId={project.id} />}
          {members.isPending && (
            <div className="flex flex-col gap-2">
              {[0, 1, 2].map((row) => (
                <Skeleton key={row} className="h-8" />
              ))}
            </div>
          )}
          {members.isError && (
            <ErrorState
              message={errorMessage(members.error)}
              onRetry={() => void members.refetch()}
            />
          )}
          {members.isSuccess && (
            <ul aria-label="Project members" className="flex flex-col">
              {members.data.map((member) => (
                <li
                  key={member.login}
                  className="flex h-10 items-center gap-2.5 border-b border-border last:border-b-0"
                >
                  <Avatar login={member.login} />
                  <span className="min-w-0 flex-1 truncate text-text">
                    {member.login}
                    {member.login === currentLogin && (
                      <span className="text-text-faint"> (you)</span>
                    )}
                  </span>
                  <RoleBadge role={member.role} />
                  {isOwner && member.role === 'participant' && (
                    <IconButton
                      icon={UserMinus}
                      label={`Remove ${member.login}`}
                      size="sm"
                      onClick={() => {
                        setMemberToRemove(member);
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>
      <ConfirmDialog
        open={memberToRemove !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setMemberToRemove(null);
        }}
        title="Remove member?"
        message={`${memberToRemove?.login ?? ''} will lose access to “${project.name}” right away.`}
        confirmLabel="Remove"
        pending={removeMember.isPending}
        onConfirm={remove}
      />
      <ConfirmDialog
        open={confirmLeave}
        onOpenChange={setConfirmLeave}
        title="Leave project?"
        message={`You will lose access to “${project.name}” until the owner adds you again.`}
        confirmLabel="Leave project"
        pending={removeMember.isPending}
        onConfirm={leave}
      />
    </>
  );
}
