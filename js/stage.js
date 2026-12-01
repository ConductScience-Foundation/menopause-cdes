// Menopause stage from bleeding answers, using the STRAW+10 bleeding criteria
// (Harlow SD et al., Menopause 2012, PubMed 22343510). Plain ES module: the site imports it, scripts/test/stage.test.mjs
// tests it, and scripts/pooled/stage_rows.mjs and scripts/redcap_fill.mjs run it on data files.
//
// answers: element id -> value. Single choice and integer: a number. Multiple choice: an array of numbers.
// Month and year: "YYYY-MM". asOf: "YYYY-MM", the month the answers describe.
// Codes match the answers of elements mcde-k01 (stage), mcde-k01a (reasons), mcde-k02 (type) and mcde-k07 (convention).
//
// Order of events: removal of both ovaries, a hysterectomy or the start of hormone therapy that came 12 months or more
// after the last period did not end or hide it, so that period is the final period and is staged from bleeding.
// The last period comes from its month (mcde-c03) or, when that is not known, from the age at it (mcde-c22).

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
  10: "Periods changed or stopped before age 40",
};

export const TYPES = {
  1: "Natural",
  2: "Surgical: both ovaries removed",
  3: "Periods stopped after chemotherapy or radiation; may be temporary",
  4: "Undetermined",
  5: "Not yet reached",
  6: "After chemotherapy or radiation, by convention",
};

// Age convention, given whenever menopausal status is not known from bleeding: postmenopausal from the age by which
// 90% of the Nurses' Health Study cohort had a natural menopause, 56, or 54 for current smokers (Cho E, Br J Cancer,
// 2010, PubMed 20051955). The Swedish Women's Lifestyle and Health cohort applied the same rule to "any participants
// with unknown menopausal status", bleeding on hormone therapy or an IUD included (Couto E, PLoS One, 2013, PubMed
// 23390532). A labeled convention, never a STRAW+10 stage.
export const CONVENTION = {
  1: "Yes: age 56 or older, or 54 or older if smoking now",
  0: "No: younger than that, so status is not known",
};

