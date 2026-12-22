import { describe, expect, it } from "vite-plus/test";

import { optionsOf } from "./Pick";

describe("NISH's list", () => {
  it("reads options as a select does", () => {
    const write = false;
    expect(
      optionsOf([
        <option key="a" value="">
          اختر الفرع
        </option>,
        write && (
          <option key="b" value="b">
            Hidden
          </option>
        ),
        [1, 2].map((n) => (
          <option key={n} value={n} disabled={n === 2}>
            #{n} · {"main"}
          </option>
        )),
        <>
          <option value="last">Last</option>
        </>,
      ]),
    ).toEqual([
      { value: "", label: "اختر الفرع", disabled: false },
      { value: "1", label: "#1 · main", disabled: false },
      { value: "2", label: "#2 · main", disabled: true },
      { value: "last", label: "Last", disabled: false },
    ]);
  });
});
