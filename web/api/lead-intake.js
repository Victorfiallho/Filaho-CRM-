// Leads pushed in by automation tools (Zapier/Make "Facebook Lead Ads",
// website forms):
//
//   POST /api/lead-intake?company=<company id>&key=<LEAD_INTAKE_SECRET>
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
import { query, readForm } from "./_lib/http.js";

function secretMatches(given) {
  const expected = process.env.LEAD_INTAKE_SECRET;
  if (!expected || !given) return false;
  const a = Buffer.from(String(given));
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("allow", "POST");
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  const params = query(req);
  if (!secretMatches(params.get("key") || req.headers["x-intake-secret"])) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  let lead;
  try {
    lead = parseLeadPayload(await readForm(req));
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || "Could not read the request body." });
    return;
  }
  if (!leadIsUsable(lead)) {
    res.status(422).json({ error: "A lead needs a name and a valid US phone or an email." });
    return;
  }

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  try {
    const saved = await saveIntakeLead(supabase, String(params.get("company") || ""), lead);
    if (!saved) {
      res.status(404).json({ error: "Unknown company." });
      return;
    }
    res.status(saved.new_deal ? 201 : 200).json({ ok: true, ...saved });
  } catch (err) {
    // A 500 makes Zapier/Make retry, which a lost lead needs.
    console.error("lead-intake failed", err);
    res.status(500).json({ error: "Could not save the lead." });
  }
}
