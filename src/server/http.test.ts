import { describe, expect, it } from "vitest";
import { readCappedText } from "./http";

const post = (body: BodyInit | null, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/x", { method: "POST", body, headers });

/** A body sent in chunks, recording whether the reader stopped early. */
function chunked(chunks: string[]) {
  const seen = { pulled: 0, cancelled: false };
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = chunks[seen.pulled++];
      if (next === undefined) controller.close();
      else controller.enqueue(new TextEncoder().encode(next));
    },
    cancel() {
      seen.cancelled = true;
    },
  });
  return {
    request: new Request("http://localhost/api/x", { method: "POST", body: stream, duplex: "half" } as RequestInit),
    seen,
  };
}

describe("readCappedText", () => {
  it("reads a body up to the cap, the cap included", async () => {
    expect(await readCappedText(post("héllo"), 6)).toBe("héllo");
    expect(await readCappedText(post(null), 6)).toBe("");
  });

  it("refuses a body whose Content-Length is over the cap, without reading it", async () => {
    expect(await readCappedText(post("tiny", { "content-length": "7" }), 6)).toBeNull();
  });

  it("stops reading as soon as the bytes pass the cap", async () => {
    const { request, seen } = chunked(["abcd", "efgh", "ijkl"]);
    expect(await readCappedText(request, 6)).toBeNull();
    expect(seen.cancelled).toBe(true);
    expect(seen.pulled).toBeLessThan(3);
  });
});
