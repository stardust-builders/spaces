import { afterEach, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import driver from "pg";
import { Duplex } from "node:stream";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildMcpServer } from "../src/mcp.js";
import { scoped } from "../src/scope.js";
import { classify, connectionOptions, describe, regionOf, seal, unseal, spaceUnavailable, StorageError } from "../src/storage.js";
import { connectStorage, disconnectStorage, storageDetails, storageStatus, testConnection, updateStorageUrl } from "../src/storage-switch.js";
import { createHandler } from "../src/handler.js";
import { newPrincipal, runtimeDb } from "./helpers.js";
import { remember } from "../src/context.js";
import { ensureIndex } from "../src/retrieval.js";
import { pendingNotes } from "../src/librarian.js";

afterEach(() => vi.unstubAllEnvs());
const scope = { accountId: "a", spaceId: "s" };
const url = "postgres://test:dummy@db.example.com/db";
it("authenticates ciphertext and tenant with a fresh IV and strictly sized key", () => {
  for (const key of ["","a".repeat(63),"z".repeat(64)]) {
    vi.stubEnv("BYO_DB_ENCRYPTION_KEY", key);
    expect(() => seal(url,scope)).toThrow(StorageError);
  }
  vi.stubEnv("BYO_DB_ENCRYPTION_KEY", "aa".repeat(32));
  const sealed = seal(url,scope);
  expect(sealed).not.toEqual(seal(url,scope));
  expect(Buffer.from(sealed,"base64url").toString()).not.toContain("dummy");
  expect(unseal(sealed,scope)).toBe(url);
  expect(() => unseal(sealed,{...scope,spaceId:"b"})).toThrow(StorageError);
  const bytes = Buffer.from(sealed,"base64url");
  bytes[30] ^= 1;
  expect(() => unseal(bytes.toString("base64url"),scope)).toThrow(StorageError);
});

it("rejects unsafe addresses, mixed DNS and driver overrides, pins TLS to a public address", async () => {
  vi.stubEnv("NODE_ENV","production");
  vi.stubEnv("BYO_DB_ALLOW_LOCAL","1");
  for (const host of ["localhost","127.0.0.1","10.0.0.1","169.254.169.254","172.16.1.1","192.168.1.1","[::1]","[::ffff:127.0.0.1]","[fd00::1]","[fe80::1]"])
    await expect(connectionOptions(url.replace("db.example.com",host))).rejects.toThrow(StorageError);
  for (const bad of ["invalid",url.replace("postgres","http"),url+"?sslmode=disable",url+"?host=localhost",url+"?sslkey=/etc/passwd"])
    await expect(connectionOptions(bad,async()=>["8.8.8.8"])).rejects.toThrow(StorageError);
  await expect(connectionOptions(url,async()=>["8.8.8.8","10.0.0.2"])).rejects.toThrow(StorageError);
  expect(await connectionOptions(url,async()=>["8.8.8.8"])).toMatchObject({host:"8.8.8.8",ssl:{servername:"db.example.com",rejectUnauthorized:true}});
});

