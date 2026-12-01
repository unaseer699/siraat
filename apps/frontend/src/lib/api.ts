import type {
  PublicBuildsResponse,
  PublicBuildExpensesResponse,
  RecommendationRequest,
  RecommendationResponse,
  RecommendationDetail,
  SocietyScoreResponse,
  VerificationListResponse,
  VerificationResponse,
  PropertyDetail,
  DeveloperProfile,
  DeveloperStats,
  BoqRequest,
  BoqResponse,
  MaterialRateItem,
  CreateMaterialRateBody,
  PlatformStatsResponse,
  PublicProjectListResponse,
  SocietyListResponse,
  UnapprovedSchemeListResponse,
  UnapprovedSchemeCheckResponse,
  SocietyChangesRequest,
  SocietyChangesResponse,
  TradeCategory,
  SectionCategory,
  ExpenseKind,
  MaterialCategory,
  HousePlanStyle,
  ContractorSummary,
  ContractorListResponse,
  SupplierSummary,
  SupplierListResponse,
  HousePlanSummary,
  HousePlanListResponse,
  HousePlanImage,
  HousePlanImageType,
  HousePlanAccessTier,
  PropertyListingListResponse,
  PropertyListingSummary,
  PropertyListingCountsResponse,
  DealerProfile,
  GroundConditionsResponse,
  HousePlanImageListResponse,
  DocumentType,
  ContractorProject,
} from '@siraat/shared-types';

export type { ContractorProject };

export type { DocumentType, VerificationResponse };

export type { HousePlanImage, HousePlanImageType, HousePlanAccessTier, HousePlanImageListResponse };

export type { MaterialRateItem, CreateMaterialRateBody };

const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
const PROXY_PREFIX = '/api/proxy';

// True only in the Node.js process that renders Server Components — that
// branch (and the real SIRAAT_API_KEY it reads) is dead-code-eliminated from
// the browser bundle, since bundlers statically resolve `typeof window`.
// Server Components already run server-side, so calling the backend
// directly there is safe (the key never reaches the browser); Client
// Components instead go through the same-origin proxy below, which holds
// the key on their behalf. See apps/frontend/src/app/api/proxy/[...path]/route.ts.
const isServer = typeof window === 'undefined';

// `path` is always `/v1/...`. Server-side, it's sent straight to the
// backend with the real key; client-side, it's rewritten to the proxy's
// mirrored namespace (`/v1/admin/x` -> `/api/proxy/admin/x`) and the key is
// left for the proxy to attach.
function resolveTarget(path: string): { url: string; headers: Record<string, string> } {
  if (isServer) {
    return {
      url: `${BACKEND_URL}${path}`,
      headers: {
        Authorization: `Bearer ${process.env.SIRAAT_API_KEY ?? ''}`,
        'X-Siraat-Country-Code': 'PK',
      },
    };
  }
  return { url: path.replace(/^\/v1/, PROXY_PREFIX), headers: {} };
}

// Field-level detail from ZodValidationPipe (apps/backend/src/common/zod-validation.pipe.ts):
// { error_code: 'VALIDATION_ERROR', message, details: [{ path, message }] }.
export interface ApiErrorDetail {
  path: string;
  message: string;
}

// Extends Error (not a bare object) so every existing `err instanceof Error`
// catch block keeps working unchanged — callers that want field-level detail
// can additionally check `err instanceof ApiError`.
export class ApiError extends Error {
  status: number;
  errorCode?: string;
  details?: ApiErrorDetail[];

