// Pure helpers for /api/meta-leadgen (Meta Lead Ads webhook): signature check,
// reading the webhook payload, and turning a Graph API lead into the same lead
// shape /api/lead-intake saves (leadIntake.js).
import { createHmac, timingSafeEqual } from "node:crypto";
import { parseLeadPayload } from "./leadIntake.js";

export const LEAD_SOURCE = "Meta Lead Ad";
export const GRAPH_VERSION = "v24.0";
export const LEAD_FIELDS = "created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,is_organic,platform";

export function safeEqual(given, expected) {
  if (!given || !expected) return false;
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(expected));
  return a.length === b.length && timingSafeEqual(a, b);
}

// X-Hub-Signature-256: "sha256=<hex HMAC-SHA256 of the raw body, keyed with the app secret>".
// Must be computed over the exact bytes Meta sent, never a re-serialized object.
export function verifySignature(rawBody, header, appSecret) {
  if (!appSecret) return false;
  const expected = "sha256=" + createHmac("sha256", appSecret).update(rawBody).digest("hex");
  return safeEqual(String(header || "").toLowerCase(), expected);
}

// META_LEADGEN_PAGES="<page id>:<company id>,<page id>:<company id>"
export function pageCompanies(text) {
  const map = new Map();
  for (const pair of String(text || "").split(",")) {
    const [page, company] = pair.split(":").map(s => s.trim());
    if (page && company) map.set(page, company);
  }
  return map;
}

// One entry per new lead in a webhook delivery (Meta may batch several).
export function leadgenChanges(payload) {
  if (payload?.object !== "page") return [];
  const out = [];
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const v = change?.value || {};
      if (change?.field !== "leadgen" || !/^\d+$/.test(String(v.leadgen_id || ""))) continue;
      out.push({
        leadgen_id: String(v.leadgen_id),
        page_id: String(v.page_id || entry.id || ""),
        form_id: String(v.form_id || ""),
        ad_id: String(v.ad_id || "")
      });
    }
  }
  return out;
}

// Row ids derived from the leadgen id: a retried webhook hits the same rows.
export const metaIds = leadgenId => ({
  customer: `cust_meta_${leadgenId}`,
  lead: `lead_meta_${leadgenId}`,
  note: `note_meta_${leadgenId}`
});

// Graph lead -> CRM lead. field_data is [{ name, values: [...] }]; Meta's own
// keys (first_name, last_name, email, phone_number, city, full_name) are
// already understood by parseLeadPayload. A custom question whose key mentions
// "service" fills the deal's service; every other answer (timeline, ...) ends
// up in the deal's note, followed by where the lead came from.
export function leadFromGraph(graphLead, leadgenId) {
  const params = new URLSearchParams();
  const fields = (graphLead?.field_data || []).map(f => [String(f.name || ""), (f.values || []).join(", ")]);
  const hasService = fields.some(([k]) => k.toLowerCase() === "service");
  for (const [k, v] of fields) params.append(!hasService && /service/i.test(k) ? "service" : k, v);

  const lead = parseLeadPayload(params);
  const origin = [
    `${LEAD_SOURCE} ${leadgenId}`,
    graphLead?.form_id && `form ${graphLead.form_id}`,
    graphLead?.campaign_name && `campaign: ${graphLead.campaign_name}`,
    graphLead?.adset_name && `ad set: ${graphLead.adset_name}`,
    graphLead?.ad_name && `ad: ${graphLead.ad_name}`,
    graphLead?.is_organic && "organic (not from an ad)",
    graphLead?.platform && `platform: ${graphLead.platform}`
  ].filter(Boolean).join(" · ");

  return {
    ...lead,
    notes: [lead.notes, origin].filter(Boolean).join("\n"),
    campaign_id: String(graphLead?.campaign_id || "").slice(0, 64) || null,
    campaign_name: String(graphLead?.campaign_name || "").slice(0, 200) || null,
    source: LEAD_SOURCE
  };
}

// The Graph lead, with appsecret_proof (works whether or not the app requires it).
export async function fetchGraphLead(leadgenId, { token, appSecret, fetchImpl = fetch }) {
  if (!token) throw new Error("META_PAGE_ACCESS_TOKEN is not set");
  const proof = createHmac("sha256", appSecret).update(token).digest("hex");
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(leadgenId)}?fields=${LEAD_FIELDS}&appsecret_proof=${proof}`;
  const res = await fetchImpl(url, { headers: { authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Graph API ${res.status}: ${body?.error?.message || "lead fetch failed"}`);
  return body;
}
