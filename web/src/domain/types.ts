// Row shapes, matching supabase/schema.sql.

export interface Company {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  color: string | null;
  accent: string | null;
  industry: string | null;
  settings: Record<string, unknown>;
  stale_lead_days: number;
}

export interface PipelineStage {
  id: string;
  company_id: string;
  name: string;
  order: number;
  color: string | null;
  type: string | null;
  win_probability: number;
}

export interface Customer {
  id: string;
  company_id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  status: string;
  service_type: string;
  source: string;
  notes: string;
  drive_folder_url: string;
  lat: number | "" | null;
  lng: number | "" | null;
  created_at: string;
  updated_at: string;
}

export interface Lead {
  id: string;
  company_id: string;
  customer_id: string | null;
  name: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  stage_id: string;
  // The deal's own name ("Master bathroom"): one client can have several
  // deals. Empty = named by its service (see domain/deals.ts).
  title?: string;
  service_type: string;
  value: number;
  source: string;
  campaign_id?: string | null;
  campaign_name?: string | null;
  // Owner, next step and lost reason (migration 2026-10-11_10).
  owner_user_id?: string | null;
  next_action?: string | null;
  next_action_date?: string | null;
  lost_reason?: string | null;
  lat: number | "" | null;
  lng: number | "" | null;
  created_at: string;
  updated_at: string;
}

export interface Job {
  id: string;
  company_id: string;
  customer_id: string | null;
  lead_id: string | null;
  title: string;
  status: string;
  service_type: string;
  scheduled_date: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  estimated_value: number;
  drive_folder_url: string;
  source?: string;
  source_uid?: string;
  notes?: string;
  customer_name?: string;
  google_event_id?: string | null;
  closed_at?: string | null;
  owner_user_id?: string | null;
  lat: number | "" | null;
  lng: number | "" | null;
  created_at: string;
  updated_at: string;
}

export interface ImportRecord {
  id: string;
  company_id: string;
  file_name: string;
  source_type: string;
  imported_at: string;
  created_count: number;
  updated_count: number;
  skipped_count: number;
  row_count: number;
}

export interface IntegrationSettings {
  google_oauth: {
    enabled: boolean;
    client_id: string;
    project_id: string;
    javascript_origins: string[];
    scopes?: string;
    connected_at: string;
    granted_scopes: string;
    notes: string;
  };
  google_maps: { enabled: boolean; api_key: string; notes: string };
  google_calendar: { enabled: boolean; calendar_ids: Record<string, string>; notes: string };
  google_sheets: { enabled: boolean; spreadsheet_ids: Record<string, string>; notes: string; source_urls: Record<string, string> };
  google_drive: { enabled: boolean; folder_ids: Record<string, string>; folder_urls: Record<string, string>; picker_api_key: string; notes: string };
  // Secrets (Resend/Twilio keys) live only in server env vars, never here:
  // integration_settings is readable by every signed-in user.
  email_sms: { enabled: boolean; from_email: string; from_phone: string; notes: string };
  meta_ads: { enabled: boolean; ad_account_ids: Record<string, string>; notes: string };
}

export interface RecordNote {
  id: string;
  company_id: string;
  entity_type: string;
  entity_id: string;
  body: string;
  created_at: string;
  user_id: string | null;
}

export interface RecordFile {
  id: string;
  company_id: string;
  entity_type: string;
  entity_id: string;
  name: string;
  url: string;
  provider: string | null;
  created_at: string;
}

export interface AppUser {
  id: string;
  name: string;
  auth_user_id: string | null;
  // Only set by getCurrentAppUser(); rows from listUsers() don't have it.
  permissions?: string[];
}

// Rows returned by RPCs (get_stagnant_leads, get_funnel_summary,
// get_campaign_roi), already aggregated server-side.

export interface StagnantLead {
  lead_id: string;
  name: string;
  stage_id: string;
  value: number;
  days_in_stage: number;
}

export interface FunnelStageSummary {
  stage_id: string;
  stage_name: string;
  stage_order: number;
  stage_type: string | null;
  lead_count: number;
  total_value: number;
  weighted_forecast: number;
  avg_days_in_stage: number | null;
  conversion_rate: number;
}

export interface CampaignRoi {
  campaign_id: string | null;
  campaign_name: string | null;
  spend: number;
  revenue: number;
  leads_count: number;
  roas: number;
  cpl: number;
}