  constructor(status: number, bodyText: string) {
    let parsed: { error_code?: string; message?: string; details?: ApiErrorDetail[] } | null = null;
    try {
      parsed = JSON.parse(bodyText);
    } catch {
      // Body wasn't JSON (e.g. a proxy/500 HTML page) — fall through to raw text below.
    }
    super(parsed?.message ? `API error ${status}: ${parsed.message}` : `API error ${status}: ${bodyText}`);
    this.name = 'ApiError';
    this.status = status;
    this.errorCode = parsed?.error_code;
    this.details = parsed?.details;
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { url, headers } = resolveTarget(path);
  const res = await fetch(url, {
    // All Siraat endpoints reflect live database state — never serve from Next.js Data Cache
    cache: 'no-store',
    ...init,
    headers: {
      // Fastify rejects a bodiless request that declares a JSON content type
      // (FST_ERR_CTP_EMPTY_JSON_BODY), so only declare it when sending a body.
      ...(init?.body !== undefined && init?.body !== null ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
      ...init?.headers,
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new ApiError(res.status, text);
  }
  // ADMIN CRUD PHASE 1 Chunk 2 — first callers to hit a 204 No Content
  // response (the new DELETE routes). res.json() throws on an empty body,
  // so it's skipped here rather than at each call site.
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export async function fetchPlatformStats(): Promise<PlatformStatsResponse> {
  return apiFetch('/v1/market-intelligence/platform-stats');
}

export async function fetchRecommendations(
  req: RecommendationRequest,
): Promise<RecommendationResponse> {
  return apiFetch('/v1/market-intelligence/recommendations', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export async function fetchRecommendationDetail(id: string): Promise<RecommendationDetail> {
  return apiFetch(`/v1/market-intelligence/recommendations/${id}`);
}

export async function fetchSocieties(params?: {
  city?: string;
  q?: string;
  page?: number;
  limit?: number;
}): Promise<SocietyListResponse> {
  const qs = new URLSearchParams();
  if (params?.city) qs.set('city', params.city);
  if (params?.q) qs.set('q', params.q);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/v1/property-intelligence/societies${suffix}`);
}

// Schemes CDA lists as having no approval - separate from societies on purpose.
export async function fetchPublicProjects(params?: { category?: string; q?: string }): Promise<PublicProjectListResponse> {
  const qs = new URLSearchParams();
  if (params?.category) qs.set('category', params.category);
  if (params?.q) qs.set('q', params.q);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/v1/public-projects${suffix}`);
}

export async function fetchUnapprovedSchemes(params?: {
  q?: string;
  regulator?: string;
  page?: number;
  limit?: number;
}): Promise<UnapprovedSchemeListResponse> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.regulator) qs.set('regulator', params.regulator);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/v1/property-intelligence/unapproved-schemes${suffix}`);
}

export async function checkUnapprovedScheme(name: string): Promise<UnapprovedSchemeCheckResponse> {
  return apiFetch(`/v1/property-intelligence/unapproved-schemes/check?name=${encodeURIComponent(name)}`);
}

export async function fetchSocietyScore(societyId: string): Promise<SocietyScoreResponse> {
  return apiFetch(`/v1/market-intelligence/societies/${societyId}/score`);
}

// Watchlist Chunk 2 — reports what changed for a browser-supplied batch of
// watched society IDs since each one's "date added".
export async function fetchSocietyChanges(
  req: SocietyChangesRequest,
): Promise<SocietyChangesResponse> {
  return apiFetch('/v1/property-intelligence/societies/changes', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export async function fetchSocietyVerifications(
  societyId: string,
): Promise<VerificationListResponse> {
  return apiFetch(`/v1/trust/societies/${societyId}/noc-status`);
}

export async function fetchDeveloperVerification(
  developerId: string,
): Promise<VerificationListResponse> {
  return apiFetch(`/v1/trust/developers/${developerId}/verification`);
}

// Aggregate stats (evidence count, project history, linked societies) — lives in
// property_intelligence, a separate context/table from the trust claims above
// (no FK between them), and is fetched independently.
export async function fetchDeveloperStats(developerId: string): Promise<DeveloperStats> {
  return apiFetch(`/v1/property-intelligence/developers/${developerId}/stats`);
}

export async function fetchPropertyDetail(propertyId: string): Promise<PropertyDetail> {
  return apiFetch(`/v1/property-intelligence/properties/${propertyId}`);
}

export async function fetchConstructionEstimate(
  req: BoqRequest,
): Promise<BoqResponse> {
  return apiFetch('/v1/construction-intelligence/estimates', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

// UI REVIEW finding — submit-evidence previously had the contributor type
// a file path by hand with no real upload behind it. Same presigned-PUT
// pattern as requestHousePlanImageUploadUrl/uploadFileToPresignedUrl further
// down this file: ask the backend for a short-lived upload URL, PUT the
// file straight to the bucket (bypassing this app's own server/proxy), then
// submit the returned key as file_ref.
export async function requestEvidenceUploadUrl(
  societyId: string,
  data: { filename: string; content_type: string },
): Promise<{ upload_url: string; key: string; content_type: string }> {
  return apiFetch('/v1/trust/evidence-submissions/upload-url', {
    method: 'POST',
    body: JSON.stringify({ society_id: societyId, ...data }),
  });
}

export async function submitEvidence(societyId: string, data: {
  type: 'document' | 'photo' | 'receipt' | 'inspection_report';
  source_ref: string;
  file_ref: string;
}): Promise<{ submission_id: string; status: 'pending_review' }> {
  return apiFetch('/v1/trust/evidence-submissions', {
    method: 'POST',
    body: JSON.stringify({ linked_to: societyId, ...data }),
  });
}

export async function fetchEvidenceDownloadUrl(
  evidenceId: string,
): Promise<{ url: string; expires_in_seconds: number }> {
  return apiFetch(`/v1/trust/evidence/${evidenceId}/download-url`);
}

// Export endpoint returns the report body directly (text/html, Content-Disposition:
// attachment) rather than JSON — bypasses apiFetch's res.json() and reads the
// filename the backend chose off the response header instead of guessing one here.
export async function fetchRecommendationExport(
  id: string,
): Promise<{ blob: Blob; filename: string }> {
  const { url, headers } = resolveTarget(`/v1/market-intelligence/recommendations/${id}/export`);
  const res = await fetch(url, {
    cache: 'no-store',
    headers,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API error ${res.status}: ${text}`);
  }
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : `recommendation-${id}.html`;
  const blob = await res.blob();
  return { blob, filename };
}

// CONTRACTOR DIRECTORY Chunk 3 — public directory listing + profile, same
// auth level (shared BearerGuard) as fetchSocieties/fetchSocietyScore above.
export async function fetchContractors(params?: {
  trade_category?: string;
  city?: string;
  page?: number;
  limit?: number;
}): Promise<ContractorListResponse> {
  const qs = new URLSearchParams();
  if (params?.trade_category) qs.set('trade_category', params.trade_category);
  if (params?.city) qs.set('city', params.city);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/v1/property-intelligence/contractors${suffix}`);
}

export async function fetchContractor(contractorId: string): Promise<ContractorSummary> {
  return apiFetch(`/v1/property-intelligence/contractors/${contractorId}`);
}

export async function fetchContractorVerifications(
  contractorId: string,
): Promise<VerificationListResponse> {
  return apiFetch(`/v1/trust/contractors/${contractorId}/verification`);
}

// SUPPLIER DIRECTORY Chunk 3 — public directory listing + profile, same
// shape/organization as the Contractor block above.
export async function fetchSuppliers(params?: {
  material_category?: string;
  city?: string;
  q?: string;
  page?: number;
  limit?: number;
}): Promise<SupplierListResponse> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.material_category) qs.set('material_category', params.material_category);
  if (params?.city) qs.set('city', params.city);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/v1/property-intelligence/suppliers${suffix}`);
}

export async function fetchSupplier(supplierId: string): Promise<SupplierSummary> {
  return apiFetch(`/v1/property-intelligence/suppliers/${supplierId}`);
}

export async function fetchSupplierVerifications(
  supplierId: string,
): Promise<VerificationListResponse> {
  return apiFetch(`/v1/trust/suppliers/${supplierId}/verification`);
}

// Linked active material rate submissions for the supplier profile page, via
// findMaterialRatesBySupplierId (SUPPLIER DIRECTORY Chunk 1).
export async function fetchSupplierMaterialRates(supplierId: string): Promise<MaterialRateItem[]> {
  return apiFetch(`/v1/property-intelligence/suppliers/${supplierId}/material-rates`);
}

// HOUSE PLANS DIRECTORY Chunk 2 — public directory listing + profile, same
// shape/organization as the Contractor/Supplier blocks above. No
// verification_status field — this directory was never wired to Trust claims.
export async function fetchHousePlans(params?: {
  area_marla_min?: number;
  area_marla_max?: number;
  bedrooms?: number;
  style?: string;
  page?: number;
  limit?: number;
}): Promise<HousePlanListResponse> {
  const qs = new URLSearchParams();
  if (params?.area_marla_min != null) qs.set('area_marla_min', String(params.area_marla_min));
  if (params?.area_marla_max != null) qs.set('area_marla_max', String(params.area_marla_max));
  if (params?.bedrooms != null) qs.set('bedrooms', String(params.bedrooms));
  if (params?.style) qs.set('style', params.style);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/v1/property-intelligence/house-plans${suffix}`);
}

export async function fetchHousePlan(id: string): Promise<HousePlanSummary> {
  return apiFetch(`/v1/property-intelligence/house-plans/${id}`);
}

// house_plans.preview_image_ref is a private bucket-relative storage key
// (same convention as Evidence.file_ref), never a directly-servable URL — the
// actual image is fetched through this presigned-URL route instead (same
// pattern as fetchEvidenceDownloadUrl above). Callers should skip calling
// this at all when preview_image_ref is '' (the "no image yet" sentinel) —
// see HousePlanImage.tsx.
export async function fetchHousePlanImageUrl(
  id: string,
): Promise<{ url: string; expires_in_seconds: number }> {
  return apiFetch(`/v1/property-intelligence/house-plans/${id}/image-url`);
}

// HOUSE PLAN GALLERY — the tagged elevation/3D-render set (metadata only:
// type, tier, price, has_file — never a raw storage key). Returned for every
// image regardless of tier so the profile page can render GATED images as
// locked placeholders carrying their price.
export async function fetchHousePlanImages(id: string): Promise<HousePlanImageListResponse> {
  return apiFetch(`/v1/property-intelligence/house-plans/${id}/images`);
}

// Presigned URL for one gallery image. The backend refuses this (403) for a
// GATED image — there is no unlock flow yet — so callers should only call
// this for a FREE image with has_file true.
export async function fetchHousePlanImageFileUrl(
  housePlanId: string,
  imageId: string,
): Promise<{ url: string; expires_in_seconds: number }> {
  return apiFetch(`/v1/property-intelligence/house-plans/${housePlanId}/images/${imageId}/url`);
}

// ── Admin (internal, no public UI links to these) ──────────────────────────

export interface CandidateSociety {
  id: string;
  name: string;
  regulator: 'CDA' | 'RDA' | 'LDA' | 'PDA' | 'FDA' | 'MDA' | 'TMA' | 'OTHER';
  city: string;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'ONBOARDED';
  record_type: 'FACT';
  created_at: string;
  updated_at: string;
}

export type ClaimType =
  | 'NOC'
  | 'PLANNING_APPROVAL'
  | 'COMPLETION_CERTIFICATE'
  | 'SHOW_CAUSE_NOTICE'
  | 'ILLEGAL_SCHEME_NOTICE'
  | 'TRANSFER_DEED'
  | 'MORTGAGE_DEED'
  | 'OTHER';

export type EvidenceType = 'document' | 'photo' | 'receipt' | 'inspection_report';

export interface AdminEvidenceItem {
  type: EvidenceType;
  file_ref: string;
  source_ref: string;
  // EVIDENCE DOCUMENT MODEL Chunk 2 — both optional/nullable: the real-world
  // document date (distinct from created_at, when it was entered into
  // Siraat) and its type (distinct from claim_type — one claim can have
  // multiple document types tied to it, e.g. both "NOC" and a later "NOC
  // Cancellation" document). See EvidenceEditor.tsx.
  document_date: string | null;
  document_type: DocumentType | null;
}

export interface AddedEvidenceResult {
  id: string;
  type: EvidenceType;
  file_ref: string;
  source_ref: string;
  document_date: string | null;
  document_type: DocumentType | null;
}

// ADD EVIDENCE TO EXISTING CLAIM — the one admin action for adding a second
// (or third...) piece of evidence to a claim that already exists. Unlike
// the create-a-claim flows above (which send a whole evidence[] array in
// one request, looped server-side), this endpoint takes a single item —
// callers adding several loop client-side, one request per item.
export async function addEvidenceToVerification(
  verificationId: string,
  data: AdminEvidenceItem,
): Promise<AddedEvidenceResult> {
  return apiFetch(`/v1/admin/verifications/${verificationId}/evidence`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function setClaimStatus(
  verificationId: string,
  status: 'VERIFIED' | 'DISPUTED' | 'CANCELLED',
): Promise<{ id: string; status: string; verified_at: string | null }> {
  return apiFetch(`/v1/admin/verifications/${verificationId}/status`, {
    method: 'POST',
    body: JSON.stringify({ status }),
  });
}

export interface CreateSocietyBody {
  name: string;
  city: string;
  min_price: number | null;
  max_price: number | null;
  min_area_marla: number | null;
  max_area_marla: number | null;
  property_types: string[];
  noc_approved: boolean;
  base_confidence: number;
  is_siraat_affiliated: boolean;
  affiliation_disclosure: string | null;
  noc_summary: string | null;
  developer_id: string | null;
  claim: string;
  claim_type: ClaimType;
  target_status: 'VERIFIED' | 'PENDING';
  evidence: AdminEvidenceItem[];
}

export interface AddClaimBody {
  claim: string;
  claim_type: ClaimType;
  target_status: 'VERIFIED' | 'DISPUTED' | 'PENDING';
  evidence: AdminEvidenceItem[];
}

export async function fetchCandidateSocieties(status?: string): Promise<CandidateSociety[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiFetch(`/v1/admin/candidate-societies${qs}`);
}

// ADMIN CRUD PHASE 1 Chunk 2 — all fields optional (partial update); the
// field this exists for is `status` (manual override, e.g. reverting an
// accidental ONBOARDED back to NOT_STARTED), but name/regulator/city are
// correctable too.
export interface UpdateCandidateSocietyBody {
  name?: string;
  regulator?: CandidateSociety['regulator'];
  city?: string;
  status?: CandidateSociety['status'];
}

export async function updateCandidateSociety(
  id: string,
  data: UpdateCandidateSocietyBody,
): Promise<CandidateSociety> {
  return apiFetch(`/v1/admin/candidate-societies/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteCandidateSociety(id: string): Promise<void> {
  return apiFetch(`/v1/admin/candidate-societies/${id}`, { method: 'DELETE' });
}

export interface DeveloperSearchResult {
  id: string;
  name: string;
}

// DEVELOPER-SOCIETY LINK Chunk 3 — powers the admin new-society developer
// search-as-you-type field.
export async function searchDevelopers(query: string): Promise<DeveloperSearchResult[]> {
  return apiFetch(`/v1/admin/developers?search=${encodeURIComponent(query)}`);
}

export interface SocietySearchResult {
  id: string;
  name: string;
  city: string;
}

// DUPLICATE SOCIETY PREVENTION — powers new-society/page.tsx's live
// name+city duplicate-check, before the operator ever submits. Exact
// case-insensitive match, same rule PropertyIntelligenceService.createSociety
// enforces server-side — 0 or 1 results in practice.
export async function searchSocieties(name: string, city: string): Promise<SocietySearchResult[]> {
  const qs = new URLSearchParams({ name, city });
  return apiFetch(`/v1/admin/societies/search?${qs.toString()}`);
}

export async function createSociety(
  data: CreateSocietyBody,
): Promise<{ society_id: string; verification_id: string; candidate_marked_onboarded: boolean }> {
  return apiFetch('/v1/admin/societies', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export interface AdminSociety {
  id: string;
  name: string;
  city: string;
  min_price: number | string | null;
  max_price: number | string | null;
  min_area_marla: number | string | null;
  max_area_marla: number | string | null;
  property_types: string[];
  noc_approved: boolean;
  noc_summary: string | null;
  developer_id: string | null;
  zone?: string | null;
  road?: string | null;
  area_kanal?: number | string | null;
  owner_name?: string | null;
  address?: string | null;
  contact_phones?: string[];
  email?: string | null;
  website?: string | null;
  details_source_url?: string | null;
}

export interface UpdateSocietyBody {
  name?: string;
  city?: string;
  min_price?: number | null;
  max_price?: number | null;
  min_area_marla?: number | null;
  max_area_marla?: number | null;
  property_types?: string[];
  noc_approved?: boolean;
  noc_summary?: string | null;
  developer_id?: string | null;
  zone?: string | null;
  road?: string | null;
  area_kanal?: number | null;
  owner_name?: string | null;
  address?: string | null;
  contact_phones?: string[];
  email?: string | null;
  website?: string | null;
  details_source_url?: string | null;
}

export interface SocietyDetails {
  society_id: string;
  zone: string | null;
  road: string | null;
  area_kanal: number | null;
  owner_name: string | null;
  address: string | null;
  contact_phones: string[];
  email: string | null;
  website: string | null;
  details_source_url: string | null;
}

export async function fetchSocietyDetails(societyId: string): Promise<SocietyDetails> {
  return apiFetch(`/v1/property-intelligence/societies/${societyId}/details`);
}

export async function fetchAdminSociety(id: string): Promise<AdminSociety> {
  return apiFetch(`/v1/admin/societies/${id}`);
}

export async function updateSociety(id: string, data: UpdateSocietyBody): Promise<AdminSociety> {
  return apiFetch(`/v1/admin/societies/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
}

export async function addClaimToSociety(
  societyId: string,
  data: AddClaimBody,
): Promise<{ verification_id: string }> {
  return apiFetch(`/v1/admin/societies/${societyId}/claims`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// MaterialRateItem/CreateMaterialRateBody now come from @siraat/shared-types
// (SUPPLIER DIRECTORY Chunk 2b) — previously hand-duplicated here (and
// separately in admin.controller.ts's local Zod schema), each commented
// "Mirrors ..." the other, exactly the silent-drift risk shared-types exists
// to prevent. Re-exported above for existing callers that import these types
// from '@/lib/api'.

// FIX: admin material-rates table was rendering "Supplier #<id fragment>"
// instead of the linked supplier's name — GET /v1/admin/material-rates now
// resolves and returns it (AdminService.listMaterialRates), so this response
// shape needs supplier_name on top of the plain MaterialRateItem fields.
// Admin-only, mirrors backend's MaterialRateListItem — not in shared-types
// since no other consumer needs supplier_name.
export interface MaterialRateListItem extends MaterialRateItem {
  supplier_name: string | null;
}

export async function fetchMaterialRates(filters?: {
  city?: string;
  material?: string;
}): Promise<MaterialRateListItem[]> {
  const qs = new URLSearchParams();
  if (filters?.city) qs.set('city', filters.city);
  if (filters?.material) qs.set('material', filters.material);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/v1/admin/material-rates${suffix}`);
}

export async function createMaterialRate(data: CreateMaterialRateBody): Promise<MaterialRateItem> {
  return apiFetch('/v1/admin/material-rates', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// CONTRACTOR DIRECTORY Chunk 2b — mirrors ContractorResult in
// apps/backend/src/property-intelligence/property-intelligence.service.ts
export interface ContractorItem {
  id: string;
  name: string;
  trade_categories: TradeCategory[];
  service_cities: string[];
  contact_phone: string;
  contact_whatsapp: string | null;
  is_siraat_affiliated: boolean;
  record_type: 'FACT';
}

export interface CreateContractorBody {
  name: string;
  trade_categories: TradeCategory[];
  service_cities: string[];
  contact_phone: string;
  contact_whatsapp: string | null;
  is_siraat_affiliated: boolean;
}

export async function createContractor(data: CreateContractorBody): Promise<ContractorItem> {
  return apiFetch('/v1/admin/contractors', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// Same claim-adding shape as addClaimToSociety, just against the contractor
// subject_type on the backend (both routes share AdminService.addClaim()).
export async function addClaimToContractor(
  contractorId: string,
  data: AddClaimBody,
): Promise<{ verification_id: string }> {
  return apiFetch(`/v1/admin/contractors/${contractorId}/claims`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// SUPPLIER DIRECTORY Chunk 2b — same shape/organization as the Contractor
// block above (ContractorItem): a lightweight admin-only return shape,
// deliberately without verification_status (a freshly-created supplier has
// none yet). Same relationship to the public SupplierSummary (shared-types,
// added in Chunk 3) as ContractorItem has to ContractorSummary.
export interface SupplierItem {
  id: string;
  name: string;
  material_categories: MaterialCategory[];
  service_cities: string[];
  contact_phone: string;
  contact_whatsapp: string | null;
  is_siraat_affiliated: boolean;
  record_type: 'FACT';
}

export interface CreateSupplierBody {
  name: string;
  material_categories: MaterialCategory[];
  service_cities: string[];
  contact_phone: string;
  contact_whatsapp: string | null;
  other_phones?: string[];
  address?: string | null;
  location_url?: string | null;
  is_siraat_affiliated: boolean;
}

export async function createSupplier(data: CreateSupplierBody): Promise<SupplierItem> {
  return apiFetch('/v1/admin/suppliers', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// Same claim-adding shape as addClaimToContractor, just against the supplier
// subject_type on the backend (both routes share AdminService.addClaim()).
export async function addClaimToSupplier(
  supplierId: string,
  data: AddClaimBody,
): Promise<{ verification_id: string }> {
  return apiFetch(`/v1/admin/suppliers/${supplierId}/claims`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export interface SupplierSearchResult {
  id: string;
  name: string;
}

// Search-as-you-type over GET /admin/suppliers/search?q= — same shape and
// purpose as searchDevelopers above, powering the supplier picker on the
// material-rate form.
export async function searchSuppliers(query: string): Promise<SupplierSearchResult[]> {
  return apiFetch(`/v1/admin/suppliers/search?q=${encodeURIComponent(query)}`);
}

// HOUSE PLANS DIRECTORY Chunk 2 — admin onboarding. No claim/evidence step
// (unlike Society/Contractor/Supplier) — this directory was never wired to
// Trust claims, so creation is a single call. preview_image_ref is
// deliberately omitted here: the backend defaults it to '' ("no image yet"),
// and the real key is set afterward via uploadHousePlanImage once the plan
// (and therefore its id) exists.
export interface CreateHousePlanBody {
  title: string;
  area_marla: number;
  bedrooms: number;
  style: HousePlanStyle;
  description: string;
  contact_whatsapp: string;
  is_siraat_affiliated: boolean;
}

export async function createHousePlan(data: CreateHousePlanBody): Promise<HousePlanSummary> {
  return apiFetch('/v1/admin/house-plans', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// POST /v1/admin/house-plans/:id/upload-image — base64 JSON body, not
// multipart/form-data (the backend runs on the Fastify adapter with no
// @fastify/multipart plugin installed; see admin.controller.ts). Callers
// base64-encode the file client-side (see fileToBase64 in
// admin/new-house-plan/page.tsx) before calling this.
export async function uploadHousePlanImage(
  id: string,
  data: { filename: string; content_type: string; data_base64: string },
): Promise<{ preview_image_ref: string }> {
  return apiFetch(`/v1/admin/house-plans/${id}/upload-image`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// Large-file path for the cover image — same reasoning as
// requestHousePlanImageUploadUrl/uploadFileToPresignedUrl further down
// (Vercel's ~4.5MB serverless body cap trips on the base64 route above for
// anything but a small image). The browser PUTs the raw file straight to
// the bucket; this app's server/proxy only ever sees the small JSON calls.
export async function requestHousePlanPreviewUploadUrl(
  id: string,
  data: { filename: string; content_type: string },
): Promise<{ upload_url: string; key: string; content_type: string }> {
  return apiFetch(`/v1/admin/house-plans/${id}/upload-image-url`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function finalizeHousePlanPreviewUpload(
  id: string,
  data: { key: string; content_type: string },
): Promise<{ preview_image_ref: string }> {
  return apiFetch(`/v1/admin/house-plans/${id}/finalize-image-upload`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// ADMIN CRUD PHASE 1 Chunk 2 — GET /v1/admin/house-plans, backs the new
// admin list page. Same shape/filters as the public fetchHousePlans above,
// different route — the admin route has no verification-status gating (this
// directory never had any) but stays distinct in case admin-only fields are
// ever added to the response.
export async function fetchAdminHousePlans(params?: {
  area_marla_min?: number;
  area_marla_max?: number;
  bedrooms?: number;
  style?: string;
  page?: number;
  limit?: number;
}): Promise<HousePlanListResponse> {
  const qs = new URLSearchParams();
  if (params?.area_marla_min != null) qs.set('area_marla_min', String(params.area_marla_min));
  if (params?.area_marla_max != null) qs.set('area_marla_max', String(params.area_marla_max));
  if (params?.bedrooms != null) qs.set('bedrooms', String(params.bedrooms));
  if (params?.style) qs.set('style', params.style);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/v1/admin/house-plans${suffix}`);
}

// All fields optional (partial update). preview_image_ref is deliberately
// absent — that's uploadHousePlanImage's job, not this one's.
export interface UpdateHousePlanBody {
  title?: string;
  area_marla?: number;
  bedrooms?: number;
  style?: HousePlanStyle;
  description?: string;
  contact_whatsapp?: string;
  is_siraat_affiliated?: boolean;
}

export async function updateHousePlan(id: string, data: UpdateHousePlanBody): Promise<HousePlanSummary> {
  return apiFetch(`/v1/admin/house-plans/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

// Also removes the stored preview image server-side (AdminService.deleteHousePlan)
// — no separate cleanup call needed here.
export async function deleteHousePlan(id: string): Promise<void> {
  return apiFetch(`/v1/admin/house-plans/${id}`, { method: 'DELETE' });
}

// ── House Plan Gallery (admin) ──────────────────────────────────────────────
// Two-step shape, same as create-plan-then-upload-image: create the metadata
// row (type/tier/price) first, then attach a file to the now-known image id.

export interface CreateHousePlanImageBody {
  image_type: HousePlanImageType;
  access_tier: HousePlanAccessTier;
  price: number;
  display_order?: number;
}

export async function createHousePlanImage(
  housePlanId: string,
  data: CreateHousePlanImageBody,
): Promise<HousePlanImage> {
  return apiFetch(`/v1/admin/house-plans/${housePlanId}/images`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function fetchAdminHousePlanImages(housePlanId: string): Promise<HousePlanImageListResponse> {
  return apiFetch(`/v1/admin/house-plans/${housePlanId}/images`);
}

export async function uploadHousePlanImageFile(
  housePlanId: string,
  imageId: string,
  data: { filename: string; content_type: string; data_base64: string },
): Promise<HousePlanImage> {
  return apiFetch(`/v1/admin/house-plans/${housePlanId}/images/${imageId}/upload`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export interface UpdateHousePlanImageBody {
  access_tier?: HousePlanAccessTier;
  price?: number;
  display_order?: number;
}

export async function updateHousePlanImage(
  housePlanId: string,
  imageId: string,
  data: UpdateHousePlanImageBody,
): Promise<HousePlanImage> {
  return apiFetch(`/v1/admin/house-plans/${housePlanId}/images/${imageId}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteHousePlanImage(housePlanId: string, imageId: string): Promise<void> {
  return apiFetch(`/v1/admin/house-plans/${housePlanId}/images/${imageId}`, { method: 'DELETE' });
}

// Large-file upload path — a 3D-render PDF can be several MB, and the
// base64 JSON body from uploadHousePlanImageFile above would trip Vercel's
// ~4.5MB serverless request-body cap (base64 inflates size by ~33% on top
// of the file's own size). This instead: (1) asks the backend for a
// presigned PUT URL, (2) PUTs the raw file straight to that URL — note this
// call deliberately does NOT go through apiFetch/the proxy; it's an
// absolute, pre-signed URL to the storage bucket itself, so the file bytes
// never pass through this app's own server at all — then (3) tells the
// backend the upload is done so it can record storage_ref/content_type.
export async function requestHousePlanImageUploadUrl(
  housePlanId: string,
  imageId: string,
  data: { filename: string; content_type: string },
): Promise<{ upload_url: string; key: string; content_type: string }> {
  return apiFetch(`/v1/admin/house-plans/${housePlanId}/images/${imageId}/upload-url`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function uploadFileToPresignedUrl(uploadUrl: string, file: File): Promise<void> {
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  if (!res.ok) {
    throw new Error(`Direct upload to storage failed: ${res.status} ${await res.text()}`);
  }
}

export async function finalizeHousePlanImageUpload(
  housePlanId: string,
  imageId: string,
  data: { key: string; content_type: string },
): Promise<HousePlanImage> {
  return apiFetch(`/v1/admin/house-plans/${housePlanId}/images/${imageId}/finalize-upload`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// PROJECT COST TRACKER Chunk 2 — an organized, immutable expense ledger per
// construction project.

export type ConstructionProjectStatus = 'ACTIVE' | 'COMPLETE' | 'ON_HOLD';

export interface ProjectResult {
  id: string;
  name: string;
  property_ref: string | null;
  owner_contact: string;
  start_date: string;
  status: ConstructionProjectStatus;
  record_type: 'FACT';
  city: string | null;
  boq_template?: string | null;
  is_public?: boolean;
  public_title?: string | null;
}

export interface CreateProjectBody {
  name: string;
  property_ref: string | null;
  owner_contact: string;
  start_date: string;
  status: ConstructionProjectStatus;
  // WHATSAPP INTEGRATION Phase 6a follow-up — MARKET OBSERVATIONS. Optional:
  // the backend defaults to null when omitted.
  city?: string | null;
}

export async function createProject(data: CreateProjectBody): Promise<ProjectResult> {
  return apiFetch('/v1/admin/projects', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// ADMIN PROJECT EDIT — administrative metadata only (name/city/owner_contact/
// status); start_date/property_ref/record_type/id aren't editable. Partial:
// only the fields present are changed, same convention as UpdateHousePlanBody.
export interface UpdateProjectBody {
  name?: string;
  boq_template?: string | null;
  city?: string | null;
  owner_contact?: string;
  status?: ConstructionProjectStatus;
  is_public?: boolean;
  public_title?: string | null;
}

export async function updateProject(id: string, data: UpdateProjectBody): Promise<ProjectResult> {
  return apiFetch(`/v1/admin/projects/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteAdminProject(id: string): Promise<void> {
  await apiFetch(`/v1/admin/projects/${id}`, { method: 'DELETE' });
}

// ADMIN PROJECTS LIST — a lighter-weight row than ProjectResult (no
// property_ref/owner_contact/record_type), plus `total`: the ACTIVE-only
// expense sum across every section, same figure the project detail page's
// running total shows.
export interface ProjectListItem {
  id: string;
  name: string;
  status: ConstructionProjectStatus;
  start_date: string;
  total: number;
}

export interface ProjectListResponse {
  projects: ProjectListItem[];
  total_count: number;
  page: number;
  total_pages: number;
}

export async function fetchAdminProjects(params?: { page?: number; limit?: number }): Promise<ProjectListResponse> {
  const qs = new URLSearchParams();
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/v1/admin/projects${suffix}`);
}

export interface SectionResult {
  id: string;
  project_ref: string;
  category: SectionCategory;
  display_order: number;
  record_type: 'FACT';
}

export interface CreateSectionBody {
  category: SectionCategory;
  display_order: number;
}

export async function createProjectSection(
  projectId: string,
  data: CreateSectionBody,
): Promise<SectionResult> {
  return apiFetch(`/v1/admin/projects/${projectId}/sections`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export type ExpenseStatus = 'ACTIVE' | 'CORRECTED' | 'VOID';

// EXPENSE QUANTITY/RATE Chunk 2 — closed enum, no free-text, matches the
// backend's EXPENSE_UNITS exactly (admin.controller.ts).
export type ExpenseUnit = 'PCS' | 'KG' | 'TON' | 'BAG' | 'CFT' | 'SFT' | 'SQM' | 'RFT' | 'LTR';
export const EXPENSE_UNIT_OPTIONS: ExpenseUnit[] = ['PCS', 'KG', 'TON', 'BAG', 'CFT', 'SFT', 'SQM', 'RFT', 'LTR'];
// SQM is shown as METER: tiles are bought by the meter (square metre).
export const SQFT_PER_SQM = 10.7639;
export function expenseUnitLabel(u: string): string {
  return u === 'SQM' ? 'METER' : u;
}
// "= 2,152.78 sq ft" for a quantity in meters; '' for any other unit.
export function sqftEquivalent(quantity: number | string | null | undefined, unit: string | null | undefined): string {
  const q = Number(quantity);
  if (unit !== 'SQM' || !Number.isFinite(q) || q <= 0) return '';
  return ` (= ${(Math.round(q * SQFT_PER_SQM * 100) / 100).toLocaleString()} sq ft)`;
}

// WHATSAPP EXPENSE BADGE — Frontend. Matches the backend's ExpenseSource
// (construction-intelligence/entities/project-expense.entity.ts) exactly —
// this type was already returned by the API since WhatsApp Integration
// Phase 5 but had no frontend consumer until now.
export type ExpenseSource = 'WHATSAPP' | 'MANUAL' | 'IMPORT';

export interface ExpenseResult {
  id: string;
  section_ref: string;
  expense_date: string;
  description: string;
  vendor_name: string;
  paid_by?: string | null;
  kind?: ExpenseKind | null;
  vendor_contact: string | null;
  linked_contractor_id: string | null;
  linked_supplier_id: string | null;
  amount: number;
  quantity: number | null;
  unit: ExpenseUnit | null;
  rate: number | null;
  record_type: 'FACT';
  status: ExpenseStatus;
  supersedes_id: string | null;
  void_reason: string | null;
  source: ExpenseSource | null;
}

// May be negative — a correction to a prior expense is a new row with a
// negative amount, never an edit to the original (Law 3: FACT records are
// immutable). Same field shape submitted for editProjectExpense below — an
// edit is the full replacement content for a new superseding row, not a
// partial diff.
//
// EXPENSE QUANTITY/RATE Chunk 2 — amount is nullable: the server computes it
// when quantity+rate are both present (ConstructionProjectService.
// resolveActualCost), overriding whatever's sent here. The cross-field "one
// or the other is required" rule is NOT re-validated client-side beyond
// disabling the amount input (see ExpenseForm) — the server is the single
// enforcement point; its 400 surfaces directly if violated some other way.
export interface CreateExpenseBody {
  expense_date: string;
  description: string;
  vendor_name: string;
  vendor_contact: string | null;
  linked_contractor_id: string | null;
  linked_supplier_id: string | null;
  amount: number | null;
  quantity: number | null;
  unit: ExpenseUnit | null;
  rate: number | null;
}

export async function createSectionExpense(
  sectionId: string,
  data: CreateExpenseBody,
): Promise<ExpenseResult> {
  return apiFetch(`/v1/admin/sections/${sectionId}/expenses`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// EXPENSE EDIT/DELETE Chunk 2 — NOT a field update server-side: creates a new
// ACTIVE row (supersedes_id -> the original) and flips the original to
// CORRECTED. See ConstructionProjectService.editExpense.
export async function editProjectExpense(
  projectId: string,
  expenseId: string,
  data: CreateExpenseBody,
): Promise<ExpenseResult> {
  return apiFetch(`/v1/admin/projects/${projectId}/expenses/${expenseId}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

// Voids the row (status = VOID, void_reason set) — never deletes it. See
// ConstructionProjectService.voidExpense.
export async function voidProjectExpense(
  projectId: string,
  expenseId: string,
  reason: string,
): Promise<ExpenseResult> {
  return apiFetch(`/v1/admin/projects/${projectId}/expenses/${expenseId}`, {
    method: 'DELETE',
    body: JSON.stringify({ reason }),
  });
}

export async function moveProjectExpenses(
  projectId: string,
  expenseIds: string[],
  category: SectionCategory,
  kind: ExpenseKind | null,
): Promise<{ moved: number; skipped: number }> {
  return apiFetch(`/v1/admin/projects/${projectId}/expenses/move`, {
    method: 'POST',
    body: JSON.stringify({ expense_ids: expenseIds, category, kind }),
  });
}

export async function importProjectExpenses(
  projectId: string,
  lines: unknown[],
): Promise<{ imported: number; total: number }> {
  return apiFetch(`/v1/admin/projects/${projectId}/import-expenses`, {
    method: 'POST',
    body: JSON.stringify({ lines }),
  });
}

export interface SectionWithExpenses extends SectionResult {
  expenses: ExpenseResult[];
  subtotal: number;
}

// WHATSAPP EXPENSE BADGE — Frontend. Mirrors
// ConstructionProjectService.WhatsappActivitySummary — live-computed,
// ACTIVE-only count/total of CONFIRMED WhatsApp expenses on this project,
// already returned by the API since Phase 5 but unused on the frontend
// until now.
export interface WhatsappActivitySummary {
  confirmed_count: number;
  total_amount: number;
}

export interface ProjectWithSectionsAndExpenses extends ProjectResult {
  sections: SectionWithExpenses[];
  total: number;
  whatsapp_activity: WhatsappActivitySummary;
}

// Admin-route fetch — used by the admin management page
// (admin/project/[id]/page.tsx), which legitimately belongs under /admin.
// includeAllStatuses (EXPENSE EDIT/DELETE Chunk 2) additionally returns
// CORRECTED/VOID rows per section for the admin's collapsed-by-default
// history reveal — subtotal/total are always ACTIVE-only regardless (see
// ConstructionProjectService). Admin-only: fetchProjectDashboard below has
// no equivalent option.
export async function fetchProject(
  id: string,
  opts?: { includeAllStatuses?: boolean },
): Promise<ProjectWithSectionsAndExpenses> {
  const qs = opts?.includeAllStatuses ? '?include_all_statuses=true' : '';
  return apiFetch(`/v1/admin/projects/${id}${qs}`);
}

// PROJECT COST TRACKER Chunk 2 fix — a genuinely public route
// (ConstructionProjectController, construction-intelligence module), same
// data as fetchProject above (both call
// ConstructionProjectService.getProjectWithSectionsAndExpenses) but under
// the public namespace, matching the pattern every other "public" page in
// this app follows. Used by the private-link dashboard
// (app/project/[id]/page.tsx) instead of the admin route.
export async function fetchProjectDashboard(id: string): Promise<ProjectWithSectionsAndExpenses> {
  return apiFetch(`/v1/construction-intelligence/projects/${id}`);
}

export interface ContractorSearchResult {
  id: string;
  name: string;
}

// Search-as-you-type over GET /admin/contractors/search?q= — same shape and
// purpose as searchSuppliers above, powering the contractor picker on the
// project expense form.
export async function searchContractorsByName(query: string): Promise<ContractorSearchResult[]> {
  return apiFetch(`/v1/admin/contractors/search?q=${encodeURIComponent(query)}`);
}

// ─── WHATSAPP REVIEW QUEUE (Week 1 tech debt) ────────────────────────────
// Frontend for the WHATSAPP INTEGRATION Phase 4 admin review-queue
// endpoints (admin.controller.ts) — unmapped senders and stuck drafts,
// previously API-only.

export interface WhatsappUnmappedMessage {
  id: string;
  wa_message_id: string;
  wa_id: string;
  message_type: string;
  message_text: string | null;
  wa_timestamp: string;
  project_ref: string | null;
  status: 'RECEIVED' | 'UNMAPPED' | 'PARSED';
  created_at: string;
}

// GET /v1/admin/whatsapp-unmapped
export async function fetchUnmappedWhatsappMessages(): Promise<WhatsappUnmappedMessage[]> {
  return apiFetch('/v1/admin/whatsapp-unmapped');
}

export type WhatsappDraftStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'EDITED' | 'VOID';
export type WhatsappDraftConfidence = 'HIGH' | 'MEDIUM' | 'LOW';

export interface WhatsappDraft {
  id: string;
  inbound_message_id: string;
  project_ref: string;
  parsed_item: string | null;
  parsed_quantity: number | null;
  parsed_unit: string | null;
  parsed_rate: number | null;
  parsed_trade_category: TradeCategory | null;
  parsed_mentioned_business: string | null;
  confidence: WhatsappDraftConfidence;
  status: WhatsappDraftStatus;
  void_reason: string | null;
  created_at: string;
  // Derived by WhatsappParsingService.listDrafts — a PENDING draft nobody
  // ever replied to, past the confirmation staleness window.
  stale: boolean;
}

// GET /v1/admin/whatsapp-drafts?status= — defaults to PENDING on the backend
// when status is omitted (matches WhatsappParsingService.listDrafts).
export async function fetchWhatsappDrafts(status?: WhatsappDraftStatus): Promise<WhatsappDraft[]> {
  const qs = status ? `?status=${status}` : '';
  return apiFetch(`/v1/admin/whatsapp-drafts${qs}`);
}

// POST /v1/admin/whatsapp-drafts/:id/void — manual resolution for a stuck
// PENDING draft; reason is optional (unlike expense voiding).
export async function voidWhatsappDraft(id: string, reason: string | null): Promise<WhatsappDraft> {
  return apiFetch(`/v1/admin/whatsapp-drafts/${id}/void`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

// POST /v1/admin/whatsapp-drafts/:id/resend-prompt — explicit empty JSON
// body for the same reason publishWhatsappListingDraft below needs one (see
// its comment): apiFetch always sets Content-Type: application/json, and a
// bodiless POST with that header trips Fastify's FST_ERR_CTP_EMPTY_JSON_BODY.
export async function resendWhatsappDraftPrompt(id: string): Promise<{ sent: true }> {
  return apiFetch(`/v1/admin/whatsapp-drafts/${id}/resend-prompt`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// ─── WHATSAPP LISTING INGESTION ──────────────────────────────────────────

export interface WhatsappListingForwarder {
  id: string;
  wa_id: string;
  label: string;
  created_by: string;
  created_at: string;
}

// GET /v1/admin/whatsapp-listing-forwarders
export async function fetchListingForwarders(): Promise<WhatsappListingForwarder[]> {
  return apiFetch('/v1/admin/whatsapp-listing-forwarders');
}

// POST /v1/admin/whatsapp-listing-forwarders
export async function createListingForwarder(data: {
  wa_id: string;
  label: string;
  created_by: string;
}): Promise<WhatsappListingForwarder> {
  return apiFetch('/v1/admin/whatsapp-listing-forwarders', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// DELETE /v1/admin/whatsapp-listing-forwarders/:id
export async function deleteListingForwarder(id: string): Promise<void> {
  await apiFetch(`/v1/admin/whatsapp-listing-forwarders/${id}`, { method: 'DELETE' });
}

export type WhatsappDraftListingStatus = 'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED';

export interface WhatsappDraftListing {
  id: string;
  inbound_message_id: string;
  society_name_raw: string;
  block: string | null;
  plot_number: string;
  size_raw: string | null;
  size_marla: number | null;
  price_lac: number | null;
  status_raw: string | null;
  contact_phone: string | null;
  raw_line: string;
  // Review flags (PENDING_REVIEW drafts only): MISSING_PRICE / PRICE_OUTLIER
  // block "publish all clean"; MISSING_SIZE / REFRESH are informational.
  flags: ('MISSING_PRICE' | 'PRICE_OUTLIER' | 'MISSING_SIZE' | 'REFRESH')[];
  status: WhatsappDraftListingStatus;
  listing_ref: string | null;
  review_note: string | null;
  created_at: string;
}

// GET /v1/admin/whatsapp-listing-drafts?status= — defaults to
// PENDING_REVIEW on the backend when status is omitted.
export async function fetchWhatsappListingDrafts(
  status?: WhatsappDraftListingStatus,
): Promise<WhatsappDraftListing[]> {
  const qs = status ? `?status=${status}` : '';
  return apiFetch(`/v1/admin/whatsapp-listing-drafts${qs}`);
}

// POST /v1/admin/whatsapp-listing-drafts/:id/publish — the one-click
// publish action (no confirm-reply loop, unlike expense drafts). Sends an
// explicit empty JSON body — apiFetch always sets Content-Type:
// application/json, and Fastify's JSON body parser (FST_ERR_CTP_EMPTY_JSON_BODY)
// rejects a request that declares that content-type but sends no body at all.
// contactPhone: omit = keep the draft's own number, null = none, string = corrected.
export async function publishWhatsappListingDraft(
  id: string,
  contactPhone?: string | null,
): Promise<WhatsappDraftListing> {
  return apiFetch(`/v1/admin/whatsapp-listing-drafts/${id}/publish`, {
    method: 'POST',
    body: JSON.stringify(contactPhone === undefined ? {} : { contact_phone: contactPhone }),
  });
}

// POST /v1/admin/whatsapp-listing-drafts/:id/reject
export async function rejectWhatsappListingDraft(
  id: string,
  reason: string | null,
): Promise<WhatsappDraftListing> {
  return apiFetch(`/v1/admin/whatsapp-listing-drafts/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

// ─── WHATSAPP LISTING INGESTION — public read side ───────────────────────

// GET /v1/property-intelligence/listings — active (unexpired) plot listings.
export async function fetchPropertyListings(params?: {
  city?: string;
  society_id?: string;
  size?: string;
  max_price_lac?: number;
  min_size_marla?: number;
  max_size_marla?: number;
}): Promise<PropertyListingListResponse> {
  const qs = new URLSearchParams();
  if (params?.city) qs.set('city', params.city);
  if (params?.society_id) qs.set('society_id', params.society_id);
  if (params?.size) qs.set('size', params.size);
  if (params?.max_price_lac != null) qs.set('max_price_lac', String(params.max_price_lac));
  if (params?.min_size_marla != null) qs.set('min_size_marla', String(params.min_size_marla));
  if (params?.max_size_marla != null) qs.set('max_size_marla', String(params.max_size_marla));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/v1/property-intelligence/listings${suffix}`);
}

// GET /v1/property-intelligence/listings/counts — { [society_id]: active count }.
export async function fetchPropertyListingCounts(): Promise<PropertyListingCountsResponse> {
  return apiFetch('/v1/property-intelligence/listings/counts');
}

// GET /v1/property-intelligence/listings/dealer/:key
export async function fetchDealerProfile(dealerKey: string): Promise<DealerProfile> {
  return apiFetch(`/v1/property-intelligence/listings/dealer/${encodeURIComponent(dealerKey)}`);
}

// POST /v1/listing-alerts — visitor signs up for new-plot WhatsApp alerts.
export async function subscribeListingAlert(data: {
  phone: string;
  society_key: string | null;
  city: string | null;
  max_price_lac: number | null;
  min_size_marla: number | null;
}): Promise<{ id: string; confirmation_sent: boolean }> {
  return apiFetch('/v1/listing-alerts', { method: 'POST', body: JSON.stringify(data) });
}

// ─── Admin: published listings ──────────────────────────────────────────

// GET /v1/admin/property-listings?active=
export async function fetchAdminPropertyListings(active = true): Promise<PropertyListingSummary[]> {
  return apiFetch(`/v1/admin/property-listings?active=${active}`);
}

// POST /v1/admin/property-listings/:id/mark-sold — marks the whole plot sold.
export async function markPropertyListingSold(id: string): Promise<{ marked: number }> {
  return apiFetch(`/v1/admin/property-listings/${id}/mark-sold`, { method: 'POST', body: JSON.stringify({}) });
}

// POST /v1/admin/whatsapp-listing-drafts/publish-clean
export async function publishCleanListingDrafts(): Promise<{ published: number; skipped: number; failed: number }> {
  return apiFetch('/v1/admin/whatsapp-listing-drafts/publish-clean', { method: 'POST', body: JSON.stringify({}) });
}


// ─── GROUND-CONDITION REPORTS ───────────────────────────────────────────

// GET /v1/property-intelligence/ground-conditions?society_key= — reviewed
// reports rolled up per block. Never 404s: NOT_COVERED when none exist.
export async function fetchGroundConditions(societyKey: string): Promise<GroundConditionsResponse> {
  return apiFetch(`/v1/property-intelligence/ground-conditions?society_key=${encodeURIComponent(societyKey)}`);
}

export interface GroundReportInput {
  society_name_raw: string;
  block: string;
  plot_number: string | null;
  reporter_role: 'OWNER' | 'BUILDER' | 'CONTRACTOR' | 'OTHER';
  reporter_phone: string;
  ground_condition: 'SOLID' | 'FILLED' | 'MIXED';
  soil_test_done: boolean;
  foundation_type: 'STANDARD' | 'RAFT' | 'DEEP_STRIP' | 'PILING';
  foundation_depth_ft: number | null;
  extra_cost_lac: number | null;
  build_year: number | null;
  notes: string | null;
  attachment_keys?: string[];
}

// POST /v1/ground-reports — public; lands in the admin review queue.
export async function submitGroundReport(data: GroundReportInput): Promise<{ id: string; status: string }> {
  return apiFetch('/v1/ground-reports', { method: 'POST', body: JSON.stringify(data) });
}

export type GroundReportStatus = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';

// Step 1 of attaching a photo / soil-test PDF: get a presigned PUT, then
// uploadFileToPresignedUrl(upload_url, file); pass the returned key in
// GroundReportInput.attachment_keys.
export async function requestGroundUploadUrl(
  contentType: string,
): Promise<{ key: string; upload_url: string; max_bytes: number }> {
  return apiFetch('/v1/ground-reports/upload-url', { method: 'POST', body: JSON.stringify({ content_type: contentType }) });
}

export async function fetchGroundReportAttachmentUrl(
  id: string,
  index: number,
): Promise<{ url: string; content_type: string }> {
  return apiFetch(`/v1/admin/ground-reports/${id}/attachments/${index}/url`);
}

export interface GroundReportSubmission extends GroundReportInput {
  id: string;
  source: 'WEB' | 'WHATSAPP';
  attachments: { key: string; content_type: string; size_bytes: number }[];
  status: GroundReportStatus;
  review_note: string | null;
  created_at: string;
}

export async function fetchGroundReportSubmissions(status: GroundReportStatus): Promise<GroundReportSubmission[]> {
  return apiFetch(`/v1/admin/ground-reports?status=${status}`);
}

export async function approveGroundReport(id: string): Promise<void> {
  await apiFetch(`/v1/admin/ground-reports/${id}/approve`, { method: 'POST', body: JSON.stringify({}) });
}

export async function rejectGroundReport(id: string, reason: string | null): Promise<void> {
  await apiFetch(`/v1/admin/ground-reports/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) });
}

export type FinishLevel = 'BASIC' | 'STANDARD' | 'PREMIUM';
export type ForecastGroupKey = 'STRUCTURE' | 'SERVICES' | 'FINISHING' | 'SITE_OTHER';

export type LayoutExtraKind = 'FRONT_SHADE' | 'BACK_SHADE' | 'BALCONY' | 'PORCH';
export interface LayoutExtras {
  boundary_wall?: { length_ft: number; rate_per_ft: number } | null;
  items?: { kind: LayoutExtraKind; name: string; area_sqft: number }[];
}

export interface ProjectLayout {
  id: string;
  project_ref: string;
  floors: { name: string; area_sqft: number; drawing_area_sqft?: number | null; allowed_area_sqft?: number | null }[];
  total_area_sqft: number;
  extras: LayoutExtras;
  progress: Partial<Record<ForecastGroupKey, number>>;
  finish_level: FinishLevel;
  price_factors: Partial<Record<ForecastGroupKey, number>>;
  status: 'UNTRUSTED_DATA' | 'CONFIRMED';
  source_note: string | null;
  confirmed_at: string | null;
}

export interface ForecastExtra {
  kind: string;
  name: string;
  quantity: number;
  unit: 'sq ft' | 'ft';
  cost: number;
  basis: string;
}

export interface RateObservation {
  key: string;
  label: string;
  unit: string;
  quantity: number;
  actual_rate: number;
  reference_rate: number;
  ratio: number;
}

export interface MarketRateUsed {
  key: string;
  label: string;
  unit: string;
  rate: number;
  reference_rate: number;
  ratio: number;
  rate_date: string;
  carried_forward: boolean;
  age_days: number;
}

export interface ProjectForecast {
  extras: ForecastExtra[];
  market_rates: MarketRateUsed[];
  structure_index_source: 'MARKET' | 'PURCHASES' | null;
  rate_observations: RateObservation[];
  structure_material_index: number | null;
  structure_index_applied: boolean;
  state: 'FULL' | 'DEGRADED_SUCCESS' | 'NOT_COVERED';
  record_type: 'GENERATED';
  derived_from: string[];
  layout: ProjectLayout | null;
  groups: {
    group: string;
    label: string;
    estimated: number | null;
    spent: number;
    forecast_at_completion: number;
    remaining: number;
    price_factor: number;
    progress_pct: number | null;
    projected_from_progress: number | null;
    items: { key: string; label: string; unit: string; estimated: number; ratio: number; priced_from: 'MARKET' | 'PURCHASES' | 'MANUAL' | null }[];
    other_not_repriced: number | null;
  }[];
  estimated_total: number;
  spent_total: number;
  forecast_total: number;
  per_sqft: number | null;
  reference: { area_sqft: number; date: string; source: string };
  confidence_score: number;
  is_stale: boolean;
  staleness_threshold_days: number;
  affiliation_disclosure: string | null;
  notes: string[];
}

export async function fetchProjectForecast(projectId: string): Promise<ProjectForecast> {
  return apiFetch(`/v1/admin/projects/${projectId}/forecast`);
}

export async function saveProjectLayout(
  projectId: string,
  body: {
    floors: { name: string; area_sqft: number; drawing_area_sqft?: number | null; allowed_area_sqft?: number | null }[];
    finish_level: FinishLevel;
    price_factors?: Partial<Record<ForecastGroupKey, number>> | null;
    source_note?: string | null;
    extras?: LayoutExtras | null;
  },
): Promise<ProjectForecast> {
  return apiFetch(`/v1/admin/projects/${projectId}/layout`, { method: 'POST', body: JSON.stringify(body) });
}

export async function confirmProjectLayout(projectId: string): Promise<ProjectForecast> {
  return apiFetch(`/v1/admin/projects/${projectId}/layout/confirm`, { method: 'POST', body: '{}' });
}

export type ProjectDocumentKind = 'ARCHITECTURAL' | 'STRUCTURAL' | 'ELECTRICAL' | 'PLUMBING' | 'SOIL' | 'OTHER';

export interface ProjectDocument {
  id: string;
  kind: ProjectDocumentKind;
  title: string;
  content_type: string;
  size_bytes: number;
  visible_to_owner: boolean;
  created_at: string;
  download_url: string | null;
}

export interface LayoutExtraction {
  floors: { name: string; covered_area_sqft?: number | null; allowable_area_sqft?: number | null }[];
  boundary_wall_length_ft?: number | null;
  boundary_wall_inferred?: boolean | null;
  extras: { kind: LayoutExtraKind; name: string; area_sqft?: number | null }[];
  notes?: string | null;
}

export async function listAdminProjectDocuments(projectId: string): Promise<ProjectDocument[]> {
  return apiFetch(`/v1/admin/projects/${projectId}/documents`);
}

export async function fetchOwnerProjectDocuments(projectId: string): Promise<ProjectDocument[]> {
  return apiFetch(`/v1/construction-intelligence/projects/${projectId}/documents`);
}

export async function uploadProjectDocument(
  projectId: string,
  file: File,
  meta: { kind: ProjectDocumentKind; title: string; visible_to_owner: boolean },
): Promise<ProjectDocument> {
  const content_type = file.type || 'application/pdf';
  const { upload_url, key } = await apiFetch<{ upload_url: string; key: string }>(
    `/v1/admin/projects/${projectId}/documents/upload-url`,
    { method: 'POST', body: JSON.stringify({ filename: file.name, content_type }) },
  );
  await uploadFileToPresignedUrl(upload_url, file);
  return apiFetch(`/v1/admin/projects/${projectId}/documents/finalize`, {
    method: 'POST',
    body: JSON.stringify({ key, content_type, ...meta }),
  });
}

export async function setProjectDocumentVisibility(projectId: string, docId: string, visible: boolean) {
  return apiFetch(`/v1/admin/projects/${projectId}/documents/${docId}/visibility`, {
    method: 'POST',
    body: JSON.stringify({ visible_to_owner: visible }),
  });
}

export async function deleteProjectDocument(projectId: string, docId: string) {
  return apiFetch(`/v1/admin/projects/${projectId}/documents/${docId}`, { method: 'DELETE' });
}

export async function extractLayoutFromDocument(projectId: string, docId: string): Promise<LayoutExtraction> {
  await apiFetch(`/v1/admin/projects/${projectId}/documents/${docId}/extract-layout`, { method: 'POST', body: '{}' });
  const deadline = Date.now() + 5 * 60_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 4000));
    const s = await apiFetch<{ status: string; result: LayoutExtraction | null; error: string | null }>(
      `/v1/admin/projects/${projectId}/documents/${docId}/extract-layout`,
    );
    if (s.status === 'DONE' && s.result) return s.result;
    if (s.status === 'FAILED') throw new Error(s.error ?? 'The drawing could not be read');
    if (s.status === 'NONE') throw new Error('The read was interrupted (server restarted). Please try again.');
  }
  throw new Error('Reading the drawing took too long. Please try again.');
}

export async function fetchOwnerForecast(projectId: string): Promise<ProjectForecast | { state: 'NOT_COVERED' }> {
  return apiFetch(`/v1/construction-intelligence/projects/${projectId}/forecast`);
}

export interface LiveBoqLine {
  item_key: string;
  item_name: string;
  unit: string;
  planned_quantity: number | null;
  bought_quantity: number;
  remaining_quantity: number | null;
  over_plan_quantity: number;
  spent: number;
  average_paid_rate: number | null;
  today_rate: number | null;
  rate_source: string | null;
  rate_date: string | null;
  remaining_cost: number | null;
  projected_cost: number | null;
  alt?: { unit: string; bought_quantity: number; average_paid_rate: number | null; today_rate: number | null };
}
export interface LiveBoq {
  state: 'FULL' | 'DEGRADED_SUCCESS' | 'NOT_COVERED';
  project: { id: string; name: string; city: string; area_sqft: number | null; floors: number | null; basement: boolean; finish_level: string | null } | null;
  lines: LiveBoqLine[];
  totals: { spent: number; remaining_cost: number | null; projected_cost: number | null; lines_without_rate: number };
  untracked: { count: number; amount: number };
  confidence_score: number;
  is_stale: boolean;
  staleness_threshold_days: number;
  affiliation_disclosure: string | null;
  notes: string[];
  computed_at: string;
}

export async function fetchLiveBoq(projectId: string): Promise<LiveBoq> {
  return apiFetch(`/v1/construction-intelligence/projects/${projectId}/live-boq`);
}

export interface WhatsappDiagnosis {
  configured: { token_set: boolean; phone_number_id_set: boolean; phone_number_id_tail: string | null };
  phone_number_check: { ok: boolean; status: number | null; body: string };
  send: { attempted: boolean; ok: boolean; status: number | null; body: string };
  hint: string;
}

export async function diagnoseWhatsapp(to: string | null): Promise<WhatsappDiagnosis> {
  return apiFetch('/v1/admin/whatsapp/diagnose', { method: 'POST', body: JSON.stringify({ to }) });
}

export async function saveProjectProgress(
  projectId: string,
  progress: Partial<Record<ForecastGroupKey, number>>,
): Promise<ProjectForecast> {
  return apiFetch(`/v1/admin/projects/${projectId}/layout/progress`, {
    method: 'POST',
    body: JSON.stringify({ progress }),
  });
}

export interface StructuralSummary {
  columns: { mark: string; size: string | null; count: number | null }[];
  footings: { mark: string; size: string | null; note: string | null }[];
  slabs: { floor: string; thickness_in: number | null }[];
  concrete: { element: string; strength_psi: number | null }[];
  steel_grade: string | null;
  notes: string | null;
}

export async function readStructuralSummary(projectId: string, docId: string): Promise<StructuralSummary> {
  await apiFetch(`/v1/admin/projects/${projectId}/documents/${docId}/extract-structure`, { method: 'POST', body: '{}' });
  const deadline = Date.now() + 5 * 60_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 4000));
    const s = await apiFetch<{ status: string; result: StructuralSummary | null; error: string | null }>(
      `/v1/admin/projects/${projectId}/documents/${docId}/extract-structure`,
    );
    if (s.status === 'DONE' && s.result) return s.result;
    if (s.status === 'FAILED') throw new Error(s.error ?? 'The drawing could not be read');
    if (s.status === 'NONE') throw new Error('The read was interrupted (server restarted). Please try again.');
  }
  throw new Error('Reading the drawing took too long. Please try again.');
}

export async function setProjectDocumentKind(projectId: string, docId: string, kind: ProjectDocumentKind) {
  return apiFetch(`/v1/admin/projects/${projectId}/documents/${docId}/kind`, {
    method: 'POST',
    body: JSON.stringify({ kind }),
  });
}

export interface MarketRatesView {
  today: string;
  template: string;
  templates: { ALL: string; DAILY: string; WEEKLY_GREY: string; WEEKLY_FINISHING: string };
  due: { key: string; label: string; cadence: 'DAILY' | 'WEEKLY'; stage: 'GREY' | 'FINISHING'; status: 'DUE' | 'OVERDUE' | 'MISSING'; age_days: number | null }[];
  items: { key: string; label: string; group: string; cadence: 'DAILY' | 'WEEKLY'; stage: 'GREY' | 'FINISHING'; unit: string; quote_unit: 'sqm' | 'ton' | null; min: number | null; max: number | null }[];
  baselines: Record<string, { key: string; rate: number | null; source: 'REFERENCE' | 'FIRST_QUOTE' | 'ADMIN' | null; set_date: string | null }>;
  current: {
    key: string;
    label: string;
    unit: string;
    rate: number;
    rate_date: string;
    carried_forward: boolean;
    age_days: number;
    status: 'CURRENT' | 'DUE' | 'OVERDUE' | 'MISSING';
  }[];
  history: {
    date: string;
    rates: Record<string, { rate: number; carried_forward: boolean } | null>;
  }[];
}

export async function fetchMarketRates(days = 14): Promise<MarketRatesView> {
  return apiFetch(`/v1/admin/market-rates/daily?days=${days}`);
}

export async function saveMarketRates(date: string, rates: Record<string, number>): Promise<MarketRatesView> {
  return apiFetch('/v1/admin/market-rates/daily', { method: 'POST', body: JSON.stringify({ date, rates }) });
}

export async function saveMarketRateBaseline(key: string, rate: number): Promise<MarketRatesView> {
  return apiFetch('/v1/admin/market-rates/baseline', { method: 'POST', body: JSON.stringify({ key, rate }) });
}

// GET /v1/construction-intelligence/public-builds — anonymised, owner-shared
// builds only. Never 404s: NOT_COVERED when nothing is shared yet.
export async function fetchPublicBuilds(): Promise<PublicBuildsResponse> {
  return apiFetch('/v1/construction-intelligence/public-builds');
}

export async function fetchPublicBuild(id: string): Promise<PublicBuildsResponse> {
  return apiFetch(`/v1/construction-intelligence/public-builds/${id}`);
}

export async function fetchPublicBuildExpenses(id: string): Promise<PublicBuildExpensesResponse> {
  return apiFetch(`/v1/construction-intelligence/public-builds/${id}/expenses`);
}


// ─── CONTRACTOR PORTFOLIO ───────────────────────────────────────────────────

export interface ProjectFieldsInput {
  title: string;
  society_name: string | null;
  city: string | null;
  plot_size: string | null;
  completed_year: number | null;
  description: string | null;
  photo_keys: string[];
}

export interface PhotoUploadUrl {
  key: string;
  upload_url: string;
  max_bytes: number;
}

const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });

// Public
export async function fetchContractorPortfolio(contractorId: string): Promise<ContractorProject[]> {
  const r = await apiFetch<{ projects: ContractorProject[] }>(`/v1/contractor-portfolio/contractors/${contractorId}/projects`);
  return r.projects;
}
export async function fetchUploadLink(token: string): Promise<{ contractor_id: string; contractor_name: string }> {
  return apiFetch(`/v1/contractor-portfolio/links/${encodeURIComponent(token)}`);
}
export async function requestLinkPhotoUploadUrl(token: string, contentType: string): Promise<PhotoUploadUrl> {
  return apiFetch(`/v1/contractor-portfolio/links/${encodeURIComponent(token)}/upload-url`, json({ content_type: contentType }));
}
export async function submitLinkProject(token: string, data: ProjectFieldsInput): Promise<{ id: string; status: string }> {
  return apiFetch(`/v1/contractor-portfolio/links/${encodeURIComponent(token)}/projects`, json(data));
}

// Admin
export async function fetchAdminContractorProjects(contractorId: string): Promise<ContractorProject[]> {
  const r = await apiFetch<{ projects: ContractorProject[] }>(`/v1/admin/contractor-portfolio/contractors/${contractorId}/projects`);
  return r.projects;
}
export async function fetchPendingProjects(): Promise<ContractorProject[]> {
  const r = await apiFetch<{ projects: ContractorProject[] }>('/v1/admin/contractor-portfolio/pending');
  return r.projects;
}
export async function requestAdminPhotoUploadUrl(contractorId: string, contentType: string): Promise<PhotoUploadUrl> {
  return apiFetch(`/v1/admin/contractor-portfolio/contractors/${contractorId}/upload-url`, json({ content_type: contentType }));
}
export async function createAdminProject(contractorId: string, data: ProjectFieldsInput): Promise<ContractorProject> {
  return apiFetch(`/v1/admin/contractor-portfolio/contractors/${contractorId}/projects`, json(data));
}
export async function addProjectPhotos(projectId: string, photoKeys: string[]): Promise<ContractorProject> {
  return apiFetch(`/v1/admin/contractor-portfolio/projects/${projectId}/photos`, json({ photo_keys: photoKeys }));
}
export async function removeProjectPhoto(projectId: string, key: string): Promise<void> {
  return apiFetch(`/v1/admin/contractor-portfolio/projects/${projectId}/photos?key=${encodeURIComponent(key)}`, { method: 'DELETE' });
}
export async function setProjectStatus(projectId: string, status: 'PUBLISHED' | 'REJECTED'): Promise<ContractorProject> {
  return apiFetch(`/v1/admin/contractor-portfolio/projects/${projectId}/status`, json({ status }));
}
export async function deleteProject(projectId: string): Promise<void> {
  return apiFetch(`/v1/admin/contractor-portfolio/projects/${projectId}`, { method: 'DELETE' });
}
export async function createContractorUploadLink(contractorId: string): Promise<{ token: string }> {
  return apiFetch(`/v1/admin/contractor-portfolio/contractors/${contractorId}/upload-link`, json({}));
}

// One-tick "Verified by Siraat" for contractors and suppliers.
export async function setContractorVerified(id: string, verified: boolean, note?: string): Promise<{ verified: boolean }> {
  return apiFetch(`/v1/admin/contractors/${id}/verified`, { method: 'POST', body: JSON.stringify({ verified, note }) });
}
export async function setSupplierVerified(id: string, verified: boolean, note?: string): Promise<{ verified: boolean }> {
  return apiFetch(`/v1/admin/suppliers/${id}/verified`, { method: 'POST', body: JSON.stringify({ verified, note }) });
}

// Edit / delete for directory entries (admin).
export type UpdateContractorBody = Partial<CreateContractorBody>;
export async function updateContractor(id: string, data: UpdateContractorBody): Promise<ContractorSummary> {
  return apiFetch(`/v1/admin/contractors/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
}
export async function deleteContractor(id: string): Promise<void> {
  return apiFetch(`/v1/admin/contractors/${id}`, { method: 'DELETE' });
}
export type UpdateSupplierBody = Partial<CreateSupplierBody>;
export async function updateSupplier(id: string, data: UpdateSupplierBody): Promise<SupplierSummary> {
  return apiFetch(`/v1/admin/suppliers/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
}
export async function deleteSupplier(id: string): Promise<void> {
  return apiFetch(`/v1/admin/suppliers/${id}`, { method: 'DELETE' });
}


// BILLS & INVOICES attached to expenses (optional). Admin-only until the
// admin ticks "show to owner".
export interface ExpenseBill {
  id: string;
  expense_ref: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  visible_to_owner: boolean;
  created_at: string;
  download_url: string | null;
}

export async function listAdminBills(projectId: string): Promise<ExpenseBill[]> {
  return apiFetch(`/v1/admin/projects/${projectId}/bills`);
}

export async function fetchOwnerBills(projectId: string): Promise<ExpenseBill[]> {
  return apiFetch(`/v1/construction-intelligence/projects/${projectId}/bills`);
}

export async function attachBill(
  projectId: string,
  expenseId: string,
  file: File,
  visible_to_owner: boolean,
): Promise<ExpenseBill> {
  const content_type = file.type || 'application/pdf';
  const { upload_url, key } = await apiFetch<{ upload_url: string; key: string }>(
    `/v1/admin/projects/${projectId}/bills/upload-url`,
    { method: 'POST', body: JSON.stringify({ filename: file.name, content_type }) },
  );
  await uploadFileToPresignedUrl(upload_url, file);
  return apiFetch(`/v1/admin/projects/${projectId}/expenses/${expenseId}/bills`, {
    method: 'POST',
    body: JSON.stringify({ key, filename: file.name, content_type, visible_to_owner }),
  });
}

export async function setBillVisibility(projectId: string, billId: string, visible: boolean) {
  return apiFetch(`/v1/admin/projects/${projectId}/bills/${billId}/visibility`, {
    method: 'POST',
    body: JSON.stringify({ visible_to_owner: visible }),
  });
}

export async function deleteBill(projectId: string, billId: string) {
  return apiFetch(`/v1/admin/projects/${projectId}/bills/${billId}`, { method: 'DELETE' });
}


// SELF-SERVE LIVE PROJECT PLANS (premium) — one row per WhatsApp number.
export type WhatsappPlan = 'TRIAL' | 'PAID' | 'BLOCKED';

export interface WhatsappAccount {
  id: string;
  wa_id: string;
  plan: WhatsappPlan;
  trial_expense_limit: number;
  paid_until: string | null;
  created_at: string;
  projects: number;
  expenses_used: number;
  is_active_paid: boolean;
}

export async function fetchWhatsappAccounts(): Promise<WhatsappAccount[]> {
  return apiFetch<WhatsappAccount[]>('/v1/admin/whatsapp-accounts');
}

export async function setWhatsappAccountPlan(body: {
  wa_id: string;
  plan: WhatsappPlan;
  paid_until?: string | null;
  trial_expense_limit?: number;
}): Promise<void> {
  await apiFetch('/v1/admin/whatsapp-accounts', {
    method: 'POST',
    body: JSON.stringify({ paid_until: null, ...body }),
  });
}
