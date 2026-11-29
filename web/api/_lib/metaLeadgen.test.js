import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fetchGraphLead, leadFromGraph, leadgenChanges, pageCompanies, verifySignature } from "./metaLeadgen.js";

const sign = (body, secret) => "sha256=" + createHmac("sha256", secret).update(body).digest("hex");

describe("verifySignature", () => {
  const body = '{"object":"page","entry":[{"id":"1","changes":[]}]}';

  it("accepts Meta's HMAC of the raw body", () => {
    expect(verifySignature(body, sign(body, "app-secret"), "app-secret")).toBe(true);
  });

  it("rejects a wrong secret, a changed body, a missing header or an unset secret", () => {
    expect(verifySignature(body, sign(body, "other"), "app-secret")).toBe(false);
    expect(verifySignature(body + " ", sign(body, "app-secret"), "app-secret")).toBe(false);
    expect(verifySignature(body, undefined, "app-secret")).toBe(false);
    expect(verifySignature(body, sign(body, ""), "")).toBe(false);
  });
});

describe("pageCompanies", () => {
  it("maps page ids to company ids", () => {
    const map = pageCompanies(" 102603379538335:wish_cabinets , 999:peach_fresh,bad");
    expect(map.get("102603379538335")).toBe("wish_cabinets");
    expect(map.get("999")).toBe("peach_fresh");
    expect(map.size).toBe(2);
  });
});

describe("leadgenChanges", () => {
  it("reads every leadgen change and ignores other fields and bad ids", () => {
    const payload = {
      object: "page",
      entry: [{ id: "102603379538335", time: 1, changes: [
        { field: "leadgen", value: { leadgen_id: "444", page_id: "102603379538335", form_id: "2211372183589131", ad_id: "777", created_time: 1 } },
        { field: "feed", value: { leadgen_id: "555" } },
        { field: "leadgen", value: { leadgen_id: "../me" } }
      ] }]
    };
    expect(leadgenChanges(payload)).toEqual([{ leadgen_id: "444", page_id: "102603379538335", form_id: "2211372183589131", ad_id: "777" }]);
    expect(leadgenChanges({ object: "user", entry: payload.entry })).toEqual([]);
  });
});

describe("leadFromGraph", () => {
  const graphLead = {
    created_time: "2026-11-29T12:00:00+0000",
    form_id: "2211372183589131",
    campaign_id: "120200000000001",
    campaign_name: "Kitchen Leads GA",
    adset_name: "Atlanta 30mi",
    ad_name: "Before/After 1",
    platform: "ig",
    field_data: [
      { name: "what_service_are_you_looking_for?", values: ["Full kitchen remodel"] },
      { name: "when_would_you_like_to_start?", values: ["1-3 months"] },
      { name: "city", values: ["Marietta"] },
      { name: "first_name", values: ["Jane"] },
      { name: "last_name", values: ["Doe"] },
      { name: "email", values: ["Jane@Example.com"] },
      { name: "phone_number", values: ["+14045550134"] }
    ]
  };

  it("maps the form's fields to the CRM lead", () => {
    const lead = leadFromGraph(graphLead, "444");
    expect(lead).toMatchObject({
      name: "Jane Doe", email: "jane@example.com", phone_e164: "+14045550134", city: "Marietta",
      service: "Full kitchen remodel", source: "Meta Lead Ad",
      campaign_id: "120200000000001", campaign_name: "Kitchen Leads GA"
    });
    expect(lead.notes).toBe(
      "when would you like to start: 1-3 months\n" +
      "Meta Lead Ad 444 · form 2211372183589131 · campaign: Kitchen Leads GA · ad set: Atlanta 30mi · ad: Before/After 1 · platform: ig"
    );
  });

  it("prefers a field literally named service", () => {
    const lead = leadFromGraph({ field_data: [{ name: "service", values: ["Custom cabinets or built-ins"] }, { name: "other_service_notes", values: ["x"] }] }, "1");
    expect(lead.service).toBe("Custom cabinets or built-ins");
  });

  it("works for an organic lead with no ad data", () => {
    const lead = leadFromGraph({ is_organic: true, field_data: [{ name: "full_name", values: ["Sam"] }, { name: "email", values: ["s@x.com"] }] }, "9");
    expect(lead).toMatchObject({ name: "Sam", campaign_id: null, campaign_name: null });
    expect(lead.notes).toBe("Meta Lead Ad 9 · organic (not from an ad)");
  });
});

describe("fetchGraphLead", () => {
  it("sends the token as a header with appsecret_proof, never in the URL", async () => {
    let seen;
    const fetchImpl = async (url, init) => { seen = { url, init }; return { ok: true, json: async () => ({ id: "444" }) }; };
    await fetchGraphLead("444", { token: "page-token", appSecret: "app-secret", fetchImpl });
    expect(seen.url).toContain("/444?fields=");
    expect(seen.url).toContain(`appsecret_proof=${createHmac("sha256", "app-secret").update("page-token").digest("hex")}`);
    expect(seen.url).not.toContain("page-token");
    expect(seen.init.headers.authorization).toBe("Bearer page-token");
  });

  it("throws on a Graph error", async () => {
    const fetchImpl = async () => ({ ok: false, status: 400, json: async () => ({ error: { message: "Invalid OAuth access token" } }) });
    await expect(fetchGraphLead("444", { token: "t", appSecret: "s", fetchImpl })).rejects.toThrow("Graph API 400: Invalid OAuth access token");
  });
});
