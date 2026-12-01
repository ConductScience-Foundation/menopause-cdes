// Menopause stage from bleeding answers, using the STRAW+10 bleeding criteria
// (Harlow SD et al., Menopause 2012, PubMed 22343510). Plain ES module: the site imports it, and
// scripts/test/stage.test.mjs tests it with node's test runner.
//
// answers: element id -> value. Single choice and integer: a number. Multiple choice: an array of numbers.
// Month and year: "YYYY-MM". asOf: "YYYY-MM", the month the answers describe.
// Codes match the answers of elements mcde-k01 (stage), mcde-k01a (reasons) and mcde-k02 (type).

export const STAGES = {
  1: "Reproductive (STRAW+10 -5 to -3a)",
  2: "Early menopausal transition (-2)",
  3: "Late menopausal transition (-1)",
  4: "Early postmenopause (+1b), 1 to 2 years after the final period",
  5: "Early postmenopause (+1c), 2 to 5 years after the final period",
  6: "Early or late postmenopause (+1c or +2), 5 to 8 years after the final period",
  7: "Late postmenopause (+2), 8 or more years after the final period",
  8: "Postmenopause, time since final period not known",
  9: "Postmenopause after removal of both ovaries",
  10: "Cannot be determined from bleeding",
  11: "Not enough answers",
};

export const REASONS = {
  1: "Uterus removed, ovaries kept",
  2: "Endometrial ablation",
  3: "Hormonal birth control or hormonal IUD",
  4: "Menopausal hormone therapy",
  5: "Medicines that stop periods",
  6: "Chemotherapy or radiation",
  7: "Pregnancy or breastfeeding",
  8: "Answers disagree about the last period",
};

export const TYPES = {
  1: "Natural",
  2: "Surgical: both ovaries removed",
  3: "Medical: periods stopped after chemotherapy, radiation or medicines",
  4: "Undetermined",
  5: "Not yet reached",
};

const ID = (n) => "mcde-" + n;

function monthIndex(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(ym || "");
  if (!m || +m[2] < 1 || +m[2] > 12) return null;
  return +m[1] * 12 + (+m[2] - 1);
}

export function stage(answers, asOf) {
  const now = monthIndex(asOf);
  if (now === null) throw new Error("asOf must be YYYY-MM");
  const a = (n) => answers[ID(n)];
  const birth = monthIndex(a("c01"));
  const lmp = monthIndex(a("c03"));
  const bled = a("c02");
  // c06 is only asked when bleeding stopped or changed; ignore stale answers otherwise.
  const c06Asked = bled === 0 || a("c04") === 1 || a("c05") === 1;
  const why = c06Asked && Array.isArray(a("c06")) ? a("c06") : [];
  const ageNow = birth === null ? null : Math.floor((now - birth) / 12);
  const ageAt = (month) => (birth === null || month === null ? null : Math.floor((month - birth) / 12));

  const out = { stage: null, reasons: [], type: null, ageAtMenopause: null, yearsSinceMenopause: null, missing: [], notes: [] };
  const done = (stageCode, typeCode) => {
    out.stage = { code: stageCode, label: STAGES[stageCode] };
    out.type = { code: typeCode, label: TYPES[typeCode] };
    out.reasons = out.reasons.map((r) => ({ code: r, label: REASONS[r] }));
    if (out.ageAtMenopause !== null && out.ageAtMenopause < 40) out.notes.push("Menopause before age 40.");
    else if (out.ageAtMenopause !== null && out.ageAtMenopause < 45) out.notes.push("Menopause at age 40 to 44.");
    return out;
  };

  // Both ovaries removed: surgical menopause. STRAW+10 stages natural aging, so no substage is given.
  if (a("c08") === 2 || why.includes(3)) {
    const surgeryAge = Number.isInteger(a("c08a")) ? a("c08a") : null;
    if (surgeryAge === null) out.missing.push(ID("c08a"));
    if (birth === null) out.missing.push(ID("c01"));
    out.ageAtMenopause = surgeryAge;
    if (surgeryAge !== null && ageNow !== null) out.yearsSinceMenopause = Math.max(0, ageNow - surgeryAge);
    return done(9, 2);
  }

  // Bleeding cannot be read for staging after these (STRAW+10 lists hysterectomy, ablation and
  // hormonal or other treatments that change bleeding).
  if (a("c07") === 1 || why.includes(2)) out.reasons.push(1);
  if (why.includes(4)) out.reasons.push(2);
  if (why.includes(7)) out.reasons.push(3);
  if ([1, 2, 3, 4].includes(a("c09")) || why.includes(8)) out.reasons.push(4);
  if (why.includes(6)) out.reasons.push(5);
  if (why.includes(5)) out.reasons.push(6);
  if (why.includes(9)) out.reasons.push(7);
  if (out.reasons.length) {
    const medical = bled === 0 && (why.includes(5) || why.includes(6)) && out.reasons.every((r) => r === 5 || r === 6);
    if (medical && lmp !== null) {
      out.ageAtMenopause = ageAt(lmp);
      out.yearsSinceMenopause = Math.floor((now - lmp) / 12);
    }
    return done(10, medical ? 3 : 4);
  }

  if (bled === 1) {
    if (lmp !== null && now - lmp > 13) {
      out.reasons.push(8);
      return done(10, 4);
    }
    const c04 = a("c04");
    const c05 = a("c05");
    if (c05 === 1) return done(3, 5);
    if (c05 === 0 && c04 === 1) return done(2, 5);
    if (c05 === 0 && c04 === 0) return done(1, 5);
    if (c05 !== 0) out.missing.push(ID("c05"));
    if (c04 !== 0 && c04 !== 1) out.missing.push(ID("c04"));
    return done(11, 4);
  }

  if (bled === 0) {
    if (lmp === null) {
      out.missing.push(ID("c03"));
      return done(8, 1);
    }
    const months = now - lmp;
    // One month of slack: a period 11 months back by calendar month can be 12 months back by day.
    if (months < 11) {
      out.reasons.push(8);
      return done(10, 4);
    }
    if (birth === null) out.missing.push(ID("c01"));
    out.ageAtMenopause = ageAt(lmp);
    out.yearsSinceMenopause = Math.floor(months / 12);
    if (months < 24) return done(4, 1);
    if (months < 60) return done(5, 1);
    if (months < 96) return done(6, 1);
    return done(7, 1);
  }

  out.missing.push(ID("c02"));
  return done(11, 4);
}
