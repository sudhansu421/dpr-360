import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  apiStringToSign,
  dprPhotoFolder,
  isCloudinaryRef,
  publicIdFromRef,
  signApiParams,
  signedImageUrl,
  toCloudinaryRef,
} from "./cloudinary";

const SECRET = "abcd";

describe("cloudinary refs", () => {
  it("tells Cloudinary refs from Supabase paths", () => {
    expect(isCloudinaryRef("cloudinary:nirvanta/o/dpr/p/d/x")).toBe(true);
    expect(isCloudinaryRef("org/project/dpr/file.jpg")).toBe(false);
    expect(isCloudinaryRef(null)).toBe(false);
    expect(publicIdFromRef(toCloudinaryRef("a/b"))).toBe("a/b");
  });

  it("builds the per-org DPR folder", () => {
    expect(dprPhotoFolder("o1", "p1", "d1")).toBe("nirvanta/o1/dpr/p1/d1");
  });
});

describe("cloudinary signatures", () => {
  it("signs API params like the SDK (sorted, blanks dropped, & escaped)", async () => {
    const params = {
      timestamp: 1315060510,
      public_id: "sample_image",
      eager: "w_400,h_300",
      empty: "",
    };
    expect(apiStringToSign(params)).toBe(
      "eager=w_400,h_300&public_id=sample_image&timestamp=1315060510",
    );
    expect(apiStringToSign({ a: "x&y" })).toBe("a=x%26y");
    const expected = createHash("sha1")
      .update("eager=w_400,h_300&public_id=sample_image&timestamp=1315060510" + SECRET)
      .digest("hex");
    expect(await signApiParams(params, SECRET)).toBe(expected);
  });

  it("signs delivery URLs like the SDK", async () => {
    const tx = "c_limit,w_1600/f_auto,q_auto";
    const id = "nirvanta/o/dpr/p/d/abc";
    const sig = createHash("sha1")
      .update(`${tx}/${id}` + SECRET)
      .digest("base64")
      .slice(0, 8)
      .replace(/\//g, "_")
      .replace(/\+/g, "-");
    const url = await signedImageUrl({
      cloudName: "demo",
      apiSecret: SECRET,
      publicId: id,
      transformation: tx,
    });
    expect(url).toBe(
      `https://res.cloudinary.com/demo/image/authenticated/s--${sig}--/${tx}/v1/${id}`,
    );
  });
});
