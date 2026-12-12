import { describe, expect, it } from "vitest";
import { fixtureFor } from "../mocks/fixtures.ts";
import { parseCollection } from "../tools/host.ts";
import { partnersOnStage } from "./cast.ts";

const collectionOf = (name: string) => {
  const result = parseCollection(fixtureFor(name));
  if (!result.ok) throw new Error(result.reason);
  return result.collection;
};

describe("ワールドに立たせる相手の猫", () => {
  it("出会った相手を全員、出会った順に立たせる", () => {
    const collection = collectionOf("five");
    expect(partnersOnStage(collection).map(({ id }) => id)).toEqual(
      collection.discoveries.map(({ id }) => id),
    );
  });

  it("掲示板で読んだ猫と見本は立たせない", () => {
    const collection = collectionOf("board");
    const partners = partnersOnStage(collection);
    expect(partners.map(({ origin }) => origin)).toEqual(["encounter"]);
    expect(partners.map(({ id }) => id)).toEqual(
      collection.discoveries
        .filter(({ origin }) => origin === "encounter")
        .map(({ id }) => id),
    );
  });
});
