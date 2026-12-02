// Leads pushed in by automation tools (Zapier/Make "Facebook Lead Ads",
// website forms):
//
//   POST /api/lead-intake?company=<company id>&key=<LEAD_INTAKE_SECRET>
//
// This function also serves Meta's own Lead Ads webhook (/api/meta-leadgen,
// rewritten here; see _lib/metaWebhook.js), so it's a Web-signature handler
// (Request -> Response): Meta's signature needs the raw body.
//
// Form or JSON body, field names per _lib/leadIntake.js. The person is
// matched to an existing client by phone or email (else a new client), and
// gets a deal in the first stage tagged with the Meta campaign, so Reports'
// campaign ROI fills itself. A client who already has a deal for that
// service gets no second one (one deal per service). Extra form answers are
// saved as a note on the deal. The insert lands in the activity feed through
// the leads audit trigger. Saving lives in _lib/intakeStore.js (shared with
// /api/meta-leadgen).
//
// No consent records: a lead form isn't SMS/email marketing consent.
// Without LEAD_INTAKE_SECRET every request is refused.
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { leadIsUsable, parseLeadPayload } from "./_lib/leadIntake.js";
import { saveIntakeLead } from "./_lib/intakeStore.js";
import { handleMetaWebhook, isMetaWebhook } from "./_lib/metaWebhook.js";
import { readForm } from "./_lib/http.js";

function secretMatches(given) {
  const expected = process.env.LEAD_INTAKE_SECRET;
  if (!expected || !given) return false;
  const a = Buffer.from(String(given));
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const json = (status, body, headers = {}) => Response.json(body, { status, headers });

// Form or JSON body as URLSearchParams, the same way readForm() reads it.
async function readBody(request) {
  const raw = await request.text();
  const isJson = /json/i.test(request.headers.get("content-type") || "");
  return readForm({ body: isJson ? JSON.parse(raw || "{}") : raw });
}

async function intake(request) {
  if (request.method !== "POST") return json(405, { error: "Method not allowed" }, { allow: "POST" });
  const params = new URL(request.url).searchParams;
  if (!secretMatches(params.get("key") || request.headers.get("x-intake-secret"))) return json(401, { error: "Unauthorized" });

  let lead;
  try {
    lead = parseLeadPayload(await readBody(request));
  } catch {
    return json(400, { error: "Could not read the request body." });
  }
  if (!leadIsUsable(lead)) return json(422, { error: "A lead needs a name and a valid US phone or an email." });

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  try {
    const saved = await saveIntakeLead(supabase, String(params.get("company") || ""), lead);
    if (!saved) return json(404, { error: "Unknown company." });
    return json(saved.new_deal ? 201 : 200, { ok: true, ...saved });
  } catch (err) {
    // A 500 makes Zapier/Make retry, which a lost lead needs.
    console.error("lead-intake failed", err);
    return json(500, { error: "Could not save the lead." });
  }
}

export default {
  fetch: request => (isMetaWebhook(request) ? handleMetaWebhook(request) : intake(request))
};