export interface AuditLogEntry {
  id: string;
  company_id: string;
  user_id: string | null;
  entity: string;
  entity_id: string;
  action: string;
  diff: Record<string, unknown>;
  created_at: string;
}

// ── Project costing ─────────────────────────────────────────────────────
// A project is a `jobs` row. A job without a ProjectFinancials row just
// hasn't had costing set up.

export interface CompanyFinanceSettings {
  company_id: string;
  default_minimum_margin_pct: number;
  default_deposit_pct: number;
  default_contingency_pct: number;
  created_at: string;
  updated_at: string;
}

export interface DepositScheduleStep {
  label: string;
  pct: number;
}

export interface ProjectFinancials {
  id: string;
  company_id: string;
  job_id: string;
  original_contract_value: number;
  discounts: number;
  customer_fees: number;
  minimum_margin_pct: number | null;
  desired_margin_pct: number | null;
  minimum_profit_usd: number | null;
  contingency_pct: number | null;
  deposit_pct: number;
  deposit_schedule: DepositScheduleStep[];
  payments_received_manual: number;
  start_date: string | null;
  target_completion_date: string | null;
  profit_release_stage: string;
  created_at: string;
  updated_at: string;
}

export type ChangeOrderStatus = "draft" | "approved" | "rejected";

export interface ChangeOrder {
  id: string;
  company_id: string;
  job_id: string;
  description: string;
  amount: number;
  status: ChangeOrderStatus;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Vendor {
  id: string;
  company_id: string;
  canonical_name: string;
  aliases: string[];
  default_category: string | null;
  location: string;
  created_at: string;
  updated_at: string;
}

export const COST_CATEGORIES = [
  "materials", "subcontractor_labor", "employee_labor", "owner_labor",
  "plumbing", "electrical", "countertop", "cabinets", "flooring",
  "tile_backsplash", "painting", "cleaning", "delivery_freight",
  "equipment_rental", "tools_consumables", "permits_fees", "disposal",
  "fuel_mileage", "payment_processing_fees", "contingency", "other"
] as const;
export type CostCategory = typeof COST_CATEGORIES[number];

export const COST_LINE_ITEM_STATUSES = [
  "planned", "quoted", "approved", "ordered", "committed", "partially_paid",
  "paid", "returned", "partially_refunded", "fully_refunded", "canceled"
] as const;
export type CostLineItemStatus = typeof COST_LINE_ITEM_STATUSES[number];

export interface CostLineItem {
  id: string;
  company_id: string;
  job_id: string;
  category: CostCategory;
  description: string;
  vendor_id: string | null;
  estimated_cost: number;
  quoted_to_customer: number;
  committed_amount: number;
  actual_paid: number;
  internal_cost: number;
  tax: number;
  freight: number;
  discount: number;
  returned_amount: number;
  net_cost: number;
  expected_date: string | null;
  purchase_date: string | null;
  payment_method: string;
  status: CostLineItemStatus;
  responsible_user_id: string | null;
  receipt_id: string | null;
  notes: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ── Project costing: transaction ledger ─────────────────────────────────
export const TRANSACTION_TYPES = [
  "customer_deposit", "progress_payment", "final_payment", "change_order_payment",
  "material_purchase", "labor_payment", "subcontractor_payment", "employee_payment",
  "owner_labor_payment", "vendor_refund", "vendor_credit", "customer_refund",
  "processing_fee", "reimbursement", "owner_draw", "transfer", "adjustment",
  "other_income", "other_expense"
] as const;
export type TransactionType = typeof TRANSACTION_TYPES[number];

export type TransactionStatus = "draft" | "confirmed";

export interface Transaction {
  id: string;
  company_id: string;
  client_id: string | null;
  job_id: string | null;
  transaction_type: TransactionType;
  category: string;
  vendor_id: string | null;
  payee_name: string;
  description: string;
  transaction_date: string;
  due_date: string | null;
  amount: number;
  sales_tax: number;
  payment_method: string;
  account: string;
  status: TransactionStatus;
  receipt_id: string | null;
  reversal_of: string | null;
  created_by: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
}

export const REFUND_STATUSES = ["expected", "submitted", "processing", "received", "denied"] as const;
export type RefundStatus = typeof REFUND_STATUSES[number];

export interface Refund {
  id: string;
  company_id: string;
  job_id: string;
  cost_line_item_id: string | null;
  transaction_id: string | null;
  description: string;
  amount: number;
  status: RefundStatus;
  expected_date: string | null;
  received_date: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ProfitRelease {
  id: string;
  company_id: string;
  job_id: string;
  amount: number;
  released_by: string | null;
  released_at: string;
  notes: string;
  created_at: string;
}

// ── Project costing: Google Drive ───────────────────────────────────────
export type DriveEntityType = "root" | "company" | "client" | "job";

export interface DriveFile {
  id: string;
  company_id: string;
  entity_type: "client" | "job";
  entity_id: string;
  drive_folder_id: string;
  drive_file_id: string;
  file_name: string;
  mime_type: string;
  category: string;
  related_transaction_id: string | null;
  uploaded_by: string | null;
  upload_date: string;
  sync_status: "synced" | "error";
  last_sync_date: string;
  created_at: string;
}

export const PROJECT_DRIVE_SUBFOLDERS = [
  "01 - Proposal & Contract",
  "02 - Invoices & Payments",
  "03 - Costs & Receipts",
  "04 - Materials & Orders",
  "05 - Photos & Videos",
  "06 - Designs & Measurements",
  "07 - Change Orders",
  "08 - Financial Reports"
] as const;

export type MapKind = "customer" | "lead" | "job";

export interface MapRecord {
  id: string;
  kind: MapKind;
  name: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  service_type?: string;
  stage_id?: string;
  status?: string;
  scheduled_date?: string;
  lat: number | "" | null;
  lng: number | "" | null;
}

// ── Public booking page + marketing consent (migration 2026-10-13_11) ────
export type ConsentChannel = "sms" | "email";

export interface ConsentRecord {
  id: string;
  company_id: string;
  contact_id: string | null;
  channel: ConsentChannel;
  purpose: "marketing";
  value: string;
  granted: boolean;
  text_shown: string;
  text_version: number | null;
  source: "booking_page" | "import" | "manual" | "inbound_stop" | "unsubscribe";
  page_url: string;
  ip: string;
  user_agent: string;
  created_at: string;
}

export interface BookingRequest {
  id: string;
  company_id: string;
  customer_id: string | null;
  lead_id: string | null;
  services: string[];
  // The job questions' answers in the order asked; older bookings have a
  // { label: count } object instead.
  details: { label: string; value: string }[] | Record<string, number>;
  preferred_date: string | null;
  preferred_period: "morning" | "afternoon" | null;
  notes: string;
  heard_from: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_term: string;
  utm_content: string;
  // Meta ad IDs, as text (15-20 digits). Empty on rows from before tracking.
  campaign_id?: string;
  adset_id?: string;
  ad_id?: string;
  placement?: string;
  // Every deal the request created; lead_id is the first.
  lead_ids?: string[];
  page_url: string;
  created_at: string;
}

export type ConsentState = "opted_in" | "not_opted_in" | "suppressed";

export interface ContactConsentStatus {
  contact_id: string;
  sms_state: ConsentState;
  sms_at: string | null;
  email_state: ConsentState;
  email_at: string | null;
}

export type MessageChannel = "sms" | "email";

// A text or email to/from a client (migration 2026-10-15_21). Written only
// by the server.
export interface Message {
  id: string;
  company_id: string;
  customer_id: string | null;
  channel: MessageChannel;
  direction: "out" | "in";
  to_addr: string;
  from_addr: string;
  subject: string;
  body: string;
  status: "sent" | "failed" | "received";
  error: string | null;
  sent_by: string | null;
  read_at: string | null;
  created_at: string;
}

// Tasks board (migration 2026-12-14_26). member_ids/waiting_on/created_by
// are users.id; comments are notes with entity_type "task".
export interface TaskColumn {
  id: string;
  company_id: string;
  name: string;
  position: number;
}

export interface TaskChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface TaskChecklist {
  id: string;
  title: string;
  items: TaskChecklistItem[];
}

export interface Task {
  id: string;
  company_id: string;
  column_id: string;
  title: string;
  description: string;
  position: number;
  member_ids: string[];
  labels: string[];
  due_date: string | null;
  waiting_on: string | null;
  checklists: TaskChecklist[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
}
