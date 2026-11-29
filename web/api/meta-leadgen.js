// Meta Lead Ads webhook (Page subscription, field "leadgen"): every lead from a
// Facebook/Instagram Instant Form becomes a CRM client + deal, the same way
// /api/lead-intake saves leads (_lib/intakeStore.js), with source "Meta Lead Ad".
//
//   GET  /api/meta-leadgen   Meta's subscription check (hub.mode / hub.verify_token / hub.challenge)
//   POST /api/meta-leadgen   lead notifications, signed with X-Hub-Signature-256
//
// The notification only carries ids; the lead itself is read from the Graph
// API with a Page access token. Each Page id maps to a company through
// META_LEADGEN_PAGES. Meta retries failed deliveries, so saving is idempotent
// on leadgen_id (ids from metaIds(); a lead whose note already exists is
// skipped) and any failure answers 500 so Meta tries again.
//
// Web-signature handler (Request -> Response) on purpose: the signature is
// over the raw body, and the (req, res) helpers would hand us parsed JSON.
//
// Env (Vercel project settings, never in code): META_APP_SECRET,
// META_VERIFY_TOKEN, META_PAGE_ACCESS_TOKEN, META_LEADGEN_PAGES, plus the
// existing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY. Setup: docs/META_LEADGEN_SETUP.md.
// No consent records: a lead form isn't SMS/email marketing consent.
import { createClient } from "@supabase/supabase-js";
import { leadIsUsable } from "./_lib/leadIntake.js";
import { saveIntakeLead } from "./_lib/intakeStore.js";
import { fetchGraphLead, leadFromGraph, leadgenChanges, metaIds, pageCompanies, safeEqual, verifySignature } from "./_lib/metaLeadgen.js";

const text = (status, body = "") => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

function subscriptionCheck(url) {
  const p = url.searchParams;
  if (p.get("hub.mode") === "subscribe" && safeEqual(p.get("hub.verify_token"), process.env.META_VERIFY_TOKEN)) {
    return text(200, p.get("hub.challenge") || "");
  }
  return text(403, "Forbidden");
}

async function saveLead(supabase, companies, change) {
  const tag = `meta-leadgen ${change.leadgen_id}`;
  const companyId = companies.get(change.page_id);
  if (!companyId) {
    console.warn(`${tag}: page ${change.page_id} is not in META_LEADGEN_PAGES, skipped`);
    return;
  }
  const ids = metaIds(change.leadgen_id);
  const { data: seen, error } = await supabase.from("notes").select("id").eq("id", ids.note).maybeSingle();
  if (error) throw error;
  if (seen) {
    console.log(`${tag}: already saved`);
    return;
  }

  const graphLead = await fetchGraphLead(change.leadgen_id, {
    token: process.env.META_PAGE_ACCESS_TOKEN,
    appSecret: process.env.META_APP_SECRET
  });
  const lead = leadFromGraph(graphLead, change.leadgen_id);
  if (!leadIsUsable(lead)) {
    // Retrying won't fix it. The Lead Ads Testing Tool's dummy leads land here.
    const names = (graphLead.field_data || []).map(f => f.name).join(", ");
    console.warn(`${tag}: no name plus valid US phone or email (fields: ${names}), skipped`);
    return;
  }
  const saved = await saveIntakeLead(supabase, companyId, lead, ids);
  if (!saved) {
    console.warn(`${tag}: company ${companyId} doesn't exist, skipped`);
    return;
  }
  console.log(`${tag}: saved`, { company: companyId, ...saved });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "GET") return subscriptionCheck(url);
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "GET, POST" } });

    const raw = await request.text();
    if (!verifySignature(raw, request.headers.get("x-hub-signature-256"), process.env.META_APP_SECRET)) {
      return text(403, "Invalid signature");
    }
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return text(400, "Invalid JSON");
    }

    const changes = leadgenChanges(payload);
    if (!changes.length) return text(200, "ok");
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    const companies = pageCompanies(process.env.META_LEADGEN_PAGES);
    try {
      for (const change of changes) await saveLead(supabase, companies, change);
    } catch (err) {
      // Meta retries; the leads already saved in this batch are skipped next time.
      console.error("meta-leadgen failed", err?.message || err);
      return text(500, "Could not save the lead");
    }
    return text(200, "ok");
  }
};
