import { describe, it, expect } from "vitest";
import { parseRequest, parseResponse } from "./dwr-parser.js";

// ── Request parsing ──────────────────────────────────────────────────────────

describe("parseRequest", () => {
  it("sample 1: primitives, array, top-level object param (non-nested refs)", () => {
    const body = `callCount=2
page=/profile/edit.jsp
httpSessionId=9A8B7C6D5E4F3G2H1I
scriptSessionId=1234567890ABCDEF1234567890ABCDEF/XYZ123
c0-scriptName=UserService
c0-methodName=updateUserProfile
c0-id=0
c0-param0=string:john_doe
c0-param1=number:42
c0-param2=boolean:true
c0-param3=null:null
c0-param4=Array:[reference:c0-e1,reference:c0-e2]
c0-e1=string:ADMIN
c0-e2=string:EDITOR
c0-param5=Object_Object:{city:reference:c0-e3,zip:reference:c0-e4}
c0-e3=string:Bengaluru
c0-e4=number:560001
c1-scriptName=AuditService
c1-methodName=logAction
c1-id=1
c1-param0=string:PROFILE_UPDATED
batchId=1`;

    const { callCount, calls } = parseRequest(body);
    expect(callCount).toBe(2);

    const [c0, c1] = calls;
    expect(c0.scriptName).toBe("UserService");
    expect(c0.methodName).toBe("updateUserProfile");
    expect(c0.params[0]).toEqual({ type: "string", value: "john_doe" });
    expect(c0.params[1]).toEqual({ type: "number", value: 42 });
    expect(c0.params[2]).toEqual({ type: "boolean", value: "true" });
    expect(c0.params[3]).toEqual({ type: "null", value: "null" });
    expect(c0.params[4].value).toEqual(["ADMIN", "EDITOR"]);
    expect(c0.params[5].value).toEqual({ city: "Bengaluru", zip: 560001 });

    expect(c1.scriptName).toBe("AuditService");
    expect(c1.params[0]).toEqual({ type: "string", value: "PROFILE_UPDATED" });
  });

  it("sample 1 full: nested array-in-object (tags) via double-colon reference", () => {
    const body = `callCount=1
c0-scriptName=UserService
c0-methodName=updateUserProfile
c0-id=0
c0-param0=Object_Object:{city:reference:c0-e1,tags:reference:c0-e2}
c0-e1=string:Bengaluru
c0-e2=Array:[reference:c0-e3,reference:c0-e4]
c0-e3=string:tech
c0-e4=string:java
batchId=1`;

    const { calls } = parseRequest(body);
    expect(calls[0].params[0].value).toEqual({
      city: "Bengaluru",
      tags: ["tech", "java"],
    });
  });

  it("sample 3: typed Object refs (Object_OrderItem) inside array", () => {
    const body = `callCount=1
c0-scriptName=OrderService
c0-methodName=submitCart
c0-id=0
c0-param0=Array:[reference:c0-e1,reference:c0-e2]
c0-e1=Object_OrderItem:{sku:reference:c0-e3,qty:reference:c0-e4,meta:reference:c0-e5}
c0-e3=string:LAPTOP-PRO-16
c0-e4=number:1
c0-e5=Object_Object:{}
c0-e2=Object_OrderItem:{sku:reference:c0-e6,qty:reference:c0-e7,meta:reference:c0-e8}
c0-e6=string:USB-C-HUB
c0-e7=number:3
c0-e8=Array:[]
batchId=3`;

    const { calls } = parseRequest(body);
    const items = calls[0].params[0].value;
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({ sku: "LAPTOP-PRO-16", qty: 1, meta: {} });
    expect(items[1]).toEqual({ sku: "USB-C-HUB", qty: 3, meta: [] });
  });

  it("sample 2: URL-encoded strings, Date type, negative float, object param", () => {
    const body = `callCount=1
page=/reports/export.jsp
httpSessionId=112233445566778899
scriptSessionId=AABBCCDDEEFF00112233445566778899/ABC987
c0-scriptName=ReportService
c0-methodName=generateReport
c0-id=0
c0-param0=string:Q4%20Financial%20Summary%3A%20Line%201%0ALine%202%20%26%20More!
c0-param1=Date:1794744780000
c0-param2=number:-1250.75
c0-param3=Object_Object:{includeHeader:reference:c0-e1,delimiter:reference:c0-e2}
c0-e1=boolean:false
c0-e2=string:%2C
batchId=2`;

    const { calls } = parseRequest(body);
    const [c0] = calls;
    expect(c0.scriptName).toBe("ReportService");
    // URL-encoded strings are preserved as-is; parser does not decode
    expect(c0.params[0].value).toBe(
      "Q4%20Financial%20Summary%3A%20Line%201%0ALine%202%20%26%20More!"
    );
    expect(c0.params[1]).toEqual({ type: "Date", value: "1794744780000" });
    expect(c0.params[2]).toEqual({ type: "number", value: -1250.75 });
    // object with boolean and encoded-string values via reference
    expect(c0.params[3].value).toEqual({ includeHeader: "false", delimiter: "%2C" });
  });

  it("sample 4: two-call batch, numeric params", () => {
    const body = `callCount=2
page=/admin/org-chart.jsp
httpSessionId=5566778899AABBCCDD
scriptSessionId=11223344556677889900AABBCCDDEEFF/ORG55
c0-scriptName=OrgService
c0-methodName=getDepartmentTree
c0-id=0
c0-param0=number:101
c1-scriptName=OrgService
c1-methodName=deleteRestrictedNode
c1-id=1
c1-param0=number:999
batchId=4`;

    const { callCount, calls } = parseRequest(body);
    expect(callCount).toBe(2);
    expect(calls[0].methodName).toBe("getDepartmentTree");
    expect(calls[0].params[0].value).toBe(101);
    expect(calls[1].methodName).toBe("deleteRestrictedNode");
    expect(calls[1].params[0].value).toBe(999);
  });

  it("empty/null body returns zero calls", () => {
    expect(parseRequest("")).toEqual({ callCount: 0, calls: [] });
    expect(parseRequest(null)).toEqual({ callCount: 0, calls: [] });
  });
});

