// Through the real webhook handler with Supabase and the Graph API faked:
// subscription check, signature, saving, and Meta's retries.
import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { customers: [], leads: [], notes: [], inserts: [] };

function builder(table) {
  const filters = {};
  let pending = null;
  const rows = () => (state[table] || []).filter(r => Object.entries(filters).every(([k, v]) => r[k] === v));
  const self = {
    select: () => self,
    eq: (col, val) => { filters[col] = val; return self; },
    order: () => self,
    limit: () => self,
    insert: row => { pending = row; state.inserts.push({ table, row }); state[table]?.push(row); return self; },
    single: async () => ({ data: pending, error: null }),
    maybeSingle: async () => {
      if (table === "companies") return { data: filters.id === "wish_cabinets" ? { id: "wish_cabinets" } : null, error: null };
      return { data: rows()[0] || null, error: null };
    },
    then: resolve => resolve(pending ? { error: null }
      : { data: table === "pipeline_stages" ? [{ id: "new", order: 1, type: "open" }]
        : table === "company_services" ? [{ service: "Kitchen Cabinets", position: 0 }]
        : rows(), error: null })
  };
  return self;
}

vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from: table => builder(table) }) }));

// Meta posts to /api/meta-leadgen, which vercel.json rewrites to lead-intake.
const { default: handler } = await import("../lead-intake.js");

const PAGE = "102603379538335";
const graphLead = {
  form_id: "2211372183589131", campaign_id: "c1", campaign_name: "Kitchen GA", ad_name: "Ad 1",
  field_data: [
    { name: "service", values: ["Full kitchen remodel"] },
    { name: "timeline", values: ["30 days"] },
    { name: "first_name", values: ["Jane"] },
    { name: "last_name", values: ["Doe"] },
    { name: "email", values: ["jane@example.com"] },
    { name: "phone_number", values: ["(404) 555-0134"] }
  ]
};

const body = (leadgenId = "444", page = PAGE) => JSON.stringify({
  object: "page",
  entry: [{ id: page, time: 1, changes: [{ field: "leadgen", value: { leadgen_id: leadgenId, page_id: page, form_id: "2211372183589131", ad_id: "777", created_time: 1 } }] }]
});

const post = (raw, secret = "app-secret") => handler.fetch(new Request("https://crm.test/api/meta-leadgen", {
  method: "POST",
  headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=" + createHmac("sha256", secret).update(raw).digest("hex") },
  body: raw
}));

const inserted = table => state.inserts.filter(i => i.table === table).map(i => i.row);

beforeEach(() => {
  Object.assign(process.env, {
    META_APP_SECRET: "app-secret", META_VERIFY_TOKEN: "verify-me", META_PAGE_ACCESS_TOKEN: "page-token",
    META_LEADGEN_PAGES: `${PAGE}:wish_cabinets`
  });
  Object.assign(state, { customers: [], leads: [], notes: [], inserts: [] });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => graphLead })));
});

describe("meta-leadgen handler", () => {
  it("answers Meta's subscription check only with the right verify token", async () => {
    const get = token => handler.fetch(new Request(`https://crm.test/api/meta-leadgen?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=12345`));
    const ok = await get("verify-me");
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("12345");
    expect((await get("nope")).status).toBe(403);
  });

  it("leaves Zapier/Make posts (no Meta signature) to the lead-intake path", async () => {
    const res = await handler.fetch(new Request("https://crm.test/api/lead-intake", { method: "POST", body: "{}" }));
    expect(res.status).toBe(401);
  });

  it("rejects a delivery with a bad signature", async () => {
    expect((await post(body(), "wrong-secret")).status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("saves a lead as a client + deal tagged Meta Lead Ad, once", async () => {
    const res = await post(body());
    expect(res.status).toBe(200);
    expect(inserted("customers")[0]).toMatchObject({ id: "cust_meta_444", company_id: "wish_cabinets", name: "Jane Doe", phone_e164: "+14045550134", source: "Meta Lead Ad" });
    expect(inserted("leads")[0]).toMatchObject({ id: "lead_meta_444", stage_id: "new", source: "Meta Lead Ad", campaign_id: "c1", campaign_name: "Kitchen GA" });
    expect(inserted("notes")[0]).toMatchObject({ id: "note_meta_444", entity_id: "lead_meta_444" });
    expect(inserted("notes")[0].body).toContain("Service asked: Full kitchen remodel\ntimeline: 30 days\nMeta Lead Ad 444");

    // Meta retries the same delivery: nothing new.
    expect((await post(body())).status).toBe(200);
    expect(state.inserts).toHaveLength(3);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("skips a page that isn't mapped to a company", async () => {
    expect((await post(body("444", "999"))).status).toBe(200);
    expect(state.inserts).toHaveLength(0);
  });

  it("answers 500 when the Graph API fails, so Meta retries", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: { message: "bad token" } }) })));
    expect((await post(body())).status).toBe(500);
    expect(state.inserts).toHaveLength(0);
  });
});
