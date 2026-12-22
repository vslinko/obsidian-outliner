import { AddressInfo } from "node:net";
import WebSocket, { WebSocketServer } from "ws";

const loadBridgeServer = () => import("../bridge-server");

describe("bridgeServerOptions", () => {
  let wss: WebSocketServer;
  let clients: WebSocket[];

  beforeEach(async () => {
    const { bridgeServerOptions } = await loadBridgeServer();
    wss = new WebSocketServer(bridgeServerOptions({ port: 0 }));
    clients = [];
    await new Promise<void>((resolve) => wss.once("listening", resolve));
  });

  afterEach(async () => {
    for (const client of clients) {
      client.terminate();
    }
    await new Promise<void>((resolve) => wss.close(() => resolve()));
  });

  const connect = (origin?: string) => {
    const { port } = wss.address() as AddressInfo;
    const client = new WebSocket(
      `ws://127.0.0.1:${port}`,
      origin === undefined ? {} : { origin },
    );
    clients.push(client);
    return new Promise<"open" | number>((resolve, reject) => {
      client.once("open", () => resolve("open"));
      client.once("unexpected-response", (_req, res) =>
        resolve(res.statusCode ?? 0),
      );
      client.once("error", reject);
    });
  };

  test("listens on the IPv4 loopback address only", () => {
    expect(wss.address()).toMatchObject({
      address: "127.0.0.1",
      family: "IPv4",
    });
  });

  test("accepts a client that sends no Origin, like the Jest environment", async () => {
    await expect(connect()).resolves.toBe("open");
  });

  test("accepts the Obsidian app origin", async () => {
    await expect(connect("app://obsidian.md")).resolves.toBe("open");
  });

  test("rejects a client from another origin, like a web page", async () => {
    await expect(connect("https://untrusted.invalid")).resolves.toBe(403);
    expect(wss.clients.size).toBe(0);
  });
});
