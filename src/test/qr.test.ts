import { describe, expect, it } from "vitest";
import { describeQr } from "@/lib/scan/qr";

describe("QR code contents", () => {
  it("reads UPI payment requests", () => {
    const qr = describeQr("upi://pay?pa=refund.desk@okaxis&pn=Refund%20Desk&am=4999&tn=Claim%20refund");
    expect(qr.upi).toEqual({ payee: "refund.desk@okaxis", name: "Refund Desk", amount: "4999", note: "Claim refund" });
    expect(qr.url).toBeNull();
  });

  it("turns links and bare domains into checkable URLs", () => {
    expect(describeQr("https://x.co/a").url).toBe("https://x.co/a");
    expect(describeQr("pay-kyc.top/login").url).toBe("https://pay-kyc.top/login");
    expect(describeQr("WIFI:S:home;T:WPA;P:secret;;").url).toBeNull();
  });
});
