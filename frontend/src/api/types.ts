import type { components } from './schema';

type Schemas = components['schemas'];

export type TokenResponse = Schemas['TokenResponse'];
export type GoogleSignInResponse = Schemas['GoogleSignInResponse'];
export type LoginRequest = Schemas['LoginRequest'];
export type RegisterRequest = Schemas['RegisterRequest'];
export type UserResponse = Schemas['UserResponse'];
export type Me = Schemas['MeResponse'];
export type ChangeEmailRequest = Schemas['ChangeEmailRequest'];
export type ResetPasswordRequest = Schemas['ResetPasswordRequest'];
export type AcceptedResponse = Schemas['AcceptedResponse'];

export type Project = Schemas['ProjectResponse'];
export type ProjectRole = Schemas['ProjectRole'];
export type ProjectUpsertRequest = Schemas['ProjectUpsertRequest'];
export type Member = Schemas['MemberResponse'];
export type Invitation = Schemas['InvitationResponse'];
export type InviteResult = Schemas['InviteResultResponse'];
export type InvitationPreview = Schemas['InvitationPreviewResponse'];
export type AcceptedInvitation = Schemas['AcceptedInvitationResponse'];

export type PageSummary = Schemas['PageSummaryResponse'];
export type Page = Schemas['PageResponse'];
export type TrashedPage = Schemas['TrashedPageResponse'];

export type PageVersionSummary = Schemas['PageVersionSummaryResponse'];
export type PageVersion = Schemas['PageVersionResponse'];

export type PageSearchResult = Schemas['PageSearchResultResponse'];

export type Attachment = Schemas['AttachmentResponse'];

export type ShareLink = Schemas['ShareLinkResponse'];
export type CreatedShareLink = Schemas['CreatedShareLinkResponse'];
export type ShareLinkCreateRequest = Schemas['ShareLinkCreateRequest'];
export type SharedPage = Schemas['SharedPageResponse'];
export type SharedPageSummary = Schemas['SharedPageSummaryResponse'];

export type Features = Schemas['FeaturesResponse'];
export type AiRequest =
  | Schemas['RewriteRequest']
  | Schemas['SummarizeRequest']
  | Schemas['ChangeToneRequest']
  | Schemas['TranslateRequest']
  | Schemas['CustomRequest']
  | Schemas['FormatRequest']
  | Schemas['GeneratePageRequest'];
export type AiTone = Schemas['ToneOptions']['tone'];
export type FormatOptions = Schemas['FormatOptions'];
export type FormatElement = Schemas['FormatOptions']['elements'][number];
