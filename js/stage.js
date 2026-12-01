// Menopause stage from bleeding answers, using the STRAW+10 bleeding criteria
// (Harlow SD et al., Menopause 2012, PubMed 22343510). Plain ES module: the site imports it, scripts/test/stage.test.mjs
// tests it, and scripts/pooled/stage_rows.mjs and scripts/redcap_fill.mjs run it on data files.
//
// answers: element id -> value. Single choice and integer: a number. Multiple choice: an array of numbers.
// Month and year: "YYYY-MM". asOf: "YYYY-MM", the month the answers describe.
// Codes match the answers of elements mcde-k01 (stage), mcde-k01a (reasons), mcde-k02 (type) and mcde-k07 (convention).
//
// Order of events: removal of both ovaries, a hysterectomy or the start of hormone therapy that came 12 months or more
// after the last period did not end or hide it, so that period is the final period and is staged as natural.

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
  9: "Periods stopped for another or unknown reason",
};

export const TYPES = {
  1: "Natural",
  2: "Surgical: both ovaries removed",
  3: "Periods stopped after chemotherapy or radiation; may be temporary",
  4: "Undetermined",
  5: "Not yet reached",
};

// Nurses' Health Study: after a hysterectomy with ovaries kept, or when no reason for the end of periods was given,
// postmenopausal from the age by which 90% of the cohort had a natural menopause: 56, or 54 for current smokers
// (Cho E, Br J Cancer, 2010, PubMed 20051955). A labeled convention, never a STRAW+10 stage.
export const CONVENTION = {
  1: "Yes: age 56 or older, or 54 or older if smoking now",
  0: "No: younger than that, so status is not known",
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
  const int = (n) => (Number.isInteger(a(n)) ? a(n) : null);
  const birth = monthIndex(a("c01"));
  const lmp = monthIndex(a("c03"));
  const bled = a("c02");
  // c06 is only asked when bleeding stopped or changed; ignore stale answers otherwise.
  const c06Asked = bled === 0 || a("c04") === 1 || a("c05") === 1;
  const why = c06Asked && Array.isArray(a("c06")) ? a("c06") : [];
  const has = (n) => why.includes(n);
  const ageNow = birth === null ? null : Math.floor((now - birth) / 12);
  const ageAt = (month) => (birth === null || month === null ? null : Math.floor((month - birth) / 12));

  // An event at a whole-year age came no earlier than the first month of that year of age. It is "late" when that
  // month is 12 months or more after the last period: the period was already final (STRAW+10) before the event.
  const late = (age) => bled === 0 && lmp !== null && birth !== null && age !== null && birth + 12 * age - lmp >= 12;
  const hyst = a("c07") === 1 || has(2);
  const hystAge = a("c07") === 1 ? int("c07a") : null;
  const bso = a("c08") === 2 || has(3);
  const bsoAge = a("c08") === 2 ? int("c08a") : null;
  const hrtNow = [1, 2, 3, 4].includes(a("c09"));
  const hrtEver = hrtNow || a("c09") === 5 || has(8);
  const hrtAge = int("c20");
  const lateHyst = hyst && late(hystAge);
  const lateBso = bso && late(bsoAge);
  const lateHrt = hrtEver && late(hrtAge);
  // Natural when named, or when every reason named is a surgery or therapy that came after the last period.
  const saysNatural = has(1) || (why.length > 0 && why.every((r) => (r === 2 && lateHyst) || (r === 3 && lateBso) || (r === 8 && lateHrt)));
  const contraception = has(7) || a("c21") === 1;

  const out = { stage: null, reasons: [], type: null, ageAtMenopause: null, yearsSinceMenopause: null, convention: null,
    missing: [], notes: [] };
  const done = (stageCode, typeCode) => {
    out.stage = { code: stageCode, label: STAGES[stageCode] };
    out.type = { code: typeCode, label: TYPES[typeCode] };
    out.reasons = out.reasons.map((r) => ({ code: r, label: REASONS[r] }));
    if (typeCode <= 2 && out.ageAtMenopause !== null && out.ageAtMenopause < 40) out.notes.push("Menopause before age 40.");
    else if (typeCode <= 2 && out.ageAtMenopause !== null && out.ageAtMenopause < 45) out.notes.push("Menopause at age 40 to 44.");
    return out;
  };
  // The convention applies when periods ended with a hysterectomy (ovaries kept) or for a reason not given.
  const convention = () => {
    if (ageNow === null) return;
    const age = [1, 2].includes(a("s66")) ? 54 : 56;
    const code = ageNow >= age ? 1 : 0;
    out.convention = { code, label: CONVENTION[code] };
  };

  const naturalFinal = bled === 0 && lmp !== null && now - lmp >= 11 && saysNatural && !contraception &&
    ![4, 5, 6, 9].some(has) && (!hyst || lateHyst) && (!hrtEver || lateHrt);

  // Both ovaries removed before a natural final period was confirmed: surgical menopause. STRAW+10 stages natural
  // aging, so no substage is given.
  if (bso && !(lateBso && naturalFinal)) {
    if (bsoAge === null) out.missing.push(ID("c08a"));
    if (birth === null) out.missing.push(ID("c01"));
    out.ageAtMenopause = bsoAge;
    if (bsoAge !== null && ageNow !== null) out.yearsSinceMenopause = Math.max(0, ageNow - bsoAge);
    return done(9, 2);
  }

  // Bleeding cannot be read for staging after these (STRAW+10 lists hysterectomy, ablation and hormonal or other
  // treatments that change bleeding). Withdrawal bleeds on hormonal birth control are not periods.
  if (hyst && !lateHyst) out.reasons.push(1);
  if (has(4)) out.reasons.push(2);
  if (contraception) out.reasons.push(3);
  if (bled !== 0 ? hrtNow || has(8) : hrtEver && !lateHrt) {
    out.reasons.push(4);
    if (bled === 0 && hrtEver && hrtAge === null) out.missing.push(ID("c20"));
  }
  if (has(6)) out.reasons.push(5);
  if (has(5)) out.reasons.push(6);
  if (has(9)) out.reasons.push(7);
  if (out.reasons.length) {
    // Periods that stop after cancer treatment or with medicines can come back, even after 12 months (STRAW+10), so
    // neither gives an age at menopause.
    const treated = out.reasons.every((r) => r === 5 || r === 6);
    if (treated) out.notes.push("Periods stopped after treatment. This can be temporary, so it is not counted as menopause.");
    if (bled !== 1 && out.reasons.includes(1) && out.reasons.every((r) => r === 1 || r === 4)) convention();
    return done(10, bled === 0 && treated && out.reasons.includes(6) ? 3 : 4);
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
    // One month of slack: a period 11 months back by calendar month can be 12 months back by day.
    if (lmp !== null && now - lmp < 11) {
      out.reasons.push(8);
      return done(10, 4);
    }
    if (!saysNatural) {
      convention();
      if (why.length) {
        out.reasons.push(9);
        return done(10, 4);
      }
      out.missing.push(ID("c06"));
      return done(11, 4);
    }
    if (lmp === null) {
      out.missing.push(ID("c03"));
      return done(8, 1);
    }
    if (birth === null) out.missing.push(ID("c01"));
    const months = now - lmp;
    out.ageAtMenopause = ageAt(lmp);
    out.yearsSinceMenopause = Math.floor(months / 12);
    if (lateBso) out.notes.push(`Both ovaries removed at age ${bsoAge}, after the final period.`);
    if (lateHyst) out.notes.push(`Uterus removed at age ${hystAge}, after the final period.`);
    if (lateHrt) out.notes.push(`Hormone therapy started at age ${hrtAge}, after the final period.`);
    if (months < 24) return done(4, 1);
    if (months < 60) return done(5, 1);
    if (months < 96) return done(6, 1);
    return done(7, 1);
  }

  out.missing.push(ID("c02"));
  return done(11, 4);
}

// The computed elements as a data file stores them: codes, the reasons as a list, null when there is no value.
export function computedValues(r) {
  return {
    "mcde-k01": r.stage.code,
    "mcde-k01a": r.reasons.map((x) => x.code),
    "mcde-k02": r.type.code,
    "mcde-k03": r.ageAtMenopause,
    "mcde-k04": r.yearsSinceMenopause,
    "mcde-k07": r.convention ? r.convention.code : null,
  };
}
