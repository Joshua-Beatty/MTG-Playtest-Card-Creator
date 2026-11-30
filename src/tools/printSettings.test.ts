import { describe, expect, it } from "vitest";
import { defaultPrintOptions } from "./printDeck";
import { loadPrintOptions, savePrintOptions } from "./printSettings";

/** A stand-in for localStorage holding one value. */
function store(initial: string | null = null) {
  let value = initial;
  return {
    getItem: () => value,
    setItem: (_key: string, next: string) => {
      value = next;
    },
  };
}

describe("print settings storage", () => {
  it("uses the defaults when nothing is saved", () => {
    expect(loadPrintOptions(store())).toEqual(defaultPrintOptions);
  });

  it("reads back what was saved", () => {
    const s = store();
    savePrintOptions({ bleed: false, dfc: "duplex-short" }, s);
    expect(loadPrintOptions(s)).toEqual({ bleed: false, dfc: "duplex-short" });
  });

  it("falls back per option when saved data is invalid", () => {
    expect(loadPrintOptions(store("not json"))).toEqual(defaultPrintOptions);
    expect(loadPrintOptions(store("null"))).toEqual(defaultPrintOptions);
    expect(loadPrintOptions(store('{"bleed":"yes","dfc":"sideways"}'))).toEqual(defaultPrintOptions);
    // A valid option survives next to an invalid one.
    expect(loadPrintOptions(store('{"bleed":false,"dfc":"sideways"}'))).toEqual({ bleed: false, dfc: defaultPrintOptions.dfc });
  });

  it("survives storage that throws", () => {
    const blocked = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    };
    expect(loadPrintOptions(blocked)).toEqual(defaultPrintOptions);
    expect(() => savePrintOptions(defaultPrintOptions, blocked)).not.toThrow();
  });
});
