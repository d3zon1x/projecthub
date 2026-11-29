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

export type PageSummary = Schemas['PageSummaryResponse'];
export type Page = Schemas['PageResponse'];
export type TrashedPage = Schemas['TrashedPageResponse'];
export type PageCreateRequest = Schemas['PageCreateRequest'];
export type PageUpdateRequest = Schemas['PageUpdateRequest'];
export type PageMoveRequest = Schemas['PageMoveRequest'];

export type PageVersionSummary = Schemas['PageVersionSummaryResponse'];
export type PageVersion = Schemas['PageVersionResponse'];

export type PageSearchResult = Schemas['PageSearchResultResponse'];

export type Attachment = Schemas['AttachmentResponse'];
