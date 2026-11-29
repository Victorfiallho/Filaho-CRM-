// Saves one parsed lead (see leadIntake.js) for a company: shared by
// /api/lead-intake (Zapier/Make) and /api/meta-leadgen (Meta's own webhook).
//
// The person is matched to an existing client by phone or email (else a new
// client), and gets a deal in the first stage tagged with the Meta campaign,
// so Reports' campaign ROI fills itself. A client who already has a deal for
// that service gets no second one (one deal per service). Extra form answers
// are saved as a note on the deal. The insert lands in the activity feed
// through the leads audit trigger.
//
// `ids` lets a caller pick the row ids (customer, lead, note) instead of random
// ones: /api/meta-leadgen derives them from Meta's leadgen_id so a retried
// webhook can't create a second client or deal.
//
// Returns null for an unknown company.
import { findClient, intakeStage, matchService } from "./leadIntake.js";

const uid = prefix => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

export async function saveIntakeLead(supabase, companyId, lead, ids = {}) {
  const [company, stages, services, clients] = await Promise.all([
    supabase.from("companies").select("id").eq("id", companyId).maybeSingle(),
    supabase.from("pipeline_stages").select("id, order, type").eq("company_id", companyId),
    supabase.from("company_services").select("service, position").eq("company_id", companyId).order("position"),
    supabase.from("customers").select("id, name, phone, phone_e164, email, service_type").eq("company_id", companyId)
  ]);
  for (const r of [company, stages, services, clients]) if (r.error) throw r.error;
  if (!company.data) return null;

  const serviceNames = (services.data || []).map(s => s.service);
  const service = matchService(lead.service, serviceNames);
  let notes = lead.notes;
  if (lead.service && !service) notes = [`Service asked: ${lead.service}`, notes].filter(Boolean).join("\n");

  let client = findClient(clients.data || [], lead);
  const existingClient = Boolean(client);
  if (!client) {
    const { data, error } = await supabase.from("customers").insert({
      id: ids.customer || uid("cust"), company_id: companyId, name: lead.name, phone: lead.phone, phone_e164: lead.phone_e164, email: lead.email,
      address: lead.address, city: lead.city, state: lead.state, zip: lead.zip,
      status: "active", service_type: service, source: lead.source, notes: ""
    }).select("id, service_type").single();
    if (error) throw error;
    client = data;
  }

  const dealService = service || client.service_type || "";
  const { data: existingDeal, error: dealError } = await supabase.from("leads").select("id")
    .eq("company_id", companyId).eq("customer_id", client.id).eq("service_type", dealService).limit(1).maybeSingle();
  if (dealError) throw dealError;
  if (existingDeal) {
    if (notes) await addNote(supabase, companyId, existingDeal.id, notes, ids.note);
    return { customer_id: client.id, lead_id: existingDeal.id, existing_client: existingClient, new_deal: false };
  }

  // Contact fields are copied from the client by leads_copy_client_contact.
  const leadId = ids.lead || uid("lead");
  const { error: insertError } = await supabase.from("leads").insert({
    id: leadId, company_id: companyId, customer_id: client.id, name: lead.name, stage_id: intakeStage(stages.data || []),
    service_type: dealService, value: 0, source: lead.source, campaign_id: lead.campaign_id, campaign_name: lead.campaign_name,
    next_action: "First contact", next_action_date: new Date().toISOString().slice(0, 10)
  });
  if (insertError) throw insertError;
  if (notes) await addNote(supabase, companyId, leadId, notes, ids.note);

  return { customer_id: client.id, lead_id: leadId, existing_client: existingClient, new_deal: true };
}

async function addNote(supabase, companyId, leadId, body, id) {
  const { error } = await supabase.from("notes").insert({
    id: id || uid("note"), company_id: companyId, entity_type: "lead", entity_id: leadId, body: body.slice(0, 4000), user_id: null
  });
  if (error) console.error("lead intake note failed", error);
}
