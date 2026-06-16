import type { SessionRecord } from "./session.js";

export class BridgeClientError extends Error {
  constructor(
    message: string,
    readonly code?: string
  ) {
    super(message);
    this.name = "BridgeClientError";
  }
}

export class HttpMayaBridgeClient {
  constructor(private readonly session: SessionRecord) {}

  async ping(): Promise<unknown> {
    return this.call("ping", {});
  }

  async call<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    const response = await fetch(`http://${this.session.host}:${this.session.port}/rpc`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        token: this.session.token,
        method,
        params
      })
    });

    if (!response.ok) {
      throw new BridgeClientError(`Maya bridge HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      ok?: boolean;
      result?: T;
      error?: { code?: string; message?: string };
    };

    if (!payload.ok) {
      throw new BridgeClientError(
        payload.error?.message || "Maya bridge returned an error.",
        payload.error?.code
      );
    }

    return payload.result as T;
  }
}

