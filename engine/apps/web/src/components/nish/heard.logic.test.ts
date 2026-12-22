import { describe, expect, it } from "vite-plus/test";

import { asMeant } from "./heard.logic";

describe("asMeant", () => {
  it.each([
    ["يوم اقول جيت اب شوف", "يوم اقول GitHub شوف"],
    ["هدفي نجمه في قيت هب", "هدفي نجمه في GitHub"],
    ["ما ابيه يروح لقتهب نهائيا", "ما ابيه يروح لـGitHub نهائيا"],
    ["تلقائيا قيتهببب", "تلقائيا GitHub"],
    ["وقيتهب بالضبط", "وGitHub بالضبط"],
    ["كمل قيت سولا اليوم", "كمل GitSola اليوم"],
    ["كامباس بلو برنت مربوطين", "كانفاس بلوبرنت مربوطين"],
    ["افتح الكنفاس", "افتح الكانفاس"],
    ["زي اوبسيدان الخزنه", "زي Obsidian الخزنه"],
    ["اوبسيدسان", "Obsidian"],
    ["شغل كلاود وكودكس", "شغل Claude وCodex"],
    ["اربطها بال كلاود فلير", "اربطها بال Cloudflare"],
  ])("%s", (heard, meant) => expect(asMeant(heard)).toBe(meant));

  it("takes «كتاب» for GitHub only when the sentence is about code", () => {
    expect(asMeant("ارفع المستودع على كتاب")).toBe("ارفع المستودع على GitHub");
    expect(asMeant("ابي كتاب حلو اقراه")).toBe("ابي كتاب حلو اقراه");
    expect(asMeant("ارفع لي صفحة من كتاب العلوم")).toBe("ارفع لي صفحة من كتاب العلوم");
  });

  it("leaves everyday words alone", () => {
    for (const s of [
      "جيت امس من البيت",
      "لقيت الوقت",
      "جبت الأكل",
      "بدي أروح",
      "كتبت له",
      "حبيت الفكرة",
      "قلت هم جو",
      "كنت هم الأول",
      "ما جيت هم راحوا",
      "وقت هب الهواء",
      "كانت اب وام",
    ])
      expect(asMeant(s)).toBe(s);
    expect(asMeant("push to GitHub")).toBe("push to GitHub");
  });

  it("settles on the same words when asked twice", () => {
    const once = asMeant("ارفع الكامباس لقيت هب وافتح بول ركويست");
    expect(once).toBe("ارفع الكانفاس لـGitHub وافتح Pull Request");
    expect(asMeant(once)).toBe(once);
  });
});
