import type { components } from './schema';

type Schemas = components['schemas'];

export type TokenResponse = Schemas['TokenResponse'];
export type LoginRequest = Schemas['LoginRequest'];
export type RegisterRequest = Schemas['RegisterRequest'];
export type UserResponse = Schemas['UserResponse'];

export type Project = Schemas['ProjectResponse'];
export type ProjectRole = Schemas['ProjectRole'];
export type ProjectUpsertRequest = Schemas['ProjectUpsertRequest'];
export type Member = Schemas['MemberResponse'];
export type AddMemberRequest = Schemas['AddMemberRequest'];
