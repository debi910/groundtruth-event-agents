import { describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/weather", async (orig) => ({ ...(await orig<object>()), getRainRisk: async () => ({ status: "unavailable", reason: "test" }) }));
const { POST } = await import("../src/app/api/plan/route");
const { GET } = await import("../src/app/api/health/route");

const valid = { input: { eventType: "birthday", date: "2027-10-29", budget: 60000, guests: 40, city: "delhi", venue: "indoor", food: "nonveg", notes: "" }, mode: "trio" };
const req = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/plan", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": headers.ip ?? "1.1.1.1", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

describe("/api/plan", () => {
  it("400 on invalid JSON", async () => expect((await POST(req("{nope", { ip: "a" }))).status).toBe(400));
  it("400 on schema violations, with details", async () => {
    const res = await POST(req({ ...valid, input: { ...valid.input, city: "atlantis" } }, { ip: "b" }));
    expect(res.status).toBe(400);
    expect((await res.json()).details.join(" ")).toMatch(/city/);
  });
  it("400 on unknown top-level fields", async () => expect((await POST(req({ ...valid, admin: true }, { ip: "c" }))).status).toBe(400));
  it("413 on oversized bodies", async () => expect((await POST(req(valid, { ip: "d", "content-length": "99999" }))).status).toBe(413));
  it("403 on cross-site origins", async () => expect((await POST(req(valid, { ip: "e", origin: "https://evil.example", host: "localhost" }))).status).toBe(403));
  it("200 with a labelled backup plan when no key is configured", async () => {
    const res = await POST(req(valid, { ip: "f" }));
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.result.provider).toBe("rule-based-backup");
    expect(j.grounding.holidays.clashes[0].holiday.name).toMatch(/Diwali/);
  });
  it("429 after the per-minute limit", async () => {
    let last = 0;
    for (let i = 0; i < 10; i++) last = (await POST(req({ bad: 1 }, { ip: "g" }))).status;
    expect(last).toBe(429);
  });
});

describe("/api/health", () => {
  it("reports status without exposing keys", async () => {
    const j = await GET().json();
    expect(j.ok).toBe(true);
    expect(JSON.stringify(j)).not.toMatch(/AIza|gsk_/);
  });
});
