import { describe, expect, it } from "vitest";
import { remapAnswersToSurvey } from "./locale-answers";
import type { SurveyDefinition } from "@earcanjos/form-types";

function survey(options: string[], allowNewValues = false): SurveyDefinition {
  return {
    id: "s1",
    version: "1.0.0",
    title: "T",
    description: "D",
    questions: [
      { id: "q1", type: "multiple-choice", label: "Q1", required: false, options, allowNewValues },
      { id: "q2", type: "text", label: "Q2", required: false },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

const pt = survey(["Apartamento", "Casa", "Terreno"]);
const en = survey(["Apartment", "House", "Land"]);

function multiSurvey(options: string[]): SurveyDefinition {
  return {
    id: "s1",
    version: "1.0.0",
    title: "T",
    description: "D",
    questions: [{ id: "q1", type: "multi", label: "Q1", required: false, options }],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

const ptMulti = multiSurvey(["Fogão", "Geladeira", "Máquina de lavar"]);
const enMulti = multiSurvey(["Stove", "Fridge", "Washing machine"]);

describe("remapAnswersToSurvey (B-147)", () => {
  it("remaps a multiple-choice answer by option index", () => {
    expect(remapAnswersToSurvey(pt, en, { q1: "Casa" })).toEqual({ q1: "House" });
  });

  it("carries non-choice answers across unchanged", () => {
    expect(remapAnswersToSurvey(pt, en, { q2: "123 test" })).toEqual({ q2: "123 test" });
  });

  it("carries an allowNewValues custom answer across verbatim", () => {
    const ptOpen = survey(["Apartamento", "Casa"], true);
    const enOpen = survey(["Apartment", "House"], true);

    expect(remapAnswersToSurvey(ptOpen, enOpen, { q1: "Armazém" })).toEqual({ q1: "Armazém" });
  });

  it("drops an answer whose question is absent from the target survey", () => {
    const target: SurveyDefinition = { ...en, questions: [en.questions[1]] };
    expect(remapAnswersToSurvey(pt, target, { q1: "Casa", q2: "kept" })).toEqual({ q2: "kept" });
  });

  it("drops an index that does not exist in the target options", () => {
    const shorter = survey(["Apartment"]);
    expect(remapAnswersToSurvey(pt, shorter, { q1: "Terreno" })).toEqual({});
  });
});

describe("remapAnswersToSurvey (multi)", () => {
  it("remaps every selected label by option index, preserving selection order", () => {
    expect(remapAnswersToSurvey(ptMulti, enMulti, { q1: ["Geladeira", "Fogão"] })).toEqual({
      q1: ["Fridge", "Stove"],
    });
  });

  it("carries unlisted entries across verbatim", () => {
    expect(remapAnswersToSurvey(ptMulti, enMulti, { q1: ["Fogão", "Outro"] })).toEqual({
      q1: ["Stove", "Outro"],
    });
  });

  it("drops entries whose target index vanished, keeping the survivors", () => {
    const shorter = multiSurvey(["Stove"]);
    expect(remapAnswersToSurvey(ptMulti, shorter, { q1: ["Fogão", "Geladeira"] })).toEqual({
      q1: ["Stove"],
    });
  });

  it("drops the key when a non-empty selection loses every entry", () => {
    const shorter = multiSurvey(["Stove"]);
    expect(remapAnswersToSurvey(ptMulti, shorter, { q1: ["Geladeira"] })).toEqual({});
  });

  it("preserves a deliberate empty selection", () => {
    expect(remapAnswersToSurvey(ptMulti, enMulti, { q1: [] })).toEqual({ q1: [] });
  });

  it("carries a non-array value across unchanged instead of coercing it", () => {
    expect(remapAnswersToSurvey(ptMulti, enMulti, { q1: "Fogão" })).toEqual({ q1: "Fogão" });
  });
});