// ── Response parsing ─────────────────────────────────────────────────────────

describe("parseResponse", () => {
  it("sample 1: nested object with array fields, two callbacks", () => {
    const body = `//#DWR-INSERT
//#DWR-REPLY
var s0={};
var s1=[];
var s2={};

s0.status="SUCCESS";
s0.updatedAt=new Date(1794744780000);
s0.roles=s1;
s0.address=s2;

s1[0]="ADMIN";
s1[1]="EDITOR";

s2.city="Bengaluru";
s2.zip=560001;

dwr.engine._remoteHandleCallback('1','0',s0);
dwr.engine._remoteHandleCallback('1','1',true);`;

    const { results } = parseResponse(body);
    expect(results).toHaveLength(2);

    const r0 = results[0];
    expect(r0.callId).toBe("0");
    expect(r0.error).toBeNull();
    expect(r0.value.status).toBe("SUCCESS");
    expect(r0.value.roles).toEqual(["ADMIN", "EDITOR"]);
    expect(r0.value.address).toEqual({ city: "Bengaluru", zip: 560001 });

    expect(results[1].callId).toBe("1");
    expect(results[1].value).toBe(true);
  });

  it("sample 2: negative float, escaped string content", () => {
    const body = `//#DWR-INSERT
//#DWR-REPLY
var s0={};
s0.reportId="RPT-9981";
s0.netBalance=-1250.75;
s0.notes="Line 1\\nLine 2 & \\"Quoted\\" Text";
s0.generatedOn=new Date(1794744890000);
dwr.engine._remoteHandleCallback('2','0',s0);`;

    const { results } = parseResponse(body);
    expect(results[0].value.reportId).toBe("RPT-9981");
    expect(results[0].value.netBalance).toBe(-1250.75);
    // JS parser handles escape sequences in string literals
    expect(results[0].value.notes).toBe('Line 1\nLine 2 & "Quoted" Text');
  });

  it("sample 3: array items resolved from var refs", () => {
    const body = `//#DWR-INSERT
//#DWR-REPLY
var s0={};
var s1=[];
var s2={};
var s3={};

s0.orderId=88412;
s0.items=s1;
s0.discounts=[];

s1[0]=s2;
s1[1]=s3;

s2.sku="LAPTOP-PRO-16";
s2.inStock=true;

s3.sku="USB-C-HUB";
s3.inStock=false;

dwr.engine._remoteHandleCallback('3','0',s0);`;

    const { results } = parseResponse(body);
    expect(results[0].value.orderId).toBe(88412);
    expect(results[0].value.items[0].sku).toBe("LAPTOP-PRO-16");
    expect(results[0].value.items[0].inStock).toBe(true);
    expect(results[0].value.items[1].sku).toBe("USB-C-HUB");
    expect(results[0].value.items[1].inStock).toBe(false);
    expect(results[0].value.discounts).toEqual([]);
  });

  it("sample 4: exception result has error object, no value", () => {
    const body = `//#DWR-INSERT
//#DWR-REPLY
var s2={};
s2.javaClassName="com.example.security.AccessDeniedException";
s2.message="User lacks ROLE_SUPER_ADMIN to delete node 999";
dwr.engine._remoteHandleException('4','1',s2);`;

    const { results } = parseResponse(body);
    expect(results[0].callId).toBe("1");
    expect(results[0].value).toBeNull();
    expect(results[0].error.javaClassName).toBe(
      "com.example.security.AccessDeniedException"
    );
    expect(results[0].error.message).toContain("ROLE_SUPER_ADMIN");
  });

  it("sample 4: circular reference in callback does not stack-overflow", () => {
    const body = `//#DWR-INSERT
//#DWR-REPLY
var s0={};
var s1={};
s0.id=101;
s0.name="Engineering";
s0.child=s1;

s1.id=102;
s1.name="Platform Team";
s1.parent=s0;

dwr.engine._remoteHandleCallback('4','0',s0);`;

    const { results } = parseResponse(body);
    expect(results[0].callId).toBe("0");
    expect(results[0].value.name).toBe("Engineering");
    expect(results[0].value.child.name).toBe("Platform Team");
  });

  it("empty/null body returns empty results", () => {
    expect(parseResponse("")).toEqual({ results: [] });
    expect(parseResponse(null)).toEqual({ results: [] });
  });
});