// Periods stopped after chemotherapy or radiation count as menopause, by convention, once none has come for this many
// months, with the age at the last period as the age at menopause, as the Childhood Cancer Survivor Study records it
// (Moskowitz CS, Br J Cancer, 2017, PubMed 28632729, which uses 6 months). 24 is this project's choice: after 2 years
// without a period, about 1 in 10 women bled again and none had regular cycles (Sukumvanich P, Cancer, 2010, PubMed
// 20564648; Poorvu PD, NPJ Breast Cancer, 2021, PubMed 34315890).
export const TREATMENT_MONTHS = 24;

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
  const bled = a("c02");
  const lmp = monthIndex(a("c03"));
  // c22 (age at the last period) is asked only with no period in 12 months and no month for the last one.
  const lmpAge = bled === 0 && lmp === null ? int("c22") : null;
  const lmpKnown = lmp !== null || lmpAge !== null;
  // c06 is only asked when bleeding stopped or changed; ignore stale answers otherwise.
  const c06Asked = bled === 0 || a("c04") === 1 || a("c05") === 1;
  const why = c06Asked && Array.isArray(a("c06")) ? a("c06") : [];
  const has = (n) => why.includes(n);
  const ageNow = birth === null ? null : Math.floor((now - birth) / 12);
  const lastAge = lmp !== null ? (birth === null ? null : Math.floor((lmp - birth) / 12)) : lmpAge;
  // Months since the last period: from its month, or from whole-year ages when only c22 is known.
  const sinceLast = lmp !== null ? now - lmp : lmpAge !== null && ageNow !== null ? 12 * (ageNow - lmpAge) : null;

  const hyst = a("c07") === 1 || has(2);
  const hystAge = a("c07") === 1 ? int("c07a") : null;
  // No period follows a hysterectomy, so without c03 or c22 its age bounds the last period.
  const boundAge = lmpAge !== null ? lmpAge : bled === 0 && lmp === null && hyst ? hystAge : null;
  // An event at a whole-year age came no earlier than the first month of that year of age. It is "late" when that
  // month is 12 months or more after the last period: the period was already final (STRAW+10) before the event. With
  // only an age for the last period, it may have come at the end of that year, so the event must be 2 years of age on.
  const late = (age) => bled === 0 && age !== null &&
    (lmp !== null ? birth !== null && birth + 12 * age - lmp >= 12 : boundAge !== null && age - boundAge >= 2);
  const bso = a("c08") === 2 || has(3);
  const bsoAge = a("c08") === 2 ? int("c08a") : null;
  // Estrogen in the vagina only is read as low-dose local therapy: serum estradiol stays in the postmenopausal range
  // (Santen RJ, Climacteric, 2015, PubMed 25327484) and no progestogen is needed (NAMS 2020, PubMed 32852449), so it
  // does not hide bleeding. c10 is asked only of current users.
  const route = Array.isArray(a("c10")) ? a("c10") : [];
  const using = [1, 2, 3, 4].includes(a("c09"));
  const vaginalOnly = using && route.length === 1 && route[0] === 4;
  const hrtNow = using && !vaginalOnly;
  const hrtEver = hrtNow || a("c09") === 5 || has(8);
  const hrtAge = int("c20");
  const lateHyst = hyst && late(hystAge);
  const lateBso = bso && late(bsoAge);
  const lateHrt = hrtEver && late(hrtAge);
  // A reason that is a surgery or therapy after the last period did not end the periods.
  const named = why.filter((r) => !((r === 2 && lateHyst) || (r === 3 && lateBso) || (r === 8 && lateHrt)));
  const saysNatural = has(1) || (why.length > 0 && named.length === 0);
  // "Other" or "Don't know" names no cause. Twelve months without a period still mark the final period (STRAW+10) once
  // the surgery and hormone questions are answered, so nothing that hides bleeding is left unasked.
  const unnamed = !saysNatural && named.length > 0 && named.every((r) => r === 10 || r === 99);
  const asked = ["c07", "c08", "c09"].every((n) => a(n) !== undefined && a(n) !== 99);
  const readable = saysNatural || (unnamed && asked);
  const contraception = has(7) || a("c21") === 1;
  const smokes = [1, 2].includes(a("s66"));
  const smokingKnown = [1, 2, 3].includes(a("s66")) || a("s65") === 0; // s66 is asked only after s65 = Yes
  const conventionAge = smokes ? 54 : 56;

  const out = { stage: null, reasons: [], type: null, ageAtMenopause: null, yearsSinceMenopause: null, convention: null,
    missing: [], notes: [] };
  const need = (n) => out.missing.includes(ID(n)) || out.missing.push(ID(n));
  const done = (stageCode, typeCode) => {
    out.stage = { code: stageCode, label: STAGES[stageCode] };
    out.type = { code: typeCode, label: TYPES[typeCode] };
    out.reasons = out.reasons.map((r) => ({ code: r, label: REASONS[r] }));
    const age = out.ageAtMenopause;
    if ([1, 2, 6].includes(typeCode) && age !== null && age < 40) out.notes.push("Menopause before age 40.");
    else if ([1, 2, 6].includes(typeCode) && age !== null && age < 45) out.notes.push("Menopause at age 40 to 44.");
    if (vaginalOnly) out.notes.push("Hormone therapy in the vagina only is read as low-dose, which does not change bleeding.");
    // The age convention whenever status is not known from bleeding.
    if (ageNow !== null && (stageCode === 10 || (stageCode === 11 && bled === 0))) {
      const code = ageNow >= conventionAge ? 1 : 0;
      out.convention = { code, label: CONVENTION[code] };
      if (!smokingKnown) out.notes.push("Smoking was not recorded, so the age convention used 56.");
    }
    return out;
  };
  const sinceAge = (age) => (age !== null && ageNow !== null ? Math.max(0, ageNow - age) : null);

  const finalPeriod = bled === 0 && lmpKnown && !(sinceLast !== null && sinceLast < 11) && readable && !contraception &&
    ![4, 5, 6, 9].some(has) && (!hyst || lateHyst) && (!hrtEver || lateHrt);

  // Both ovaries removed before a final period was confirmed: surgical menopause. STRAW+10 stages natural aging, so
  // no substage is given.
  if (bso && !(lateBso && finalPeriod)) {
    if (bsoAge === null) need("c08a");
    if (birth === null) need("c01");
    // Removed 12 months or more after the periods ended for another reason, at or past the convention age: the ovaries
    // had most likely stopped already, so this is not counted as surgical menopause.
    if (lateBso && bsoAge >= conventionAge) {
      out.notes.push(`Both ovaries removed at age ${bsoAge}, after periods had ended and at an age by which most women ` +
        "have had menopause, so the type and age are not known.");
      return done(9, 4);
    }
    if (bled === 0 && boundAge === null && lmp === null) need("c22");
    out.ageAtMenopause = bsoAge;
    out.yearsSinceMenopause = sinceAge(bsoAge);
    return done(9, 2);
  }

  // Bleeding cannot be read for staging after these (STRAW+10 lists hysterectomy, ablation and hormonal or other
  // treatments that change bleeding). Withdrawal bleeds on hormonal birth control are not periods.
  if (hyst && !lateHyst) out.reasons.push(1);
  if (has(4)) out.reasons.push(2);
  if (contraception) out.reasons.push(3);
  if (bled !== 0 ? hrtNow || has(8) : hrtEver && !lateHrt) {
    out.reasons.push(4);
    if (bled === 0 && hrtEver && hrtAge === null) need("c20");
  }
  if (has(6)) out.reasons.push(5);
  if (has(5)) out.reasons.push(6);
  if (has(9)) out.reasons.push(7);
  if (out.reasons.length) {
    if (bled === 0 && !lmpKnown && boundAge === null) need("c22");
    // Periods that stop after cancer treatment or with medicines can come back, even after 12 months (STRAW+10), so
    // neither gives an age at menopause until the convention above is met.
    const treated = out.reasons.every((r) => r === 5 || r === 6);
    if (bled === 0 && treated && out.reasons.includes(6)) {
      // Not with medicines that stop periods too: those may still be taken.
      if (!out.reasons.includes(5) && sinceLast !== null && sinceLast >= TREATMENT_MONTHS) {
        out.ageAtMenopause = lastAge;
        out.yearsSinceMenopause = Math.floor(sinceLast / 12);
        out.notes.push("No period for 2 years or more after chemotherapy or radiation: counted as menopause by convention.");
        return done(10, 6);
      }
      out.notes.push("Periods stopped after treatment. This can be temporary, so it is not yet counted as menopause.");
      if (sinceLast === null && lmpKnown) need("c01");
      return done(10, 3);
    }
    if (treated) out.notes.push("Periods stopped after treatment. This can be temporary, so it is not counted as menopause.");
    return done(10, 4);
  }

  if (bled === 1) {
    if (lmp !== null && now - lmp > 13) {
      out.reasons.push(8);
      return done(10, 4);
    }
    const c04 = a("c04");
    const c05 = a("c05");
    const code = c05 === 1 ? 3 : c05 === 0 && c04 === 1 ? 2 : c05 === 0 && c04 === 0 ? 1 : null;
    if (code === null) {
      if (c05 !== 0) need("c05");
      if (c04 !== 0 && c04 !== 1) need("c04");
      return done(11, 4);
    }
    // STRAW+10 does not use age, but before 40 a cycle change or a 60-day gap may be primary ovarian insufficiency,
    // polycystic ovary syndrome or hypothalamic amenorrhea, which it does not stage.
    if (code > 1 && ageNow !== null && ageNow < 40) {
      out.reasons.push(10);
      return done(10, 4);
    }
    if (code > 1 && ageNow === null) need("c01");
    return done(code, 5);
  }

  if (bled === 0) {
    // One month of slack: a period 11 months back by calendar month can be 12 months back by day.
    if (sinceLast !== null && sinceLast < 11) {
      out.reasons.push(8);
      return done(10, 4);
    }
    if (!readable) {
      if (why.length) {
        out.reasons.push(9);
        return done(10, 4);
      }
      need("c06");
      return done(11, 4);
    }
    // Before 40: possible primary ovarian insufficiency, which STRAW+10 says does not fit its model, so no stage. Natural
    // menopause keeps its age, so premature menopause stays visible; with no cause named it may be another amenorrhea.
    const early = lastAge !== null && lastAge < 40;
    if (early) {
      out.reasons.push(10);
      out.notes.push("Periods stopped before age 40: possible primary ovarian insufficiency, which STRAW+10 does not stage.");
      if (!saysNatural) return done(10, 4);
    }
    const type = saysNatural ? 1 : 4;
    if (!saysNatural) out.notes.push("No cause was named for the end of periods, so the type is not known.");
    if (!lmpKnown) {
      need("c22");
      return done(8, type);
    }
    if (birth === null) need("c01");
    out.ageAtMenopause = lastAge;
    if (lateBso) out.notes.push(`Both ovaries removed at age ${bsoAge}, after the final period.`);
    if (lateHyst) out.notes.push(`Uterus removed at age ${hystAge}, after the final period.`);
    if (lateHrt) out.notes.push(`Hormone therapy started at age ${hrtAge}, after the final period.`);
    if (sinceLast === null) return done(early ? 10 : 8, type);
    // c02 says 12 months or more; an 11-month calendar gap fits that by day, so it counts as 12.
    const months = Math.max(sinceLast, 12);
    out.yearsSinceMenopause = Math.floor(months / 12);
    if (early) return done(10, type);
    if (months < 24) return done(4, type);
    if (months < 60) return done(5, type);
    if (months < 96) return done(6, type);
    return done(7, type);
  }

  need("c02");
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
