// A mock push service for the real-API Watch e2e: the server's push sender delivers here (LOWTIDE_E2E_PUSH_SINK)
// instead of to a browser push service. It listens on 127.0.0.1 only, keeps what it receives in memory, and calls
// nothing. The tests read what it got and decrypt it with the browser keys they made.
//
//   POST /push        a push (encrypted body, VAPID headers; x-push-endpoint names the push service URL it was for).
//                     Answers 201, or the status set for that endpoint (410 says the subscription is gone).
//   GET  /deliveries  what it received: [{ endpoint, headers, body (base64), at }], ?endpoint= for one device.
//   POST /status      { endpoint, status }: how to answer the next pushes for that endpoint.
import http from "node:http";

const MAX_BODY = 64 * 1024;

export function startPushSink(port) {
  const deliveries = [];
  const statusFor = new Map();
  const read = (req) =>
    new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on("data", (c) => {
        size += c.length;
        if (size > MAX_BODY) reject(new Error("too big"));
        else chunks.push(c);
      });
      req.on("end", () => resolve(Buffer.concat(chunks)));
      req.on("error", reject);
    });
  const send = (res, status, body) => {
    res.writeHead(status, body === undefined ? {} : { "content-type": "application/json" });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (req.method === "POST" && url.pathname === "/push") {
        const body = await read(req);
        const endpoint = String(req.headers["x-push-endpoint"] ?? "");
        deliveries.push({
          endpoint,
          headers: { ...req.headers },
          body: body.toString("base64"),
          at: new Date().toISOString(),
        });
        return send(res, statusFor.get(endpoint) ?? 201);
      }
      if (req.method === "GET" && url.pathname === "/deliveries") {
        const only = url.searchParams.get("endpoint");
        return send(res, 200, only ? deliveries.filter((d) => d.endpoint === only) : deliveries);
      }
      if (req.method === "POST" && url.pathname === "/status") {
        const { endpoint, status } = JSON.parse((await read(req)).toString("utf8"));
        statusFor.set(String(endpoint), Number(status));
        return send(res, 204);
      }
      return send(res, 404);
    } catch {
      return send(res, 400);
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () =>
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
            server.closeAllConnections();
          }),
      }),
    );
  });
}