it("migrates through the wire as a restricted role, routes MCP, and fails closed offline", async () => {
  vi.stubEnv("BYO_DB_ALLOW_LOCAL","1");
  vi.stubEnv("BYO_DB_ENCRYPTION_KEY","12".repeat(32));
  vi.stubEnv("LIBRARIAN","off");
  vi.stubEnv("SPACES_WRITE_TOOL","on");
  const {db,owner} = await runtimeDb();
  const pg = await PGlite.create({extensions:{pg_trgm}});
  await pg.exec("create extension pg_trgm; create role tenant nosuperuser; grant create on database postgres to tenant; set role tenant");
  // Exercise pg's actual protocol without binding a TCP port in CI.
  class Wire extends Duplex {
    connect() { queueMicrotask(() => this.emit("connect")); }
    setNoDelay() {}
    _read() {}
    _write(chunk: Buffer, _: string, done: (err?:Error)=>void) {
      if (chunk[0] === 88) { this.push(null); done(); return; }
      pg.execProtocolRaw(chunk).then(data => { if (data.length) this.push(data); done(); }, done);
    }
  }
  const Pool = driver.Pool;
  const wire = vi.spyOn(driver,"Pool").mockImplementation(class extends Pool {
    constructor(options?:driver.PoolConfig) { super({...options,stream:()=>new Wire()}); }
  });
  const raw = "postgres://tenant:dummy@127.0.0.1:1/postgres";
  const p = await newPrincipal(db);
  const server = buildMcpServer(db,{principal:p});
  const client = new Client({name:"storage-test",version:"1"});
  try {
    await scoped(db,p,async tx=>{
      await remember(tx,p,{note:"Private saffron recipe",topic:"cooking"});
      await ensureIndex(tx,p);
    });
    const checkHosted = async (empty:boolean) => {
      for (const name of ["topics","documents","chunks","revisions"])
        expect((await owner.query("select 1 from "+name)).length === 0,name).toBe(empty);
    };
    await expect(connectStorage(db,p,"invalid")).rejects.toThrow(StorageError);
    await checkHosted(false);
    // Readable checks run in a rolled-back transaction and name where they stopped, never the URL.
    expect(await testConnection(raw,p)).toMatchObject({ok:true,failed:null,provider:"Postgres",database:"postgres",tls:false});
    expect((await testConnection(raw,p)).ms).toBeGreaterThan(0);
    expect(await testConnection("postgres://tenant@127.0.0.1/postgres",p)).toMatchObject({ok:false,failed:"url"});
    expect(await storageStatus(db,p)).toBeNull();
    expect((await pg.query("select 1 from pg_namespace where nspname='spaces_data'")).rows).toEqual([]);
    await pg.exec("create schema spaces_data");
    expect(await testConnection(raw,p)).toMatchObject({ok:false,failed:"exists"});
    await expect(connectStorage(db,p,raw)).rejects.toThrow(StorageError);
    await checkHosted(false);
    await pg.exec("drop schema spaces_data");
    await connectStorage(db,p,raw);
    await expect(owner.query("insert into topics(account_id,space_id,title,slug) values ($1,$2,'stale','stale')",[p.accountId,p.spaceId])).rejects.toThrow(/External storage required/);
    await pg.exec("drop index spaces_data.revisions_agent_idx; update spaces_data.storage_version set version=1");
    expect(await storageStatus(db,p)).toBe("Postgres");
    expect((await pg.query("select current_user")).rows).toEqual([{current_user:"tenant"}]);
    expect((await pg.query("select * from spaces_data.revisions where body like '%saffron%'")).rows.length).toBeGreaterThan(0);
    await checkHosted(true);
    // Live status for Home and Storage & privacy: metadata and counts only.
    const live = await storageDetails(db,p,true);
    expect(live).toMatchObject({provider:"Postgres",host:"127.0.0.1",database:"postgres",region:null,health:{ok:true,failed:null}});
    expect(live!.health.notes).toBeGreaterThan(0);
    expect(JSON.stringify(live)).not.toMatch(/dummy|tenant/);
    // A new URL must open this space's own data; anything else leaves the saved URL as it was.
    await pg.exec("update spaces_data.storage_version set space_id=gen_random_uuid()");
    await expect(updateStorageUrl(db,p,raw)).rejects.toMatchObject({stage:"missing"});
    expect((await storageDetails(db,p))?.health).toMatchObject({ok:false,failed:"missing"});
    await pg.query("update spaces_data.storage_version set space_id=$1",[p.spaceId]);
    await updateStorageUrl(db,p,raw);
    expect(await storageStatus(db,p)).toBe("Postgres");
    const [a,b] = InMemoryTransport.createLinkedPair();
    await server.connect(b);
    await client.connect(a);
    const call = async (name:string,args:Record<string,unknown>) => JSON.stringify(await client.callTool({name,arguments:args}));
    expect(await call("remember",{note:"Use cardamom in tea",topic:"cooking"})).toContain("entry_id");
    expect(await call("write",{shape:"skill",slug:"recipes",stance:"confirmed",fields:{title:"Recipes",body:"---\nname: recipes\ndescription: Recipe steps\n---\nBrew saffron tea."}})).toContain("revision");
    expect((await pg.query("select version from spaces_data.storage_version")).rows).toEqual([{version:2}]);
    expect(await call("search",{query:"cardamom"})).toContain("cardamom");
    expect(await call("get_context",{})).not.toContain("isError");
    expect(await scoped(db,p,tx=>pendingNotes(tx,p))).toBeGreaterThan(0);
    await checkHosted(true);
    expect(await owner.query("select * from tool_calls")).toEqual([]);
    for (const table of ["space_storage","calls","agents","librarian_runs","accounts"])
      expect(JSON.stringify(await owner.query("select * from "+table))).not.toMatch(/cardamom|saffron|dummy/);
    wire.mockRestore();
    const failure = await call("remember",{note:"Offline content",topic:"cooking"});
    expect(failure).toContain("space_unavailable");
    expect(failure).toContain("Nothing was read or saved");
    expect(failure).not.toMatch(/dummy|127.0.0.1|Offline content/);
    expect(await call("search",{query:"cardamom"})).toContain("space_unavailable");
    // Resources become a readable JSON-RPC error, not a generic failure.
    await expect(client.readResource({uri:"spaces://profile"})).rejects.toThrow(/Space unavailable/);
    expect((await storageDetails(db,p))?.health).toMatchObject({ok:false,ms:null});
    // HTTP routes: a clear 503 instead of a raw 500, and hooks still get a readable line.
    const handle = createHandler(db,{authenticate:async()=>p,challenge:()=>"Bearer"});
    const http = await handle(new Request("http://x/export",{headers:{authorization:"Bearer t"}}));
    expect(http.status).toBe(503);
    expect(await http.json()).toMatchObject({error:"space_unavailable"});
    const hook = await handle(new Request("http://x/context?format=hook",{headers:{authorization:"Bearer t"}}));
    expect(hook.status).toBe(200);
    expect(JSON.stringify(await hook.json())).toMatch(/Space unavailable.*Postgres/);
    expect(await owner.query("select * from calls where error_code='internal'")).toEqual([]);
    await checkHosted(true);
    await disconnectStorage(db,p);
    expect(await storageStatus(db,p)).toBeNull();
    expect(await owner.query("select 1 from documents where shape='profile'")).toHaveLength(1);
  } finally {
    await client.close(); await server.close();
    wire.mockRestore(); await pg.close(); await db.close();
  }
},60000);

it("describes connections without credentials and classifies failures by code only", () => {
  expect(describe("postgresql://u:secret@ep-quiet-sun-123.eu-central-1.aws.neon.tech/neondb?sslmode=require"))
    .toEqual({provider:"Neon",host:"ep-quiet-sun-123.eu-central-1.aws.neon.tech",database:"neondb",region:"AWS Frankfurt"});
  expect(regionOf("aws-0-us-east-1.pooler.supabase.com")).toBe("AWS N. Virginia");
  expect(regionOf("db.abc.supabase.co")).toBeNull();
  expect(regionOf("db.example.com")).toBeNull();
  expect(() => describe("not a url")).toThrow(StorageError);
  expect(classify({code:"28P01",message:"password authentication failed for user secret"})).toBe("auth");
  expect(classify({code:"SELF_SIGNED_CERT_IN_CHAIN"})).toBe("tls");
  expect(classify(new Error("timeout expired"))).toBe("timeout");
  expect(classify({code:"42P06"})).toBe("exists");
  expect(classify(new Error("anything else"))).toBe("reach");
  expect(spaceUnavailable("Neon").message).toMatch(/own Neon database/);
  expect(new StorageError("auth").message).not.toMatch(/auth/);
});
