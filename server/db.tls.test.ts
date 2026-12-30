import { describe, expect, it } from "vitest";
import { databaseTls } from "./db";

const verified = { ssl: { minVersion: "TLSv1.2" } };

describe("database TLS", () => {
  it.each(["mysql-xgid.railway.internal", "localhost", "127.0.0.1", "[::1]"])("skips TLS and can still log in after a MySQL restart for %s", host => {
    expect(databaseTls(`mysql://user:pass@${host}:3306/db`)).toEqual({ allowPublicKeyRetrieval: true });
  });
  it.each(["gateway01.eu-central-1.prod.aws.tidbcloud.com", "shuttle.proxy.rlwy.net", "db.example.com", "railway.internal.example.com", "evil-railway.internal"])("keeps verified TLS for %s", host => {
    expect(databaseTls(`mysql://user:pass@${host}:3306/db`)).toEqual(verified);
  });
  it("keeps TLS when the address cannot be parsed", () => {
    expect(databaseTls("not a url")).toEqual(verified);
  });
});
